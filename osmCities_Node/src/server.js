/**
 * Local HTTP server for osmCities (Node.js).
 */

import { exec } from "node:child_process";
import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { APP_NAME, APP_VERSION, OSMClient } from "./osmClient.js";
import { getSeaAssetBuffer, isSeaRuntime } from "./sea.js";

const MODULE_DIR =
  typeof __dirname === "string"
    ? __dirname
    : path.dirname(fileURLToPath(import.meta.url));
export const PUBLIC_DIR = path.resolve(MODULE_DIR, "..", "public");

const TILE_PATH_RE = /^\/api\/tiles\/(\d+)\/(\d+)\/(\d+)\.png$/;

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};

function sendJson(res, payload, status = 200) {
  const body = Buffer.from(JSON.stringify(payload), "utf8");
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": body.length,
    "Cache-Control": "no-store",
  });
  res.end(body);
}

function sendError(res, status, message) {
  const body = Buffer.from(message, "utf8");
  res.writeHead(status, {
    "Content-Type": "text/plain; charset=utf-8",
    "Content-Length": body.length,
  });
  res.end(body);
}

async function sendStaticFile(res, relativePath) {
  let decoded;
  try {
    decoded = decodeURIComponent(relativePath);
  } catch {
    sendError(res, 400, "Bad Request");
    return;
  }

  const resolved = path.resolve(PUBLIC_DIR, decoded);
  const rel = path.relative(PUBLIC_DIR, resolved);
  if (rel.startsWith("..") || path.isAbsolute(rel)) {
    sendError(res, 403, "Forbidden");
    return;
  }

  if (isSeaRuntime()) {
    const assetKey = rel.split(path.sep).join("/");
    const data = getSeaAssetBuffer(assetKey);
    if (!data) {
      sendError(res, 404, "Not Found");
      return;
    }
    const ext = path.extname(assetKey).toLowerCase();
    res.writeHead(200, {
      "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
      "Content-Length": data.length,
      "Cache-Control": "no-cache",
    });
    res.end(data);
    return;
  }

  try {
    const stat = await fs.stat(resolved);
    if (!stat.isFile()) {
      sendError(res, 404, "Not Found");
      return;
    }
    const data = await fs.readFile(resolved);
    const ext = path.extname(resolved).toLowerCase();
    res.writeHead(200, {
      "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
      "Content-Length": data.length,
      "Cache-Control": "no-cache",
    });
    res.end(data);
  } catch {
    sendError(res, 404, "Not Found");
  }
}

export function createOsmCitiesServer({ osmClient } = {}) {
  const client = osmClient || new OSMClient();

  const server = http.createServer(async (req, res) => {
    try {
      if (req.method !== "GET" && req.method !== "HEAD") {
        sendError(res, 405, "Method Not Allowed");
        return;
      }

      const rawUrl = req.url || "/";
      // Guard raw path traversal sequences before URL normalization collapses them
      const rawPathOnly = rawUrl.split("?")[0];
      if (rawPathOnly.includes("..") || rawPathOnly.toLowerCase().includes("%2e%2e")) {
        sendError(res, 403, "Forbidden");
        return;
      }

      const parsed = new URL(rawUrl, "http://127.0.0.1");
      const pathname = parsed.pathname;
      const params = parsed.searchParams;

      if (pathname === "/" || pathname === "/index.html") {
        await sendStaticFile(res, "index.html");
        return;
      }

      if (pathname.startsWith("/static/")) {
        await sendStaticFile(res, pathname.slice("/static/".length));
        return;
      }

      if (pathname === "/api/health") {
        sendJson(res, {
          app: APP_NAME,
          runtime: "node",
          version: APP_VERSION,
          status: "ok",
        });
        return;
      }

      if (pathname === "/api/cities") {
        const limitRaw = params.get("limit") || "50";
        const scopeRaw = (params.get("scope") || "world").trim().toLowerCase();
        const refreshRaw = (params.get("refresh") || "0").toLowerCase();

        const parsedLimit = Number.parseInt(limitRaw, 10);
        const limit = Number.isFinite(parsedLimit) ? parsedLimit : 50;
        const scope = ["us", "usa", "united_states", "united-states"].includes(scopeRaw)
          ? "us"
          : "world";
        const forceRefresh = ["1", "true", "yes"].includes(refreshRaw);

        const payload = await client.getTopCities({ limit, scope, forceRefresh });
        sendJson(res, payload);
        return;
      }

      if (pathname === "/api/search") {
        const query = params.get("q") || "";
        const payload = await client.searchLocation(query);
        const status = payload.mode === "error" && !query.trim() ? 400 : 200;
        sendJson(res, payload, status);
        return;
      }

      if (pathname === "/api/reverse") {
        const lat = Number.parseFloat(params.get("lat") || "");
        const lon = Number.parseFloat(params.get("lon") || "");
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
          sendJson(res, { error: "Invalid lat/lon parameters." }, 400);
          return;
        }
        if (lat < -90 || lat > 90 || lon < -180 || lon > 180) {
          sendJson(res, { error: "Coordinates out of range." }, 400);
          return;
        }
        const info = await client.reverseGeocode(lat, lon);
        sendJson(res, {
          lat,
          lon,
          display_name: info.display_name || `${lat.toFixed(5)}, ${lon.toFixed(5)}`,
          short_name: info.short_name || "Selected Coordinates",
          osm_id: info.osm_id ?? null,
          osm_type: info.osm_type ?? null,
          attribution: "© OpenStreetMap contributors",
        });
        return;
      }

      const tileMatch = pathname.match(TILE_PATH_RE);
      if (tileMatch) {
        const z = Number.parseInt(tileMatch[1], 10);
        const x = Number.parseInt(tileMatch[2], 10);
        const y = Number.parseInt(tileMatch[3], 10);
        const tileBuf = await client.getTile(z, x, y);
        if (!tileBuf) {
          sendError(res, 502, "Unable to fetch OpenStreetMap tile");
          return;
        }
        res.writeHead(200, {
          "Content-Type": "image/png",
          "Content-Length": tileBuf.length,
          "Cache-Control": "public, max-age=86400",
        });
        res.end(tileBuf);
        return;
      }

      sendError(res, 404, "Not Found");
    } catch (err) {
      if (!res.headersSent) {
        sendError(res, 500, `Internal Server Error: ${err.message}`);
      }
    }
  });

  return server;
}

function openInDefaultBrowser(url) {
  const cmd =
    process.platform === "darwin"
      ? `open "${url}"`
      : process.platform === "win32"
        ? `start "" "${url}"`
        : `xdg-open "${url}"`;
  exec(cmd, () => {
    // Ignore browser launch failures in headless environments
  });
}

export function startServer({ host = "127.0.0.1", port = 8050, openBrowser = true } = {}) {
  const server = createOsmCitiesServer();

  server.listen(port, host, () => {
    const addr = server.address();
    const actualPort = typeof addr === "object" && addr ? addr.port : port;
    const url = `http://${host}:${actualPort}`;
    console.log(`${APP_NAME} (Node.js) v${APP_VERSION} running at ${url}`);
    console.log("Data & map tiles © OpenStreetMap contributors (https://www.openstreetmap.org/copyright)");
    console.log("Press Ctrl+C to stop.");

    if (openBrowser) {
      setTimeout(() => openInDefaultBrowser(url), 500);
    }
  });

  const shutdown = () => {
    console.log(`\nShutting down ${APP_NAME} (Node.js)...`);
    server.close(() => process.exit(0));
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);

  return server;
}
