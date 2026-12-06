"""Local HTTP server for osmCities."""

from __future__ import annotations

import json
import mimetypes
import re
import threading
import webbrowser
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlparse

from . import __app_name__, __version__
from .osm_client import OSMClient, TILE_LAYERS

STATIC_DIR = Path(__file__).resolve().parent / "static"
TILE_PATH_RE = re.compile(r"^/api/tiles/(\d+)/(\d+)/(\d+)\.png$")
LAYER_TILE_PATH_RE = re.compile(r"^/api/tiles/([a-z_]+)/(\d+)/(\d+)/(\d+)\.(?:png|jpg|jpeg)$")


class OsmCitiesServer(ThreadingHTTPServer):
    allow_reuse_address = True
    daemon_threads = True

    def __init__(self, server_address: tuple[str, int], osm_client: OSMClient | None = None) -> None:
        self.osm_client = osm_client or OSMClient()
        super().__init__(server_address, OsmCitiesHandler)


class OsmCitiesHandler(BaseHTTPRequestHandler):
    server: OsmCitiesServer  # type: ignore[assignment]

    def log_message(self, format: str, *args: Any) -> None:
        # Keep console output clean and concise.
        pass

    def _send_json(self, payload: dict[str, Any], status: int = HTTPStatus.OK) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _send_file(self, file_path: Path) -> None:
        try:
            resolved = file_path.resolve()
            resolved.relative_to(STATIC_DIR.resolve())
        except ValueError:
            self.send_error(HTTPStatus.FORBIDDEN, "Forbidden")
            return

        if not resolved.is_file():
            self.send_error(HTTPStatus.NOT_FOUND, "Not Found")
            return

        mime_type, _ = mimetypes.guess_type(str(resolved))
        content_type = mime_type or "application/octet-stream"
        if content_type.startswith(("text/", "application/javascript")):
            content_type += "; charset=utf-8"

        data = resolved.read_bytes()
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path
        params = parse_qs(parsed.query)

        if path == "/" or path == "/index.html":
            self._send_file(STATIC_DIR / "index.html")
            return

        if path.startswith("/static/"):
            rel = path[len("/static/"):]
            self._send_file(STATIC_DIR / rel)
            return

        if path == "/api/health":
            self._send_json(
                {
                    "app": __app_name__,
                    "version": __version__,
                    "status": "ok",
                }
            )
            return

        if path == "/api/cities":
            limit_raw = (params.get("limit") or ["25"])[0]
            scope_raw = (params.get("scope") or ["world"])[0].strip().lower()
            refresh_raw = (params.get("refresh") or ["0"])[0]
            try:
                limit = int(limit_raw)
            except ValueError:
                limit = 25
            scope = "us" if scope_raw in ("us", "usa", "united_states", "united-states") else "world"
            force_refresh = refresh_raw.lower() in ("1", "true", "yes")
            payload = self.server.osm_client.get_top_cities(
                limit=limit,
                scope=scope,
                force_refresh=force_refresh,
            )
            self._send_json(payload)
            return

        if path == "/api/search":
            query = (params.get("q") or [""])[0]
            payload = self.server.osm_client.search_location(query)
            status = HTTPStatus.BAD_REQUEST if payload.get("mode") == "error" and not query.strip() else HTTPStatus.OK
            self._send_json(payload, status=status)
            return

        if path == "/api/reverse":
            try:
                lat = float((params.get("lat") or [""])[0])
                lon = float((params.get("lon") or [""])[0])
            except ValueError:
                self._send_json({"error": "Invalid lat/lon parameters."}, status=HTTPStatus.BAD_REQUEST)
                return
            if not (-90.0 <= lat <= 90.0 and -180.0 <= lon <= 180.0):
                self._send_json({"error": "Coordinates out of range."}, status=HTTPStatus.BAD_REQUEST)
                return
            info = self.server.osm_client.reverse_geocode(lat, lon)
            self._send_json(
                {
                    "lat": lat,
                    "lon": lon,
                    "display_name": info.get("display_name") or f"{lat:.5f}, {lon:.5f}",
                    "short_name": info.get("short_name") or "Selected Coordinates",
                    "osm_id": info.get("osm_id"),
                    "osm_type": info.get("osm_type"),
                    "attribution": "© OpenStreetMap contributors",
                }
            )
            return

        layer_tile_match = LAYER_TILE_PATH_RE.match(path)
        if layer_tile_match:
            layer, z_raw, x_raw, y_raw = layer_tile_match.groups()
            if layer not in TILE_LAYERS:
                self.send_error(HTTPStatus.NOT_FOUND, "Unknown map tile layer")
                return
            z, x, y = int(z_raw), int(x_raw), int(y_raw)
            tile_bytes = self.server.osm_client.get_tile(z, x, y, layer=layer)
            if tile_bytes is None:
                self.send_error(HTTPStatus.BAD_GATEWAY, f"Unable to fetch {layer} tile")
                return
            content_type = self.server.osm_client.get_tile_content_type(layer) or "image/png"
            self.send_response(HTTPStatus.OK)
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(len(tile_bytes)))
            self.send_header("Cache-Control", "public, max-age=86400")
            self.end_headers()
            self.wfile.write(tile_bytes)
            return

        tile_match = TILE_PATH_RE.match(path)
        if tile_match:
            z, x, y = (int(g) for g in tile_match.groups())
            tile_bytes = self.server.osm_client.get_tile(z, x, y, layer="osm")
            if tile_bytes is None:
                self.send_error(HTTPStatus.BAD_GATEWAY, "Unable to fetch OpenStreetMap tile")
                return
            self.send_response(HTTPStatus.OK)
            self.send_header("Content-Type", "image/png")
            self.send_header("Content-Length", str(len(tile_bytes)))
            self.send_header("Cache-Control", "public, max-age=86400")
            self.end_headers()
            self.wfile.write(tile_bytes)
            return

        self.send_error(HTTPStatus.NOT_FOUND, "Not Found")


def run_server(
    host: str = "127.0.0.1",
    port: int = 8050,
    open_browser: bool = True,
) -> None:
    """Start the osmCities web application server."""
    client = OSMClient()
    server = OsmCitiesServer((host, port), osm_client=client)
    actual_port = server.server_address[1]
    url = f"http://{host}:{actual_port}"

    print(f"{__app_name__} v{__version__} running at {url}")
    print("Data & map tiles © OpenStreetMap contributors (https://www.openstreetmap.org/copyright)")
    print("Press Ctrl+C to stop.")

    if open_browser:
        threading.Timer(0.6, lambda: webbrowser.open(url)).start()

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print(f"\nShutting down {__app_name__}...")
    finally:
        server.server_close()
