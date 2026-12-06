"""Direct OpenStreetMap API client for osmCities.

Talks directly to:
  - Overpass API (major populated city nodes from OpenStreetMap)
  - Nominatim API (forward location search & reverse geocoding)
  - OpenStreetMap Standard Tile Server (with local disk + memory caching)
"""

from __future__ import annotations

import json
import math
import re
import threading
import time
from collections import OrderedDict
from dataclasses import dataclass, asdict
from pathlib import Path
from typing import Any

import requests

from .city_data import FALLBACK_OSM_CITIES, FALLBACK_US_OSM_CITIES

USER_AGENT = "osmCities/0.1.0 (https://www.openstreetmap.org/copyright; local Python map explorer)"

OSM_CORE_NODES_URL = "https://api.openstreetmap.org/api/0.6/nodes.json"
OVERPASS_ENDPOINTS = (
    "https://overpass-api.de/api/interpreter",
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
)
NOMINATIM_SEARCH_URL = "https://nominatim.openstreetmap.org/search"
NOMINATIM_REVERSE_URL = "https://nominatim.openstreetmap.org/reverse"
OSM_TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png"
ESRI_SATELLITE_TILE_URL = (
    "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
)
ESRI_HYBRID_LABELS_TILE_URL = (
    "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}"
)

TILE_LAYERS: dict[str, dict[str, Any]] = {
    "osm": {
        "url": OSM_TILE_URL,
        "ext": "png",
        "content_type": "image/png",
        "max_zoom": 19,
    },
    "satellite": {
        "url": ESRI_SATELLITE_TILE_URL,
        "ext": "jpg",
        "content_type": "image/jpeg",
        "max_zoom": 18,
    },
    "hybrid_labels": {
        "url": ESRI_HYBRID_LABELS_TILE_URL,
        "ext": "png",
        "content_type": "image/png",
        "max_zoom": 18,
    },
}

# Verified OpenStreetMap place=city node IDs for the world's most populated cities.
# Queried live in a single request via OpenStreetMap Core API v0.6 (/api/0.6/nodes.json)
# to retrieve authoritative live populations, names, and coordinates directly from OSM.
MAJOR_CITY_OSM_NODES: dict[int, str] = {
    778910398: "China",          # Shanghai
    25248662: "China",           # Beijing
    3442474911: "Bangladesh",    # Dhaka
    244077729: "China",          # Chengdu
    3510661780: "China",         # Shenzhen
    27043346: "DR Congo",        # Kinshasa
    14069907105: "India",        # Delhi
    1882099475: "Turkey",        # Istanbul
    3181550515: "Pakistan",      # Karachi
    244080443: "China",          # Guangzhou
    369486734: "Vietnam",        # Ho Chi Minh City
    244082077: "China",          # Tianjin
    265018692: "Japan",          # Tokyo
    1686293227: "Russia",        # Moscow
    244082219: "China",          # Wuhan
    16173235: "India",           # Mumbai
    30674098: "Brazil",          # São Paulo
    1886594378: "Pakistan",      # Lahore
    3401391999: "India",         # Bengaluru
    29939632: "Indonesia",       # Jakarta
    27565124: "Nigeria",         # Lagos
    734098547: "China",          # Chongqing
    4289361265: "Peru",          # Lima
    25960293: "Iran",            # Tehran
    1912365631: "South Korea",   # Seoul
    62270270: "Mexico",          # Mexico City
    271613766: "Egypt",          # Cairo
    107775: "United Kingdom",    # London
    61785451: "United States",   # New York
    74132064: "Vietnam",         # Hanoi
    5113294541: "China",         # Dongguan
    671806634: "Colombia",       # Bogotá
    1046100133: "Côte d'Ivoire", # Abidjan
    24330691: "China",           # Hong Kong
    21034458: "Iraq",            # Baghdad
    10029899747: "India",        # Surat
    245640543: "India",          # Hyderabad
    245711197: "India",          # Ahmedabad
    27565076: "Ethiopia",        # Addis Ababa
    34582422: "Brazil",          # Rio de Janeiro
    50016356: "Chile",           # Santiago
    25869410: "Turkey",          # Ankara
    27490597: "Russia",          # Saint Petersburg
    531668011: "Singapore",      # Singapore
    1628207792: "Thailand",      # Bangkok
    27565027: "Tanzania",        # Dar es Salaam
    315358390: "Saudi Arabia",   # Riyadh
    27564941: "Angola",          # Luanda
    26576175: "Myanmar",         # Yangon
    13766899: "Australia",       # Sydney
    3233393892: "India",         # Chennai
    21579127: "Australia",       # Melbourne
    245707150: "India",          # Kolkata
    1738808199: "United States", # Los Angeles
    81590481: "Argentina",       # Buenos Aires
}

# Verified OpenStreetMap place=city node IDs for the top 50 United States cities.
# Queried live via OpenStreetMap Core API v0.6 (/api/0.6/nodes.json).
US_CITY_OSM_NODES: dict[int, str] = {
    61785451: "New York, USA",
    1738808199: "California, USA",
    153388690: "Illinois, USA",
    27526178: "Texas, USA",
    150964064: "Arizona, USA",
    5518033962: "Pennsylvania, USA",
    27090054: "Texas, USA",
    1824135555: "California, USA",
    26506087: "Texas, USA",
    1690212988: "California, USA",
    27286467: "Texas, USA",
    1801308037: "Texas, USA",
    154321322: "Florida, USA",
    153982815: "Ohio, USA",
    153353016: "Indiana, USA",
    26819236: "California, USA",
    29546940: "Washington, USA",
    151465650: "Colorado, USA",
    1917310844: "Oklahoma, USA",
    31551114: "Nevada, USA",
    50688894: "Texas, USA",
    158809705: "Massachusetts, USA",
    18994998: "Michigan, USA",
    158368533: "District of Columbia, USA",
    38451000: "Tennessee, USA",
    1666626393: "Oregon, USA",
    151364154: "Tennessee, USA",
    153369793: "Kentucky, USA",
    671113: "Maryland, USA",
    873099231: "Wisconsin, USA",
    151364049: "New Mexico, USA",
    150964034: "Arizona, USA",
    1956099531: "California, USA",
    1856296860: "Missouri, USA",
    153843609: "Georgia, USA",
    158618991: "North Carolina, USA",
    150959789: "California, USA",
    151499384: "Nebraska, USA",
    151363387: "Colorado, USA",
    1979158327: "Virginia, USA",
    154158458: "Florida, USA",
    99513584: "Florida, USA",
    151538698: "Minnesota, USA",
    1979182884: "California, USA",
    153970120: "Florida, USA",
    1917308451: "Oklahoma, USA",
    151817485: "Kansas, USA",
    28110976: "Louisiana, USA",
    18948478: "Ohio, USA",
    21442033: "Hawaii, USA",
}

DEFAULT_CITIES_LIMIT = 25
MAX_CITIES_LIMIT = 200

OVERPASS_WORLD_CITIES_QUERY = """
[out:json][timeout:18];
node["place"="city"]["population"~"^([1-9][0-9]{6}|[1-5][0-9]{7})$"];
out body;
""".strip()

OVERPASS_US_CITIES_QUERY = """
[out:json][timeout:18];
area["ISO3166-1"="US"][admin_level=2]->.us;
node["place"="city"]["population"~"^([1-9][0-9]{5}|[1-9][0-9]{6})$"](area.us);
out body;
""".strip()

CITIES_CACHE_TTL_SECONDS = 24 * 60 * 60  # 24 hours
TILE_MEMORY_CACHE_MAX = 512


@dataclass(frozen=True)
class CityRecord:
    osm_id: int
    name: str
    local_name: str
    country: str
    population: int
    lat: float
    lon: float
    rank: int = 0

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


def parse_population(raw: Any) -> int | None:
    """Parse an OpenStreetMap population tag into a clean positive integer."""
    if raw is None:
        return None
    text = str(raw).strip()
    if not text:
        return None
    # Strip trailing notes like "1234567 (2020)" or "~1,200,000"
    text = text.lstrip("~≈> ")
    match = re.match(r"^(\d[\d,\s._]*)", text)
    if not match:
        return None
    digits = re.sub(r"[^\d]", "", match.group(1))
    if not digits:
        return None
    value = int(digits)
    # Guard against obviously malformed OSM tags (e.g. > 100M for a single city)
    if value <= 0 or value > 60_000_000:
        return None
    return value


def parse_lat_lon(query: str) -> tuple[float, float] | None:
    """Parse latitude/longitude strings in common formats.

    Supported formats:
      - "40.7128, -74.0060"
      - "40.7128 -74.0060"
      - "40.7128° N, 74.0060° W"
      - "N40.7128 W74.0060"
      - "lat: 35.68, lon: 139.76"
    """
    if not query:
        return None
    cleaned = query.strip()
    if not cleaned:
        return None

    # Strip optional labels like "lat:", "lon:", "lng:"
    cleaned = re.sub(r"\b(?:lat(?:itude)?|lon(?:gitude)?|lng)\s*[:=]\s*", "", cleaned, flags=re.IGNORECASE)

    # Pattern with optional cardinal hemisphere indicators (before or after number)
    coord_part = r"([NSEW])?\s*([+-]?\d+(?:\.\d+)?)\s*°?\s*([NSEW])?"
    full_pattern = rf"^\s*{coord_part}\s*[,;/\s]+\s*{coord_part}\s*$"
    match = re.match(full_pattern, cleaned, flags=re.IGNORECASE)
    if not match:
        return None

    h1_pre, num1, h1_post, h2_pre, num2, h2_post = match.groups()
    h1 = (h1_pre or h1_post or "").upper()
    h2 = (h2_pre or h2_post or "").upper()

    if h1_pre and h1_post:
        return None
    if h2_pre and h2_post:
        return None

    try:
        v1 = float(num1)
        v2 = float(num2)
    except ValueError:
        return None

    # Apply hemisphere signs
    if h1 in ("S", "W"):
        v1 = -abs(v1)
    elif h1 in ("N", "E"):
        v1 = abs(v1)

    if h2 in ("S", "W"):
        v2 = -abs(v2)
    elif h2 in ("N", "E"):
        v2 = abs(v2)

    # Swap if user wrote lon first with E/W and lat second with N/S
    if h1 in ("E", "W") and h2 in ("N", "S"):
        lat, lon = v2, v1
    else:
        lat, lon = v1, v2

    if not (-90.0 <= lat <= 90.0 and -180.0 <= lon <= 180.0):
        return None

    return (round(lat, 6), round(lon, 6))


def _haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


class OSMClient:
    """Client for OpenStreetMap Overpass, Nominatim, and Tile APIs."""

    def __init__(self, cache_dir: Path | None = None) -> None:
        self.cache_dir = cache_dir or (Path(__file__).resolve().parent.parent / ".cache")
        self.tiles_dir = self.cache_dir / "tiles"
        self.cache_dir.mkdir(parents=True, exist_ok=True)
        self.tiles_dir.mkdir(parents=True, exist_ok=True)

        self._session = requests.Session()
        self._session.headers.update({"User-Agent": USER_AGENT})
        self._tile_lock = threading.Lock()
        self._tile_mem: OrderedDict[tuple[str, int, int, int], bytes] = OrderedDict()
        self._cities_lock = threading.Lock()
        self._nominatim_lock = threading.Lock()
        self._last_nominatim_ts = 0.0

    # ------------------------------------------------------------------
    # Cities (OpenStreetMap Core API v0.6 + Overpass API)
    # ------------------------------------------------------------------
    def _cities_cache_file(self, scope: str) -> Path:
        return self.cache_dir / f"osm_cities_{scope}.json"

    def get_top_cities(
        self,
        limit: int = DEFAULT_CITIES_LIMIT,
        scope: str = "world",
        force_refresh: bool = False,
    ) -> dict[str, Any]:
        limit = max(1, min(int(limit), MAX_CITIES_LIMIT))
        scope = "us" if str(scope).strip().lower() in ("us", "usa", "united_states", "united-states") else "world"

        with self._cities_lock:
            cached = self._load_cached_cities(scope)
            if cached and not force_refresh:
                age = time.time() - cached.get("fetched_at", 0)
                if age < CITIES_CACHE_TTL_SECONDS and len(cached.get("cities") or []) >= limit:
                    return self._slice_cities_payload(cached, limit, scope)

            live_payload: dict[str, Any] | None = None
            if limit <= 50:
                # Query OpenStreetMap Core API v0.6 directly (fast ~0.5s authoritative OSM node fetch)
                live_payload = self._fetch_cities_from_osm_core_api(scope=scope)
                if not live_payload:
                    live_payload = self._fetch_cities_from_overpass(scope=scope)
            else:
                # For Top 100 / Top 200, query Overpass API first for full live coverage
                live_payload = self._fetch_cities_from_overpass(scope=scope)
                if not live_payload or len(live_payload.get("cities") or []) < limit:
                    core_payload = self._fetch_cities_from_osm_core_api(scope=scope)
                    base_live = live_payload if (live_payload and len(live_payload.get("cities") or []) >= len((core_payload or {}).get("cities") or [])) else core_payload
                    if base_live:
                        live_payload = self._merge_with_fallback(base_live, scope=scope)

            if live_payload:
                if force_refresh or not cached or len(live_payload.get("cities") or []) >= len(cached.get("cities") or []):
                    self._save_cached_cities(scope, live_payload)
                return self._slice_cities_payload(live_payload, limit, scope)

            # If live failed, prefer stale cache when it satisfies the requested limit
            if cached and len(cached.get("cities") or []) >= limit:
                stale = dict(cached)
                stale["source"] = "cached_osm_api"
                return self._slice_cities_payload(stale, limit, scope)

            fallback_payload = self._build_fallback_payload(scope=scope)
            return self._slice_cities_payload(fallback_payload, limit, scope)

    def _fetch_cities_from_osm_core_api(self, scope: str = "world") -> dict[str, Any] | None:
        node_map = US_CITY_OSM_NODES if scope == "us" else MAJOR_CITY_OSM_NODES
        node_ids = ",".join(str(nid) for nid in node_map)
        try:
            resp = self._session.get(
                OSM_CORE_NODES_URL,
                params={"nodes": node_ids},
                timeout=10,
            )
            if resp.status_code != 200:
                return None
            raw = resp.json()
            elements = raw.get("elements", [])
            parsed = self._normalize_overpass_elements(elements, scope=scope, max_results=MAX_CITIES_LIMIT)
            if len(parsed) >= 25:
                return {
                    "scope": scope,
                    "source": "live_osm_api",
                    "source_label": "OpenStreetMap API v0.6 (Live)",
                    "endpoint": OSM_CORE_NODES_URL,
                    "fetched_at": time.time(),
                    "cities": [c.to_dict() for c in parsed[:MAX_CITIES_LIMIT]],
                }
        except (requests.RequestException, ValueError):
            return None
        return None

    def _slice_cities_payload(self, payload: dict[str, Any], limit: int, scope: str = "world") -> dict[str, Any]:
        cities = payload["cities"][:limit]
        return {
            "scope": scope,
            "source": payload["source"],
            "source_label": payload["source_label"],
            "endpoint": payload.get("endpoint", ""),
            "fetched_at": payload.get("fetched_at", 0),
            "total_available": len(payload["cities"]),
            "count": len(cities),
            "attribution": "© OpenStreetMap contributors",
            "cities": cities,
        }

    def _load_cached_cities(self, scope: str = "world") -> dict[str, Any] | None:
        cache_path = self._cities_cache_file(scope)
        if not cache_path.exists():
            return None
        try:
            data = json.loads(cache_path.read_text(encoding="utf-8"))
            if isinstance(data, dict) and isinstance(data.get("cities"), list) and len(data["cities"]) >= 25:
                return data
        except (OSError, ValueError):
            return None
        return None

    def _save_cached_cities(self, scope: str, payload: dict[str, Any]) -> None:
        try:
            self._cities_cache_file(scope).write_text(
                json.dumps(payload, ensure_ascii=False, indent=2),
                encoding="utf-8",
            )
        except OSError:
            pass

    def _fetch_cities_from_overpass(self, scope: str = "world") -> dict[str, Any] | None:
        query = OVERPASS_US_CITIES_QUERY if scope == "us" else OVERPASS_WORLD_CITIES_QUERY
        for endpoint in OVERPASS_ENDPOINTS:
            try:
                resp = self._session.post(
                    endpoint,
                    data={"data": query},
                    timeout=18,
                )
                if resp.status_code != 200:
                    continue
                raw = resp.json()
                elements = raw.get("elements", [])
                parsed = self._normalize_overpass_elements(elements, scope=scope, max_results=MAX_CITIES_LIMIT)
                if len(parsed) >= 25:
                    return {
                        "scope": scope,
                        "source": "live_osm_overpass",
                        "source_label": "OpenStreetMap Overpass API (Live)",
                        "endpoint": endpoint,
                        "fetched_at": time.time(),
                        "cities": [c.to_dict() for c in parsed[:MAX_CITIES_LIMIT]],
                    }
            except (requests.RequestException, ValueError):
                continue
        return None

    @staticmethod
    def _normalize_overpass_elements(
        elements: list[dict[str, Any]],
        scope: str = "world",
        max_results: int = MAX_CITIES_LIMIT,
    ) -> list[CityRecord]:
        node_labels = US_CITY_OSM_NODES if scope == "us" else MAJOR_CITY_OSM_NODES
        candidates: list[CityRecord] = []
        for elem in elements:
            if elem.get("type") != "node":
                continue
            lat = elem.get("lat")
            lon = elem.get("lon")
            tags = elem.get("tags") or {}
            if lat is None or lon is None:
                continue

            pop = parse_population(tags.get("population"))
            if not pop:
                continue

            local_name = str(tags.get("name") or "").strip()
            en_name = str(tags.get("name:en") or tags.get("int_name") or local_name).strip()
            if not en_name:
                continue
            osm_id = int(elem["id"])
            if scope == "us":
                state_tag = str(tags.get("is_in:state") or tags.get("addr:state") or "").strip()
                country = str(
                    US_CITY_OSM_NODES.get(osm_id)
                    or (f"{state_tag}, USA" if state_tag else "United States")
                ).strip()
            else:
                country = str(
                    tags.get("is_in:country")
                    or tags.get("addr:country")
                    or tags.get("is_in:country_code")
                    or node_labels.get(osm_id, "")
                ).strip()

            candidates.append(
                CityRecord(
                    osm_id=osm_id,
                    name=en_name,
                    local_name=local_name or en_name,
                    country=country,
                    population=pop,
                    lat=round(float(lat), 6),
                    lon=round(float(lon), 6),
                )
            )

        # Sort highest population first
        candidates.sort(key=lambda c: c.population, reverse=True)

        # Deduplicate near-identical city nodes
        dedup_km = 5.0 if scope == "us" else 20.0
        deduped: list[CityRecord] = []
        seen_names: set[str] = set()
        for city in candidates:
            key = f"{city.name.lower()}|{city.country.lower()}" if scope == "us" and city.country else city.name.lower()
            if key in seen_names:
                continue
            too_close = any(_haversine_km(city.lat, city.lon, ex.lat, ex.lon) < dedup_km for ex in deduped)
            if too_close:
                continue
            seen_names.add(key)
            deduped.append(
                CityRecord(
                    osm_id=city.osm_id,
                    name=city.name,
                    local_name=city.local_name,
                    country=city.country,
                    population=city.population,
                    lat=city.lat,
                    lon=city.lon,
                    rank=len(deduped) + 1,
                )
            )
            if len(deduped) >= max_results:
                break
        return deduped

    @staticmethod
    def _merge_with_fallback(live_payload: dict[str, Any], scope: str = "world") -> dict[str, Any]:
        """Supplement live OSM cities with fallback snapshot entries up to MAX_CITIES_LIMIT."""
        dedup_km = 5.0 if scope == "us" else 20.0
        merged: list[dict[str, Any]] = [dict(c) for c in (live_payload.get("cities") or [])]
        seen_ids = {int(c["osm_id"]) for c in merged if c.get("osm_id") is not None}
        seen_keys = {
            (
                f"{str(c.get('name', '')).lower()}|{str(c.get('country', '')).lower()}"
                if scope == "us" and c.get("country")
                else str(c.get("name", "")).lower()
            )
            for c in merged
        }

        fallback_list = FALLBACK_US_OSM_CITIES if scope == "us" else FALLBACK_OSM_CITIES
        for item in sorted(fallback_list, key=lambda c: c["population"], reverse=True):
            if len(merged) >= MAX_CITIES_LIMIT:
                break
            if int(item["osm_id"]) in seen_ids:
                continue
            key = (
                f"{item['name'].lower()}|{item['country'].lower()}"
                if scope == "us" and item.get("country")
                else item["name"].lower()
            )
            if key in seen_keys:
                continue
            if any(_haversine_km(item["lat"], item["lon"], ex["lat"], ex["lon"]) < dedup_km for ex in merged):
                continue
            seen_ids.add(int(item["osm_id"]))
            seen_keys.add(key)
            merged.append(dict(item))

        merged.sort(key=lambda c: c["population"], reverse=True)
        for idx, rec in enumerate(merged[:MAX_CITIES_LIMIT], start=1):
            rec["rank"] = idx

        return {
            "scope": scope,
            "source": live_payload.get("source", "live_osm_api"),
            "source_label": f"{live_payload.get('source_label', 'OpenStreetMap API')} + Snapshot",
            "endpoint": live_payload.get("endpoint", OSM_CORE_NODES_URL),
            "fetched_at": live_payload.get("fetched_at", time.time()),
            "cities": merged[:MAX_CITIES_LIMIT],
        }

    @staticmethod
    def _build_fallback_payload(scope: str = "world") -> dict[str, Any]:
        source_list = FALLBACK_US_OSM_CITIES if scope == "us" else FALLBACK_OSM_CITIES
        ordered = sorted(source_list, key=lambda c: c["population"], reverse=True)
        cities = []
        for idx, item in enumerate(ordered[:MAX_CITIES_LIMIT], start=1):
            rec = dict(item)
            rec["rank"] = idx
            cities.append(rec)
        return {
            "scope": scope,
            "source": "osm_fallback_snapshot",
            "source_label": "OpenStreetMap City Snapshot (Offline Fallback)",
            "endpoint": OSM_CORE_NODES_URL,
            "fetched_at": time.time(),
            "cities": cities,
        }

    # ------------------------------------------------------------------
    # Search & Reverse Geocoding (Nominatim API)
    # ------------------------------------------------------------------
    def _respect_nominatim_rate_limit(self) -> None:
        with self._nominatim_lock:
            now = time.monotonic()
            elapsed = now - self._last_nominatim_ts
            if elapsed < 1.05:
                time.sleep(1.05 - elapsed)
            self._last_nominatim_ts = time.monotonic()

    def search_location(self, query: str) -> dict[str, Any]:
        """Smart search: navigates directly on lat/lon or searches OSM Nominatim."""
        text = (query or "").strip()
        if not text:
            return {"mode": "error", "error": "Enter a location name or latitude, longitude."}

        coords = parse_lat_lon(text)
        if coords is not None:
            lat, lon = coords
            label = f"{lat:.5f}, {lon:.5f}"
            reverse_info = self.reverse_geocode(lat, lon)
            display_name = reverse_info.get("display_name") or label
            return {
                "mode": "coordinates",
                "query": text,
                "results": [
                    {
                        "name": display_name,
                        "short_name": reverse_info.get("short_name") or "Direct Coordinates",
                        "lat": lat,
                        "lon": lon,
                        "zoom": 13,
                        "type": "coordinates",
                        "osm_id": reverse_info.get("osm_id"),
                        "osm_type": reverse_info.get("osm_type"),
                    }
                ],
                "attribution": "© OpenStreetMap contributors",
            }

        self._respect_nominatim_rate_limit()
        try:
            resp = self._session.get(
                NOMINATIM_SEARCH_URL,
                params={
                    "q": text,
                    "format": "jsonv2",
                    "addressdetails": 1,
                    "limit": 6,
                    "accept-language": "en",
                },
                timeout=15,
            )
            resp.raise_for_status()
            raw_results = resp.json()
        except (requests.RequestException, ValueError) as exc:
            return {
                "mode": "error",
                "error": f"OpenStreetMap Nominatim search failed: {exc}",
            }

        formatted = []
        for item in raw_results:
            lat = float(item["lat"])
            lon = float(item["lon"])
            bbox = item.get("boundingbox")
            zoom = self._zoom_from_bbox(bbox, item.get("type", ""))
            display_name = item.get("display_name", text)
            short_name = item.get("name") or display_name.split(",")[0].strip()
            formatted.append(
                {
                    "name": display_name,
                    "short_name": short_name,
                    "lat": round(lat, 6),
                    "lon": round(lon, 6),
                    "zoom": zoom,
                    "type": item.get("type") or item.get("class") or "place",
                    "osm_id": item.get("osm_id"),
                    "osm_type": item.get("osm_type"),
                    "boundingbox": bbox,
                }
            )

        return {
            "mode": "location",
            "query": text,
            "results": formatted,
            "attribution": "© OpenStreetMap contributors",
        }

    def reverse_geocode(self, lat: float, lon: float) -> dict[str, Any]:
        self._respect_nominatim_rate_limit()
        try:
            resp = self._session.get(
                NOMINATIM_REVERSE_URL,
                params={
                    "lat": lat,
                    "lon": lon,
                    "format": "jsonv2",
                    "accept-language": "en",
                },
                timeout=10,
            )
            if resp.status_code != 200:
                return {}
            data = resp.json()
            if "error" in data:
                return {}
            display_name = data.get("display_name", "")
            addr = data.get("address") or {}
            short = (
                data.get("name")
                or addr.get("city")
                or addr.get("town")
                or addr.get("village")
                or addr.get("state")
                or addr.get("country")
                or (display_name.split(",")[0].strip() if display_name else "")
            )
            return {
                "display_name": display_name,
                "short_name": short,
                "osm_id": data.get("osm_id"),
                "osm_type": data.get("osm_type"),
            }
        except (requests.RequestException, ValueError):
            return {}

    @staticmethod
    def _zoom_from_bbox(bbox: list[str] | None, place_type: str) -> int:
        if bbox and len(bbox) == 4:
            try:
                lat_span = abs(float(bbox[1]) - float(bbox[0]))
                lon_span = abs(float(bbox[3]) - float(bbox[2]))
                span = max(lat_span, lon_span)
                if span > 30:
                    return 4
                if span > 10:
                    return 6
                if span > 3:
                    return 8
                if span > 0.8:
                    return 10
                if span > 0.15:
                    return 12
                if span > 0.03:
                    return 14
                return 15
            except ValueError:
                pass
        if place_type in ("country", "continent"):
            return 5
        if place_type in ("state", "region"):
            return 7
        return 12

    # ------------------------------------------------------------------
    # Map Tiles (OSM Standard + Esri World Imagery / Hybrid Labels with local cache)
    # ------------------------------------------------------------------
    @staticmethod
    def get_tile_content_type(layer: str = "osm") -> str | None:
        cfg = TILE_LAYERS.get(layer)
        return str(cfg["content_type"]) if cfg else None

    def get_tile(self, z: int, x: int, y: int, layer: str = "osm") -> bytes | None:
        cfg = TILE_LAYERS.get(layer)
        if cfg is None:
            return None
        if z < 0 or z > int(cfg["max_zoom"]):
            return None
        max_tile = 1 << z
        if x < 0 or x >= max_tile or y < 0 or y >= max_tile:
            return None

        key = (layer, z, x, y)
        with self._tile_lock:
            cached = self._tile_mem.get(key)
            if cached is not None:
                self._tile_mem.move_to_end(key)
                return cached

        ext = str(cfg["ext"])
        if layer == "osm":
            tile_path = self.tiles_dir / str(z) / str(x) / f"{y}.{ext}"
        else:
            tile_path = self.tiles_dir / layer / str(z) / str(x) / f"{y}.{ext}"

        if tile_path.exists():
            try:
                data = tile_path.read_bytes()
                if data:
                    self._remember_tile(key, data)
                    return data
            except OSError:
                pass

        url = str(cfg["url"]).format(z=z, x=x, y=y)
        try:
            resp = self._session.get(url, timeout=12)
            if resp.status_code != 200 or not resp.content:
                return None
            data = resp.content
        except requests.RequestException:
            return None

        try:
            tile_path.parent.mkdir(parents=True, exist_ok=True)
            tile_path.write_bytes(data)
        except OSError:
            pass

        self._remember_tile(key, data)
        return data

    def _remember_tile(self, key: tuple[str, int, int, int], data: bytes) -> None:
        with self._tile_lock:
            self._tile_mem[key] = data
            self._tile_mem.move_to_end(key)
            while len(self._tile_mem) > TILE_MEMORY_CACHE_MAX:
                self._tile_mem.popitem(last=False)
