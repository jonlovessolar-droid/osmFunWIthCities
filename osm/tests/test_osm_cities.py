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

    def test_merge_with_fallback_reaches_200_sorted(self) -> None:
        partial_live = {
            "scope": "world",
            "source": "live_osm_api",
            "source_label": "OpenStreetMap API v0.6 (Live)",
            "cities": [
                {
                    "osm_id": 25107185,
                    "name": "Shanghai",
                    "local_name": "上海市",
                    "country": "China",
                    "population": 24870895,
                    "lat": 31.232344,
                    "lon": 121.469102,
                    "rank": 1,
                }
            ],
        }
        merged_world = OSMClient._merge_with_fallback(partial_live, scope="world")
        self.assertEqual(len(merged_world["cities"]), 200)
        pops = [c["population"] for c in merged_world["cities"]]
        self.assertEqual(pops, sorted(pops, reverse=True))
        self.assertEqual(merged_world["cities"][0]["rank"], 1)
        self.assertEqual(merged_world["cities"][-1]["rank"], 200)

        merged_us = OSMClient._merge_with_fallback({"scope": "us", "cities": []}, scope="us")
        self.assertEqual(len(merged_us["cities"]), 200)
        us_pops = [c["population"] for c in merged_us["cities"]]
        self.assertEqual(us_pops, sorted(us_pops, reverse=True))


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
            self.assertIn("osmCities- Python Version - 1.1", html)
            self.assertIn("OpenStreetMap contributors", html)
            self.assertIn('id="mapFavoriteBtn"', html)
            self.assertIn('id="showFavoritesLink"', html)
            self.assertIn('id="favoritesSection"', html)
            self.assertIn('id="exportFavoritesBtn"', html)
            self.assertIn('id="cityDropdownSelect"', html)
            self.assertIn('id="toggleBubblesBtn"', html)
            self.assertIn('role="switch"', html)
            self.assertIn('aria-checked="false"', html)
            self.assertIn('id="bubbleStageWrap" class="bubble-stage-wrap hidden"', html)
            self.assertIn('id="btnTop100"', html)
            self.assertIn('id="btnTop200"', html)
            self.assertIn('class="seg-btn active" data-limit="25" id="btnTop25"', html)
            self.assertIn('id="styleSatelliteBtn"', html)
            self.assertIn('id="styleHybridBtn"', html)
            self.assertIn('id="overlayTileLayer"', html)

        with urlopen(f"http://127.0.0.1:{self.port}/static/app.js") as resp:
            js = resp.read().decode("utf-8")
            self.assertIn("localStorage", js)
            self.assertIn("exportFavoritesCsv", js)
            self.assertIn("getCitiesSortedByPopulationDesc", js)
            self.assertIn("renderCityDropdown", js)
            self.assertIn("setBubblesVisible", js)
            self.assertIn("setMapStyle", js)

        health = self._get_json("/api/health")
        self.assertEqual(health["app"], "osmCities")
        self.assertEqual(health["status"], "ok")

    def test_cities_limit_25_50_100_200_world_and_us(self) -> None:
        # Default limit should be 25
        default_world = self._get_json("/api/cities")
        self.assertEqual(default_world["scope"], "world")
        self.assertEqual(default_world["count"], 25)
        self.assertEqual(default_world["cities"][0]["rank"], 1)

        for limit in (25, 50, 100, 200):
            world = self._get_json(f"/api/cities?limit={limit}&scope=world")
            self.assertEqual(world["scope"], "world")
            self.assertEqual(world["count"], limit)
            self.assertEqual(world["cities"][0]["rank"], 1)
            self.assertEqual(world["cities"][-1]["rank"], limit)
            self.assertGreaterEqual(world["cities"][0]["population"], world["cities"][-1]["population"])

            us = self._get_json(f"/api/cities?limit={limit}&scope=us")
            self.assertEqual(us["scope"], "us")
            self.assertEqual(us["count"], limit)
            self.assertEqual(us["cities"][0]["name"], "New York")
            self.assertIn("USA", us["cities"][0]["country"])
            self.assertEqual(us["cities"][-1]["rank"], limit)
            self.assertGreaterEqual(us["cities"][0]["population"], us["cities"][-1]["population"])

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

    def test_satellite_and_hybrid_tile_proxy_and_cache(self) -> None:
        fake_jpg = b"\xff\xd8\xff\xe0fake-satellite-jpg"
        fake_labels_png = b"\x89PNG\r\n\x1a\nfake-labels"

        def fake_get(url: str, timeout: int = 12) -> MagicMock:
            if "World_Imagery" in url:
                return MagicMock(status_code=200, content=fake_jpg)
            if "World_Boundaries_and_Places" in url:
                return MagicMock(status_code=200, content=fake_labels_png)
            return MagicMock(status_code=404, content=b"")

        self.client._session.get = MagicMock(side_effect=fake_get)  # type: ignore[method-assign]

        with urlopen(f"http://127.0.0.1:{self.port}/api/tiles/satellite/3/2/1.jpg") as resp:
            self.assertEqual(resp.headers.get("Content-Type"), "image/jpeg")
            self.assertEqual(resp.read(), fake_jpg)
        # Esri uses {z}/{y}/{x} order -> /tile/3/1/2
        self.assertIn("/tile/3/1/2", self.client._session.get.call_args_list[0].args[0])

        # Second satellite request hits cache
        with urlopen(f"http://127.0.0.1:{self.port}/api/tiles/satellite/3/2/1.jpg") as resp:
            self.assertEqual(resp.read(), fake_jpg)
        self.assertEqual(self.client._session.get.call_count, 1)

        # Hybrid labels overlay uses separate layer & PNG content type
        with urlopen(f"http://127.0.0.1:{self.port}/api/tiles/hybrid_labels/3/2/1.png") as resp:
            self.assertEqual(resp.headers.get("Content-Type"), "image/png")
            self.assertEqual(resp.read(), fake_labels_png)
        self.assertIn("/tile/3/1/2", self.client._session.get.call_args_list[1].args[0])
        self.assertEqual(self.client._session.get.call_count, 2)

        # Unknown tile layer should return 404
        with self.assertRaises(HTTPError) as ctx:
            urlopen(f"http://127.0.0.1:{self.port}/api/tiles/bogus_layer/1/0/0.png")
        self.assertEqual(ctx.exception.code, 404)

    def test_path_traversal_blocked(self) -> None:
        with self.assertRaises(HTTPError) as ctx:
            urlopen(f"http://127.0.0.1:{self.port}/static/../../main.py")
        self.assertIn(ctx.exception.code, (403, 404))


if __name__ == "__main__":
    unittest.main()
