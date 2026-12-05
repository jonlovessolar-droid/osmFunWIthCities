"""Unit and integration tests for osmCities."""

from __future__ import annotations

import json
import tempfile
import threading
import unittest
from pathlib import Path
from unittest.mock import MagicMock
from urllib.request import urlopen
from urllib.error import HTTPError

from osmCities.osm_client import OSMClient, parse_lat_lon, parse_population
from osmCities.server import OsmCitiesServer


class TestParsing(unittest.TestCase):
    def test_parse_population(self) -> None:
        self.assertEqual(parse_population("24870895"), 24870895)
        self.assertEqual(parse_population("12,442,373"), 12442373)
        self.assertEqual(parse_population("9 668 465 (2023)"), 9668465)
        self.assertEqual(parse_population("~8,804,190"), 8804190)
        self.assertIsNone(parse_population(""))
        self.assertIsNone(parse_population("unknown"))
        self.assertIsNone(parse_population("999999999"))

    def test_parse_lat_lon(self) -> None:
        self.assertEqual(parse_lat_lon("40.7128, -74.0060"), (40.7128, -74.006))
        self.assertEqual(parse_lat_lon("35.6762 139.6503"), (35.6762, 139.6503))
        self.assertEqual(parse_lat_lon("40.7128° N, 74.0060° W"), (40.7128, -74.006))
        self.assertEqual(parse_lat_lon("74.0060 W, 40.7128 N"), (40.7128, -74.006))
        self.assertEqual(parse_lat_lon("lat: -33.8688, lon: 151.2093"), (-33.8688, 151.2093))
        self.assertIsNone(parse_lat_lon("Tokyo, Japan"))
        self.assertIsNone(parse_lat_lon("95.0, 10.0"))
        self.assertIsNone(parse_lat_lon("10.0, 200.0"))

    def test_normalize_overpass_elements_dedups_and_ranks(self) -> None:
        elements = [
            {
                "type": "node",
                "id": 1,
                "lat": 35.68,
                "lon": 139.76,
                "tags": {"name": "東京都", "name:en": "Tokyo", "population": "14094034", "is_in:country": "Japan"},
            },
            {
                "type": "node",
                "id": 2,
                "lat": 35.69,
                "lon": 139.77,
                "tags": {"name": "Tokyo Duplicate", "population": "10000000"},
            },
            {
                "type": "node",
                "id": 3,
                "lat": 31.23,
                "lon": 121.47,
                "tags": {"name": "上海市", "name:en": "Shanghai", "population": "24,870,895", "addr:country": "CN"},
            },
        ]
        cities = OSMClient._normalize_overpass_elements(elements)
        self.assertEqual(len(cities), 2)
        self.assertEqual(cities[0].name, "Shanghai")
        self.assertEqual(cities[0].rank, 1)
        self.assertEqual(cities[1].name, "Tokyo")
        self.assertEqual(cities[1].rank, 2)


class TestServer(unittest.TestCase):
    def setUp(self) -> None:
        self.tmpdir = tempfile.TemporaryDirectory()
        self.client = OSMClient(cache_dir=Path(self.tmpdir.name))
        # Mock network methods for fast offline unit tests
        self.client._fetch_cities_from_osm_core_api = MagicMock(return_value=None)  # type: ignore[method-assign]
        self.client._fetch_cities_from_overpass = MagicMock(return_value=None)  # type: ignore[method-assign]
        self.client.reverse_geocode = MagicMock(
            return_value={"display_name": "Manhattan, New York, USA", "short_name": "Manhattan"}
        )  # type: ignore[method-assign]

        self.server = OsmCitiesServer(("127.0.0.1", 0), osm_client=self.client)
        self.port = self.server.server_address[1]
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()

    def tearDown(self) -> None:
        self.server.shutdown()
        self.server.server_close()
        self.tmpdir.cleanup()

    def _get_json(self, path: str) -> dict:
        with urlopen(f"http://127.0.0.1:{self.port}{path}") as resp:
            return json.loads(resp.read().decode("utf-8"))

    def test_static_and_health(self) -> None:
        with urlopen(f"http://127.0.0.1:{self.port}/") as resp:
            html = resp.read().decode("utf-8")
            self.assertIn("osmCities", html)
            self.assertIn("OpenStreetMap contributors", html)
            self.assertIn('id="mapFavoriteBtn"', html)
            self.assertIn('id="showFavoritesLink"', html)
            self.assertIn('id="favoritesSection"', html)
            self.assertIn('id="exportFavoritesBtn"', html)

        with urlopen(f"http://127.0.0.1:{self.port}/static/app.js") as resp:
            js = resp.read().decode("utf-8")
            self.assertIn("localStorage", js)
            self.assertIn("exportFavoritesCsv", js)

        health = self._get_json("/api/health")
        self.assertEqual(health["app"], "osmCities")
        self.assertEqual(health["status"], "ok")

    def test_cities_limit_25_and_50_world_and_us(self) -> None:
        c25 = self._get_json("/api/cities?limit=25&scope=world")
        self.assertEqual(c25["scope"], "world")
        self.assertEqual(c25["count"], 25)
        self.assertEqual(c25["cities"][0]["rank"], 1)

        c50 = self._get_json("/api/cities?limit=50&scope=world")
        self.assertEqual(c50["scope"], "world")
        self.assertEqual(c50["count"], 50)
        self.assertGreaterEqual(c50["cities"][0]["population"], c50["cities"][-1]["population"])

        us25 = self._get_json("/api/cities?limit=25&scope=us")
        self.assertEqual(us25["scope"], "us")
        self.assertEqual(us25["count"], 25)
        self.assertEqual(us25["cities"][0]["name"], "New York")
        self.assertIn("USA", us25["cities"][0]["country"])

        us50 = self._get_json("/api/cities?limit=50&scope=us")
        self.assertEqual(us50["scope"], "us")
        self.assertEqual(us50["count"], 50)
        self.assertGreaterEqual(us50["cities"][0]["population"], us50["cities"][-1]["population"])

    def test_search_coordinates(self) -> None:
        res = self._get_json("/api/search?q=40.7128,%20-74.0060")
        self.assertEqual(res["mode"], "coordinates")
        self.assertEqual(len(res["results"]), 1)
        self.assertAlmostEqual(res["results"][0]["lat"], 40.7128, places=4)
        self.assertAlmostEqual(res["results"][0]["lon"], -74.006, places=4)

    def test_tile_proxy_and_cache(self) -> None:
        fake_png = b"\x89PNG\r\n\x1a\nfake"
        mock_resp = MagicMock(status_code=200, content=fake_png)
        self.client._session.get = MagicMock(return_value=mock_resp)  # type: ignore[method-assign]

        with urlopen(f"http://127.0.0.1:{self.port}/api/tiles/1/0/0.png") as resp:
            self.assertEqual(resp.read(), fake_png)

        # Second request should hit memory/disk cache without another upstream fetch
        with urlopen(f"http://127.0.0.1:{self.port}/api/tiles/1/0/0.png") as resp:
            self.assertEqual(resp.read(), fake_png)
        self.assertEqual(self.client._session.get.call_count, 1)

    def test_path_traversal_blocked(self) -> None:
        with self.assertRaises(HTTPError) as ctx:
            urlopen(f"http://127.0.0.1:{self.port}/static/../../main.py")
        self.assertIn(ctx.exception.code, (403, 404))


if __name__ == "__main__":
    unittest.main()
