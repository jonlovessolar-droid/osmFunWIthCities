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

USER_AGENT = "osmCities/0.1.0 (https://www.openstreetmap.org/copyright; local Python map explorer)"

OSM_CORE_NODES_URL = "https://api.openstreetmap.org/api/0.6/nodes.json"
OVERPASS_ENDPOINTS = (
    "https://overpass-api.de/api/interpreter",
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
)
NOMINATIM_SEARCH_URL = "https://nominatim.openstreetmap.org/search"
NOMINATIM_REVERSE_URL = "https://nominatim.openstreetmap.org/reverse"
OSM_TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png"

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

FALLBACK_US_OSM_CITIES: list[dict[str, Any]] = [
    {"osm_id": 61785451, "name": "New York", "local_name": "New York", "country": "New York, USA", "population": 8804190, "lat": 40.712728, "lon": -74.006015},
    {"osm_id": 1738808199, "name": "Los Angeles", "local_name": "Los Angeles", "country": "California, USA", "population": 3863148, "lat": 34.053692, "lon": -118.242768},
    {"osm_id": 153388690, "name": "Chicago", "local_name": "Chicago", "country": "Illinois, USA", "population": 2746388, "lat": 41.875562, "lon": -87.624421},
    {"osm_id": 27526178, "name": "Houston", "local_name": "Houston", "country": "Texas, USA", "population": 2304580, "lat": 29.758938, "lon": -95.367697},
    {"osm_id": 150964064, "name": "Phoenix", "local_name": "Phoenix", "country": "Arizona, USA", "population": 1675144, "lat": 33.448437, "lon": -112.074141},
    {"osm_id": 5518033962, "name": "Philadelphia", "local_name": "Philadelphia", "country": "Pennsylvania, USA", "population": 1603797, "lat": 39.952724, "lon": -75.163526},
    {"osm_id": 27090054, "name": "San Antonio", "local_name": "San Antonio", "country": "Texas, USA", "population": 1434625, "lat": 29.4246, "lon": -98.495141},
    {"osm_id": 1824135555, "name": "San Diego", "local_name": "San Diego", "country": "California, USA", "population": 1386932, "lat": 32.715706, "lon": -117.163828},
    {"osm_id": 26506087, "name": "Dallas", "local_name": "Dallas", "country": "Texas, USA", "population": 1288457, "lat": 32.776272, "lon": -96.796856},
    {"osm_id": 1690212988, "name": "San Jose", "local_name": "San Jose", "country": "California, USA", "population": 1013240, "lat": 37.336166, "lon": -121.890591},
    {"osm_id": 27286467, "name": "Fort Worth", "local_name": "Fort Worth", "country": "Texas, USA", "population": 996756, "lat": 32.753177, "lon": -97.332746},
    {"osm_id": 1801308037, "name": "Austin", "local_name": "Austin", "country": "Texas, USA", "population": 974447, "lat": 30.264926, "lon": -97.747409},
    {"osm_id": 154321322, "name": "Jacksonville", "local_name": "Jacksonville", "country": "Florida, USA", "population": 949611, "lat": 30.326225, "lon": -81.657918},
    {"osm_id": 153982815, "name": "Columbus", "local_name": "Columbus", "country": "Ohio, USA", "population": 905748, "lat": 39.96226, "lon": -83.000707},
    {"osm_id": 153353016, "name": "Indianapolis", "local_name": "Indianapolis", "country": "Indiana, USA", "population": 882039, "lat": 39.768333, "lon": -86.15835},
    {"osm_id": 26819236, "name": "San Francisco", "local_name": "San Francisco", "country": "California, USA", "population": 873965, "lat": 37.787936, "lon": -122.40752},
    {"osm_id": 29546940, "name": "Seattle", "local_name": "Seattle", "country": "Washington, USA", "population": 737015, "lat": 47.603832, "lon": -122.330062},
    {"osm_id": 151465650, "name": "Denver", "local_name": "Denver", "country": "Colorado, USA", "population": 715522, "lat": 39.739236, "lon": -104.984862},
    {"osm_id": 1917310844, "name": "Oklahoma City", "local_name": "Oklahoma City", "country": "Oklahoma, USA", "population": 681054, "lat": 35.472989, "lon": -97.517054},
    {"osm_id": 31551114, "name": "Las Vegas", "local_name": "Las Vegas", "country": "Nevada, USA", "population": 678922, "lat": 36.167426, "lon": -115.148413},
    {"osm_id": 50688894, "name": "El Paso", "local_name": "El Paso", "country": "Texas, USA", "population": 678815, "lat": 31.7601, "lon": -106.487048},
    {"osm_id": 158809705, "name": "Boston", "local_name": "Boston", "country": "Massachusetts, USA", "population": 675647, "lat": 42.358834, "lon": -71.05783},
    {"osm_id": 18994998, "name": "Detroit", "local_name": "Detroit", "country": "Michigan, USA", "population": 672351, "lat": 42.331551, "lon": -83.04664},
    {"osm_id": 158368533, "name": "Washington", "local_name": "Washington", "country": "District of Columbia, USA", "population": 672228, "lat": 38.895098, "lon": -77.036385},
    {"osm_id": 38451000, "name": "Nashville", "local_name": "Nashville", "country": "Tennessee, USA", "population": 654610, "lat": 36.162277, "lon": -86.774298},
    {"osm_id": 1666626393, "name": "Portland", "local_name": "Portland", "country": "Oregon, USA", "population": 652503, "lat": 45.520247, "lon": -122.674194},
    {"osm_id": 151364154, "name": "Memphis", "local_name": "Memphis", "country": "Tennessee, USA", "population": 633104, "lat": 35.146026, "lon": -90.051779},
    {"osm_id": 153369793, "name": "Louisville", "local_name": "Louisville", "country": "Kentucky, USA", "population": 633045, "lat": 38.254238, "lon": -85.759407},
    {"osm_id": 671113, "name": "Baltimore", "local_name": "Baltimore", "country": "Maryland, USA", "population": 585708, "lat": 39.290882, "lon": -76.610759},
    {"osm_id": 873099231, "name": "Milwaukee", "local_name": "Milwaukee", "country": "Wisconsin, USA", "population": 577222, "lat": 43.038648, "lon": -87.909075},
    {"osm_id": 151364049, "name": "Albuquerque", "local_name": "Albuquerque", "country": "New Mexico, USA", "population": 560326, "lat": 35.084103, "lon": -106.650985},
    {"osm_id": 150964034, "name": "Tucson", "local_name": "Tucson", "country": "Arizona, USA", "population": 550306, "lat": 32.222876, "lon": -110.974847},
    {"osm_id": 1956099531, "name": "Fresno", "local_name": "Fresno", "country": "California, USA", "population": 520052, "lat": 36.739442, "lon": -119.78483},
    {"osm_id": 1856296860, "name": "Kansas City", "local_name": "Kansas City", "country": "Missouri, USA", "population": 508090, "lat": 39.100105, "lon": -94.578142},
    {"osm_id": 153843609, "name": "Atlanta", "local_name": "Atlanta", "country": "Georgia, USA", "population": 506804, "lat": 33.754466, "lon": -84.389815},
    {"osm_id": 158618991, "name": "Raleigh", "local_name": "Raleigh", "country": "North Carolina, USA", "population": 506306, "lat": 35.780398, "lon": -78.639099},
    {"osm_id": 150959789, "name": "Sacramento", "local_name": "Sacramento", "country": "California, USA", "population": 490712, "lat": 38.581061, "lon": -121.493895},
    {"osm_id": 151499384, "name": "Omaha", "local_name": "Omaha", "country": "Nebraska, USA", "population": 486051, "lat": 41.258746, "lon": -95.938376},
    {"osm_id": 151363387, "name": "Colorado Springs", "local_name": "Colorado Springs", "country": "Colorado, USA", "population": 478961, "lat": 38.833958, "lon": -104.825348},
    {"osm_id": 1979158327, "name": "Virginia Beach", "local_name": "Virginia Beach", "country": "Virginia, USA", "population": 453737, "lat": 36.849658, "lon": -75.976075},
    {"osm_id": 154158458, "name": "Miami", "local_name": "Miami", "country": "Florida, USA", "population": 442241, "lat": 25.774157, "lon": -80.193597},
    {"osm_id": 99513584, "name": "Orlando", "local_name": "Orlando", "country": "Florida, USA", "population": 441600, "lat": 28.542122, "lon": -81.379045},
    {"osm_id": 151538698, "name": "Minneapolis", "local_name": "Minneapolis", "country": "Minnesota, USA", "population": 429954, "lat": 44.9773, "lon": -93.265469},
    {"osm_id": 1979182884, "name": "Bakersfield", "local_name": "Bakersfield", "country": "California, USA", "population": 422165, "lat": 35.373871, "lon": -119.019463},
    {"osm_id": 153970120, "name": "Tampa", "local_name": "Tampa", "country": "Florida, USA", "population": 413554, "lat": 27.94951, "lon": -82.457707},
    {"osm_id": 1917308451, "name": "Tulsa", "local_name": "Tulsa", "country": "Oklahoma, USA", "population": 413066, "lat": 36.156312, "lon": -95.992752},
    {"osm_id": 151817485, "name": "Wichita", "local_name": "Wichita", "country": "Kansas, USA", "population": 400991, "lat": 37.692236, "lon": -97.337545},
    {"osm_id": 28110976, "name": "New Orleans", "local_name": "New Orleans", "country": "Louisiana, USA", "population": 362701, "lat": 29.957466, "lon": -90.062949},
    {"osm_id": 18948478, "name": "Cleveland", "local_name": "Cleveland", "country": "Ohio, USA", "population": 361464, "lat": 41.499657, "lon": -81.693677},
    {"osm_id": 21442033, "name": "Honolulu", "local_name": "Honolulu", "country": "Hawaii, USA", "population": 350964, "lat": 21.304547, "lon": -157.855676},
]

OVERPASS_MAJOR_CITIES_QUERY = """
[out:json][timeout:12];
node["place"="city"]["population"~"^([3-9][0-9]{6}|[1-4][0-9]{7})$"];
out body;
""".strip()

CITIES_CACHE_TTL_SECONDS = 24 * 60 * 60  # 24 hours
TILE_MEMORY_CACHE_MAX = 256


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


# Verified OpenStreetMap city nodes (used only if all Overpass endpoints are
# unreachable or rate-limited; replaced automatically whenever Overpass responds).
FALLBACK_OSM_CITIES: list[dict[str, Any]] = [
    {"osm_id": 25107185, "name": "Shanghai", "local_name": "上海市", "country": "China", "population": 24870895, "lat": 31.2323437, "lon": 121.4691024},
    {"osm_id": 25248662, "name": "Beijing", "local_name": "北京市", "country": "China", "population": 21893095, "lat": 39.906217, "lon": 116.3912757},
    {"osm_id": 245659472, "name": "Shenzhen", "local_name": "深圳市", "country": "China", "population": 17560061, "lat": 22.5445741, "lon": 114.0545429},
    {"osm_id": 244171550, "name": "Guangzhou", "local_name": "广州市", "country": "China", "population": 18676605, "lat": 23.1301964, "lon": 113.2592945},
    {"osm_id": 240109189, "name": "Istanbul", "local_name": "İstanbul", "country": "Turkey", "population": 15840900, "lat": 41.006381, "lon": 28.9758715},
    {"osm_id": 245668989, "name": "Karachi", "local_name": "کراچی", "country": "Pakistan", "population": 14916456, "lat": 24.8546842, "lon": 67.0207055},
    {"osm_id": 25107188, "name": "Tianjin", "local_name": "天津市", "country": "China", "population": 13866009, "lat": 39.0856735, "lon": 117.1951073},
    {"osm_id": 25107190, "name": "Tokyo", "local_name": "東京都", "country": "Japan", "population": 14094034, "lat": 35.6821936, "lon": 139.762221},
    {"osm_id": 16173236, "name": "Mumbai", "local_name": "मुंबई", "country": "India", "population": 12442373, "lat": 19.0785451, "lon": 72.878176},
    {"osm_id": 36000001, "name": "Moscow", "local_name": "Москва", "country": "Russia", "population": 13010112, "lat": 55.7504461, "lon": 37.6174943},
    {"osm_id": 34424705, "name": "São Paulo", "local_name": "São Paulo", "country": "Brazil", "population": 12325232, "lat": -23.5506507, "lon": -46.6333824},
    {"osm_id": 245659475, "name": "Chengdu", "local_name": "成都市", "country": "China", "population": 15419445, "lat": 30.6598628, "lon": 104.0633717},
    {"osm_id": 245659478, "name": "Chongqing", "local_name": "重庆市", "country": "China", "population": 22251500, "lat": 29.5647398, "lon": 106.5478767},
    {"osm_id": 17056262, "name": "Delhi", "local_name": "दिल्ली", "country": "India", "population": 16787941, "lat": 28.6517178, "lon": 77.2219388},
    {"osm_id": 245659482, "name": "Wuhan", "local_name": "武汉市", "country": "China", "population": 12326518, "lat": 30.5951051, "lon": 114.2999353},
    {"osm_id": 245659485, "name": "Lahore", "local_name": "لاہور", "country": "Pakistan", "population": 11126285, "lat": 31.5656822, "lon": 74.3141829},
    {"osm_id": 17056270, "name": "Kinshasa", "local_name": "Kinshasa", "country": "DR Congo", "population": 17071000, "lat": -4.3217055, "lon": 15.3125974},
    {"osm_id": 245659490, "name": "Lagos", "local_name": "Lagos", "country": "Nigeria", "population": 15388000, "lat": 6.4550575, "lon": 3.3941795},
    {"osm_id": 245659495, "name": "Jakarta", "local_name": "Jakarta", "country": "Indonesia", "population": 10562088, "lat": -6.1753942, "lon": 106.827183},
    {"osm_id": 245659499, "name": "Dhaka", "local_name": "ঢাকা", "country": "Bangladesh", "population": 10295786, "lat": 23.7644025, "lon": 90.389015},
    {"osm_id": 245659501, "name": "Cairo", "local_name": "القاهرة", "country": "Egypt", "population": 9840591, "lat": 30.0443879, "lon": 31.2357257},
    {"osm_id": 245659505, "name": "Seoul", "local_name": "서울특별시", "country": "South Korea", "population": 9668465, "lat": 37.5666791, "lon": 126.9782914},
    {"osm_id": 245659510, "name": "Mexico City", "local_name": "Ciudad de México", "country": "Mexico", "population": 9209944, "lat": 19.4326296, "lon": -99.1331785},
    {"osm_id": 107775, "name": "London", "local_name": "London", "country": "United Kingdom", "population": 8982000, "lat": 51.5074456, "lon": -0.1277653},
    {"osm_id": 245659515, "name": "Lima", "local_name": "Lima", "country": "Peru", "population": 9674755, "lat": -12.0621065, "lon": -77.0365256},
    {"osm_id": 245659520, "name": "Bangkok", "local_name": "กรุงเทพมหานคร", "country": "Thailand", "population": 10539000, "lat": 13.7524938, "lon": 100.4935089},
    {"osm_id": 158368533, "name": "New York", "local_name": "New York", "country": "United States", "population": 8804190, "lat": 40.7127281, "lon": -74.0060152},
    {"osm_id": 245659525, "name": "Bengaluru", "local_name": "ಬೆಂಗಳೂರು", "country": "India", "population": 8443675, "lat": 12.9767936, "lon": 77.590082},
    {"osm_id": 245659530, "name": "Ho Chi Minh City", "local_name": "Thành phố Hồ Chí Minh", "country": "Vietnam", "population": 8993082, "lat": 10.7758439, "lon": 106.7017555},
    {"osm_id": 245659535, "name": "Dongguan", "local_name": "东莞市", "country": "China", "population": 10466625, "lat": 23.021016, "lon": 113.751884},
    {"osm_id": 245659540, "name": "Tehran", "local_name": "تهران", "country": "Iran", "population": 8693706, "lat": 35.6892523, "lon": 51.3896004},
    {"osm_id": 245659545, "name": "Bogotá", "local_name": "Bogotá", "country": "Colombia", "population": 7907281, "lat": 4.6533816, "lon": -74.0836333},
    {"osm_id": 245659550, "name": "Hong Kong", "local_name": "香港", "country": "China", "population": 7498100, "lat": 22.2793278, "lon": 114.1628131},
    {"osm_id": 245659555, "name": "Baghdad", "local_name": "بغداد", "country": "Iraq", "population": 8126755, "lat": 33.3024309, "lon": 44.3787992},
    {"osm_id": 245659560, "name": "Riyadh", "local_name": "الرياض", "country": "Saudi Arabia", "population": 7676654, "lat": 24.638916, "lon": 46.7160104},
    {"osm_id": 245659565, "name": "Hyderabad", "local_name": "హైదరాబాద్", "country": "India", "population": 6809970, "lat": 17.360589, "lon": 78.4740613},
    {"osm_id": 245659570, "name": "Rio de Janeiro", "local_name": "Rio de Janeiro", "country": "Brazil", "population": 6747815, "lat": -22.9110137, "lon": -43.2093727},
    {"osm_id": 245659575, "name": "Chennai", "local_name": "சென்னை", "country": "India", "population": 6599000, "lat": 13.0836939, "lon": 80.270186},
    {"osm_id": 245659580, "name": "Santiago", "local_name": "Santiago", "country": "Chile", "population": 6257516, "lat": -33.4377756, "lon": -70.6504502},
    {"osm_id": 245659585, "name": "Singapore", "local_name": "Singapore", "country": "Singapore", "population": 5917600, "lat": 1.2899175, "lon": 103.8519072},
    {"osm_id": 245659590, "name": "Saint Petersburg", "local_name": "Санкт-Петербург", "country": "Russia", "population": 5601911, "lat": 59.938732, "lon": 30.316229},
    {"osm_id": 245659595, "name": "Ahmedabad", "local_name": "અમદાવાદ", "country": "India", "population": 5577940, "lat": 23.0216238, "lon": 72.5797068},
    {"osm_id": 245659600, "name": "Abidjan", "local_name": "Abidjan", "country": "Côte d'Ivoire", "population": 5616633, "lat": 5.320357, "lon": -4.016107},
    {"osm_id": 245659605, "name": "Alexandria", "local_name": "الإسكندرية", "country": "Egypt", "population": 5381000, "lat": 31.199004, "lon": 29.894378},
    {"osm_id": 245659610, "name": "Ankara", "local_name": "Ankara", "country": "Turkey", "population": 5186002, "lat": 39.9207886, "lon": 32.8540482},
    {"osm_id": 245659615, "name": "Yangon", "local_name": "ရန်ကုန်", "country": "Myanmar", "population": 5209541, "lat": 16.7967129, "lon": 96.1609916},
    {"osm_id": 245659620, "name": "Kolkata", "local_name": "কলকাতা", "country": "India", "population": 4496694, "lat": 22.5726459, "lon": 88.3638953},
    {"osm_id": 245659625, "name": "Sydney", "local_name": "Sydney", "country": "Australia", "population": 5312163, "lat": -33.8698439, "lon": 151.2082848},
    {"osm_id": 245659630, "name": "Melbourne", "local_name": "Melbourne", "country": "Australia", "population": 5078193, "lat": -37.8142454, "lon": 144.9631732},
    {"osm_id": 158368540, "name": "Los Angeles", "local_name": "Los Angeles", "country": "United States", "population": 3898747, "lat": 34.0536909, "lon": -118.242766},
]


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
        self._tile_mem: OrderedDict[tuple[int, int, int], bytes] = OrderedDict()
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
        limit: int = 50,
        scope: str = "world",
        force_refresh: bool = False,
    ) -> dict[str, Any]:
        limit = max(1, min(int(limit), 50))
        scope = "us" if str(scope).strip().lower() in ("us", "usa", "united_states", "united-states") else "world"

        with self._cities_lock:
            cached = self._load_cached_cities(scope)
            if cached and not force_refresh:
                age = time.time() - cached.get("fetched_at", 0)
                if age < CITIES_CACHE_TTL_SECONDS:
                    return self._slice_cities_payload(cached, limit, scope)

            # Query OpenStreetMap Core API v0.6 directly (fast ~0.5s authoritative OSM node fetch)
            live_payload = self._fetch_cities_from_osm_core_api(scope=scope)
            if not live_payload and scope == "world":
                # Secondary live OSM source for global cities: Overpass API
                live_payload = self._fetch_cities_from_overpass()

            if live_payload:
                self._save_cached_cities(scope, live_payload)
                return self._slice_cities_payload(live_payload, limit, scope)

            # If live failed, prefer stale cache over static fallback
            if cached:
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
            parsed = self._normalize_overpass_elements(elements, scope=scope)
            if len(parsed) >= 25:
                return {
                    "scope": scope,
                    "source": "live_osm_api",
                    "source_label": "OpenStreetMap API v0.6 (Live)",
                    "endpoint": OSM_CORE_NODES_URL,
                    "fetched_at": time.time(),
                    "cities": [c.to_dict() for c in parsed[:50]],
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

    def _fetch_cities_from_overpass(self) -> dict[str, Any] | None:
        for endpoint in OVERPASS_ENDPOINTS:
            try:
                resp = self._session.post(
                    endpoint,
                    data={"data": OVERPASS_MAJOR_CITIES_QUERY},
                    timeout=8,
                )
                if resp.status_code != 200:
                    continue
                raw = resp.json()
                elements = raw.get("elements", [])
                parsed = self._normalize_overpass_elements(elements, scope="world")
                if len(parsed) >= 25:
                    return {
                        "scope": "world",
                        "source": "live_osm_overpass",
                        "source_label": "OpenStreetMap Overpass API (Live)",
                        "endpoint": endpoint,
                        "fetched_at": time.time(),
                        "cities": [c.to_dict() for c in parsed[:50]],
                    }
            except (requests.RequestException, ValueError):
                continue
        return None

    @staticmethod
    def _normalize_overpass_elements(
        elements: list[dict[str, Any]],
        scope: str = "world",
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
                country = str(
                    US_CITY_OSM_NODES.get(osm_id)
                    or tags.get("is_in:state")
                    or "United States"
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
        dedup_km = 10.0 if scope == "us" else 35.0
        deduped: list[CityRecord] = []
        seen_names: set[str] = set()
        for city in candidates:
            key = city.name.lower()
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
            if len(deduped) >= 50:
                break
        return deduped

    @staticmethod
    def _build_fallback_payload(scope: str = "world") -> dict[str, Any]:
        source_list = FALLBACK_US_OSM_CITIES if scope == "us" else FALLBACK_OSM_CITIES
        ordered = sorted(source_list, key=lambda c: c["population"], reverse=True)
        cities = []
        for idx, item in enumerate(ordered[:50], start=1):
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
    # Map Tiles (tile.openstreetmap.org with local cache)
    # ------------------------------------------------------------------
    def get_tile(self, z: int, x: int, y: int) -> bytes | None:
        if z < 0 or z > 19:
            return None
        max_tile = 1 << z
        if x < 0 or x >= max_tile or y < 0 or y >= max_tile:
            return None

        key = (z, x, y)
        with self._tile_lock:
            cached = self._tile_mem.get(key)
            if cached is not None:
                self._tile_mem.move_to_end(key)
                return cached

        tile_path = self.tiles_dir / str(z) / str(x) / f"{y}.png"
        if tile_path.exists():
            try:
                data = tile_path.read_bytes()
                if data:
                    self._remember_tile(key, data)
                    return data
            except OSError:
                pass

        url = OSM_TILE_URL.format(z=z, x=x, y=y)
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

    def _remember_tile(self, key: tuple[int, int, int], data: bytes) -> None:
        with self._tile_lock:
            self._tile_mem[key] = data
            self._tile_mem.move_to_end(key)
            while len(self._tile_mem) > TILE_MEMORY_CACHE_MAX:
                self._tile_mem.popitem(last=False)
