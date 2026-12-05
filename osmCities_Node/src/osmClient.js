/**
 * Direct OpenStreetMap API client for osmCities (Node.js).
 *
 * Talks directly to:
 *   - OpenStreetMap Core API v0.6 (/api/0.6/nodes.json)
 *   - Overpass API (secondary live global cities fallback)
 *   - Nominatim API (forward location search & reverse geocoding)
 *   - OpenStreetMap Standard Tile Server (with local disk + memory LRU cache)
 */

import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { isSeaRuntime } from "./sea.js";

const MODULE_DIR =
  typeof __dirname === "string"
    ? __dirname
    : path.dirname(fileURLToPath(import.meta.url));

function getDefaultCacheDir() {
  if (process.env.OSMCITIES_CACHE_DIR) {
    return path.resolve(process.env.OSMCITIES_CACHE_DIR);
  }
  if (isSeaRuntime()) {
    if (process.platform === "darwin") {
      return path.join(os.homedir(), "Library", "Caches", "osmCities");
    }
    const xdg = process.env.XDG_CACHE_HOME;
    return xdg
      ? path.join(xdg, "osmCities")
      : path.join(os.homedir(), ".cache", "osmCities");
  }
  return path.resolve(MODULE_DIR, "..", ".cache");
}

export const APP_NAME = "osmCities";
export const APP_VERSION = "0.1.0";
export const USER_AGENT =
  "osmCities/0.1.0 (https://www.openstreetmap.org/copyright; local Node.js map explorer)";

export const OSM_CORE_NODES_URL = "https://api.openstreetmap.org/api/0.6/nodes.json";
export const OVERPASS_ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
];
export const NOMINATIM_SEARCH_URL = "https://nominatim.openstreetmap.org/search";
export const NOMINATIM_REVERSE_URL = "https://nominatim.openstreetmap.org/reverse";
export const OSM_TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";

export const CITIES_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const TILE_MEMORY_CACHE_MAX = 256;

export const OVERPASS_MAJOR_CITIES_QUERY = `[out:json][timeout:12];
node["place"="city"]["population"~"^([3-9][0-9]{6}|[1-4][0-9]{7})$"];
out body;`;

// Verified OpenStreetMap place=city node IDs for the world's most populated cities.
export const MAJOR_CITY_OSM_NODES = {
  778910398: "China",          // Shanghai
  25248662: "China",           // Beijing
  3442474911: "Bangladesh",    // Dhaka
  244077729: "China",          // Chengdu
  3510661780: "China",         // Shenzhen
  27043346: "DR Congo",        // Kinshasa
  14069907105: "India",        // Delhi
  1882099475: "Turkey",        // Istanbul
  3181550515: "Pakistan",      // Karachi
  244080443: "China",          // Guangzhou
  369486734: "Vietnam",        // Ho Chi Minh City
  244082077: "China",          // Tianjin
  265018692: "Japan",          // Tokyo
  1686293227: "Russia",        // Moscow
  244082219: "China",          // Wuhan
  16173235: "India",           // Mumbai
  30674098: "Brazil",          // São Paulo
  1886594378: "Pakistan",      // Lahore
  3401391999: "India",         // Bengaluru
  29939632: "Indonesia",       // Jakarta
  27565124: "Nigeria",         // Lagos
  734098547: "China",          // Chongqing
  4289361265: "Peru",          // Lima
  25960293: "Iran",            // Tehran
  1912365631: "South Korea",   // Seoul
  62270270: "Mexico",          // Mexico City
  271613766: "Egypt",          // Cairo
  107775: "United Kingdom",    // London
  61785451: "United States",   // New York
  74132064: "Vietnam",         // Hanoi
  5113294541: "China",         // Dongguan
  671806634: "Colombia",       // Bogotá
  1046100133: "Côte d'Ivoire", // Abidjan
  24330691: "China",           // Hong Kong
  21034458: "Iraq",            // Baghdad
  10029899747: "India",        // Surat
  245640543: "India",          // Hyderabad
  245711197: "India",          // Ahmedabad
  27565076: "Ethiopia",        // Addis Ababa
  34582422: "Brazil",          // Rio de Janeiro
  50016356: "Chile",           // Santiago
  25869410: "Turkey",          // Ankara
  27490597: "Russia",          // Saint Petersburg
  531668011: "Singapore",      // Singapore
  1628207792: "Thailand",      // Bangkok
  27565027: "Tanzania",        // Dar es Salaam
  315358390: "Saudi Arabia",   // Riyadh
  27564941: "Angola",          // Luanda
  26576175: "Myanmar",         // Yangon
  13766899: "Australia",       // Sydney
  3233393892: "India",         // Chennai
  21579127: "Australia",       // Melbourne
  245707150: "India",          // Kolkata
  1738808199: "United States", // Los Angeles
  81590481: "Argentina",       // Buenos Aires
};

// Verified OpenStreetMap place=city node IDs for the top 50 United States cities.
export const US_CITY_OSM_NODES = {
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
};

export const FALLBACK_OSM_CITIES = [
  { osm_id: 778910398, name: "Shanghai", local_name: "上海市", country: "China", population: 24870895, lat: 31.232344, lon: 121.469102 },
  { osm_id: 25248662, name: "Beijing", local_name: "北京市", country: "China", population: 21893095, lat: 39.906217, lon: 116.391276 },
  { osm_id: 3442474911, name: "Dhaka", local_name: "ঢাকা", country: "Bangladesh", population: 21741000, lat: 23.764386, lon: 90.389014 },
  { osm_id: 244077729, name: "Chengdu", local_name: "成都市", country: "China", population: 20937757, lat: 30.659863, lon: 104.063372 },
  { osm_id: 3510661780, name: "Shenzhen", local_name: "深圳市", country: "China", population: 17560061, lat: 22.544574, lon: 114.054543 },
  { osm_id: 27043346, name: "Kinshasa", local_name: "Kinshasa", country: "DR Congo", population: 17032322, lat: -4.321706, lon: 15.312597 },
  { osm_id: 14069907105, name: "Delhi", local_name: "दिल्ली", country: "India", population: 16787941, lat: 28.651718, lon: 77.221939 },
  { osm_id: 1882099475, name: "Istanbul", local_name: "İstanbul", country: "Turkey", population: 15701602, lat: 41.006381, lon: 28.975872 },
  { osm_id: 3181550515, name: "Karachi", local_name: "کراچی", country: "Pakistan", population: 14910352, lat: 24.854684, lon: 67.020706 },
  { osm_id: 244080443, name: "Guangzhou", local_name: "广州市", country: "China", population: 14043500, lat: 23.130196, lon: 113.259295 },
  { osm_id: 369486734, name: "Ho Chi Minh City", local_name: "Thành phố Hồ Chí Minh", country: "Vietnam", population: 14002598, lat: 10.775844, lon: 106.701756 },
  { osm_id: 244082077, name: "Tianjin", local_name: "天津市", country: "China", population: 13866009, lat: 39.084406, lon: 117.195748 },
  { osm_id: 265018692, name: "Tokyo", local_name: "東京都", country: "Japan", population: 13613660, lat: 35.682194, lon: 139.762221 },
  { osm_id: 1686293227, name: "Moscow", local_name: "Москва", country: "Russia", population: 13274285, lat: 55.750446, lon: 37.617494 },
  { osm_id: 244082219, name: "Wuhan", local_name: "武汉市", country: "China", population: 12450000, lat: 30.595105, lon: 114.299935 },
  { osm_id: 16173235, name: "Mumbai", local_name: "मुंबई", country: "India", population: 12442373, lat: 19.054999, lon: 72.869204 },
  { osm_id: 30674098, name: "São Paulo", local_name: "São Paulo", country: "Brazil", population: 11451999, lat: -23.550651, lon: -46.633382 },
  { osm_id: 1886594378, name: "Lahore", local_name: "لاہور", country: "Pakistan", population: 11126285, lat: 31.565682, lon: 74.314183 },
  { osm_id: 3401391999, name: "Bengaluru", local_name: "ಬೆಂಗಳೂರು", country: "India", population: 10839725, lat: 12.976794, lon: 77.590082 },
  { osm_id: 29939632, name: "Jakarta", local_name: "Jakarta", country: "Indonesia", population: 10467629, lat: -6.175394, lon: 106.827183 },
  { osm_id: 27565124, name: "Lagos", local_name: "Lagos", country: "Nigeria", population: 10404112, lat: 6.455058, lon: 3.39418 },
  { osm_id: 734098547, name: "Chongqing", local_name: "重庆市", country: "China", population: 10343462, lat: 29.565673, lon: 106.547919 },
  { osm_id: 4289361265, name: "Lima", local_name: "Lima", country: "Peru", population: 9989369, lat: -12.062107, lon: -77.036526 },
  { osm_id: 25960293, name: "Tehran", local_name: "تهران", country: "Iran", population: 9930000, lat: 35.689252, lon: 51.3896 },
  { osm_id: 1912365631, name: "Seoul", local_name: "서울특별시", country: "South Korea", population: 9635445, lat: 37.566679, lon: 126.978291 },
  { osm_id: 62270270, name: "Mexico City", local_name: "Ciudad de México", country: "Mexico", population: 9209944, lat: 19.43263, lon: -99.133179 },
  { osm_id: 271613766, name: "Cairo", local_name: "القاهرة", country: "Egypt", population: 9120350, lat: 30.044388, lon: 31.235726 },
  { osm_id: 107775, name: "London", local_name: "London", country: "United Kingdom", population: 8908083, lat: 51.507446, lon: -0.127765 },
  { osm_id: 61785451, name: "New York", local_name: "New York", country: "United States", population: 8804190, lat: 40.712728, lon: -74.006015 },
  { osm_id: 74132064, name: "Hanoi", local_name: "Hà Nội", country: "Vietnam", population: 8685607, lat: 21.028333, lon: 105.854041 },
  { osm_id: 5113294541, name: "Dongguan", local_name: "东莞市", country: "China", population: 8254100, lat: 23.021016, lon: 113.751884 },
  { osm_id: 671806634, name: "Bogotá", local_name: "Bogotá", country: "Colombia", population: 8181047, lat: 4.653382, lon: -74.083633 },
  { osm_id: 1046100133, name: "Abidjan", local_name: "Abidjan", country: "Côte d'Ivoire", population: 7567409, lat: 5.320357, lon: -4.016107 },
  { osm_id: 24330691, name: "Hong Kong", local_name: "香港", country: "China", population: 7534200, lat: 22.279328, lon: 114.162813 },
  { osm_id: 21034458, name: "Baghdad", local_name: "بغداد", country: "Iraq", population: 7216040, lat: 33.302431, lon: 44.378799 },
  { osm_id: 10029899747, name: "Surat", local_name: "સુરત", country: "India", population: 6936534, lat: 21.209489, lon: 72.831706 },
  { osm_id: 245640543, name: "Hyderabad", local_name: "హైదరాబాద్", country: "India", population: 6809970, lat: 17.360589, lon: 78.474061 },
  { osm_id: 245711197, name: "Ahmedabad", local_name: "અમદાવાદ", country: "India", population: 6352254, lat: 23.021624, lon: 72.579707 },
  { osm_id: 27565076, name: "Addis Ababa", local_name: "አዲስ አበባ", country: "Ethiopia", population: 6287000, lat: 9.010793, lon: 38.761252 },
  { osm_id: 34582422, name: "Rio de Janeiro", local_name: "Rio de Janeiro", country: "Brazil", population: 6211223, lat: -22.911014, lon: -43.209373 },
  { osm_id: 50016356, name: "Santiago", local_name: "Santiago", country: "Chile", population: 6139087, lat: -33.437776, lon: -70.65045 },
  { osm_id: 25869410, name: "Ankara", local_name: "Ankara", country: "Turkey", population: 5864049, lat: 39.920776, lon: 32.85405 },
  { osm_id: 27490597, name: "Saint Petersburg", local_name: "Санкт-Петербург", country: "Russia", population: 5652922, lat: 59.938732, lon: 30.316229 },
  { osm_id: 531668011, name: "Singapore", local_name: "Singapore", country: "Singapore", population: 5535002, lat: 1.289918, lon: 103.851907 },
  { osm_id: 1628207792, name: "Bangkok", local_name: "กรุงเทพมหานคร", country: "Thailand", population: 5527948, lat: 13.752494, lon: 100.493509 },
  { osm_id: 27565027, name: "Dar es Salaam", local_name: "Dar es Salaam", country: "Tanzania", population: 5383728, lat: -6.816084, lon: 39.280358 },
  { osm_id: 315358390, name: "Riyadh", local_name: "الرياض", country: "Saudi Arabia", population: 5188286, lat: 24.638916, lon: 46.71601 },
  { osm_id: 27564941, name: "Luanda", local_name: "Luanda", country: "Angola", population: 5172900, lat: -8.82727, lon: 13.243951 },
  { osm_id: 26576175, name: "Yangon", local_name: "ရန်ကုန်", country: "Myanmar", population: 5160512, lat: 16.796713, lon: 96.160992 },
  { osm_id: 13766899, name: "Sydney", local_name: "Sydney", country: "Australia", population: 4698656, lat: -33.869844, lon: 151.208285 },
];

export const FALLBACK_US_OSM_CITIES = [
  { osm_id: 61785451, name: "New York", local_name: "New York", country: "New York, USA", population: 8804190, lat: 40.712728, lon: -74.006015 },
  { osm_id: 1738808199, name: "Los Angeles", local_name: "Los Angeles", country: "California, USA", population: 3863148, lat: 34.053692, lon: -118.242768 },
  { osm_id: 153388690, name: "Chicago", local_name: "Chicago", country: "Illinois, USA", population: 2746388, lat: 41.875562, lon: -87.624421 },
  { osm_id: 27526178, name: "Houston", local_name: "Houston", country: "Texas, USA", population: 2304580, lat: 29.758938, lon: -95.367697 },
  { osm_id: 150964064, name: "Phoenix", local_name: "Phoenix", country: "Arizona, USA", population: 1675144, lat: 33.448437, lon: -112.074141 },
  { osm_id: 5518033962, name: "Philadelphia", local_name: "Philadelphia", country: "Pennsylvania, USA", population: 1603797, lat: 39.952724, lon: -75.163526 },
  { osm_id: 27090054, name: "San Antonio", local_name: "San Antonio", country: "Texas, USA", population: 1434625, lat: 29.4246, lon: -98.495141 },
  { osm_id: 1824135555, name: "San Diego", local_name: "San Diego", country: "California, USA", population: 1386932, lat: 32.715706, lon: -117.163828 },
  { osm_id: 26506087, name: "Dallas", local_name: "Dallas", country: "Texas, USA", population: 1288457, lat: 32.776272, lon: -96.796856 },
  { osm_id: 1690212988, name: "San Jose", local_name: "San Jose", country: "California, USA", population: 1013240, lat: 37.336166, lon: -121.890591 },
  { osm_id: 27286467, name: "Fort Worth", local_name: "Fort Worth", country: "Texas, USA", population: 996756, lat: 32.753177, lon: -97.332746 },
  { osm_id: 1801308037, name: "Austin", local_name: "Austin", country: "Texas, USA", population: 974447, lat: 30.264926, lon: -97.747409 },
  { osm_id: 154321322, name: "Jacksonville", local_name: "Jacksonville", country: "Florida, USA", population: 949611, lat: 30.326225, lon: -81.657918 },
  { osm_id: 153982815, name: "Columbus", local_name: "Columbus", country: "Ohio, USA", population: 905748, lat: 39.96226, lon: -83.000707 },
  { osm_id: 153353016, name: "Indianapolis", local_name: "Indianapolis", country: "Indiana, USA", population: 882039, lat: 39.768333, lon: -86.15835 },
  { osm_id: 26819236, name: "San Francisco", local_name: "San Francisco", country: "California, USA", population: 873965, lat: 37.787936, lon: -122.40752 },
  { osm_id: 29546940, name: "Seattle", local_name: "Seattle", country: "Washington, USA", population: 737015, lat: 47.603832, lon: -122.330062 },
  { osm_id: 151465650, name: "Denver", local_name: "Denver", country: "Colorado, USA", population: 715522, lat: 39.739236, lon: -104.984862 },
  { osm_id: 1917310844, name: "Oklahoma City", local_name: "Oklahoma City", country: "Oklahoma, USA", population: 681054, lat: 35.472989, lon: -97.517054 },
  { osm_id: 31551114, name: "Las Vegas", local_name: "Las Vegas", country: "Nevada, USA", population: 678922, lat: 36.167426, lon: -115.148413 },
  { osm_id: 50688894, name: "El Paso", local_name: "El Paso", country: "Texas, USA", population: 678815, lat: 31.7601, lon: -106.487048 },
  { osm_id: 158809705, name: "Boston", local_name: "Boston", country: "Massachusetts, USA", population: 675647, lat: 42.358834, lon: -71.05783 },
  { osm_id: 18994998, name: "Detroit", local_name: "Detroit", country: "Michigan, USA", population: 672351, lat: 42.331551, lon: -83.04664 },
  { osm_id: 158368533, name: "Washington", local_name: "Washington", country: "District of Columbia, USA", population: 672228, lat: 38.895098, lon: -77.036385 },
  { osm_id: 38451000, name: "Nashville", local_name: "Nashville", country: "Tennessee, USA", population: 654610, lat: 36.162277, lon: -86.774298 },
  { osm_id: 1666626393, name: "Portland", local_name: "Portland", country: "Oregon, USA", population: 652503, lat: 45.520247, lon: -122.674194 },
  { osm_id: 151364154, name: "Memphis", local_name: "Memphis", country: "Tennessee, USA", population: 633104, lat: 35.146026, lon: -90.051779 },
  { osm_id: 153369793, name: "Louisville", local_name: "Louisville", country: "Kentucky, USA", population: 633045, lat: 38.254238, lon: -85.759407 },
  { osm_id: 671113, name: "Baltimore", local_name: "Baltimore", country: "Maryland, USA", population: 585708, lat: 39.290882, lon: -76.610759 },
  { osm_id: 873099231, name: "Milwaukee", local_name: "Milwaukee", country: "Wisconsin, USA", population: 577222, lat: 43.038648, lon: -87.909075 },
  { osm_id: 151364049, name: "Albuquerque", local_name: "Albuquerque", country: "New Mexico, USA", population: 560326, lat: 35.084103, lon: -106.650985 },
  { osm_id: 150964034, name: "Tucson", local_name: "Tucson", country: "Arizona, USA", population: 550306, lat: 32.222876, lon: -110.974847 },
  { osm_id: 1956099531, name: "Fresno", local_name: "Fresno", country: "California, USA", population: 520052, lat: 36.739442, lon: -119.78483 },
  { osm_id: 1856296860, name: "Kansas City", local_name: "Kansas City", country: "Missouri, USA", population: 508090, lat: 39.100105, lon: -94.578142 },
  { osm_id: 153843609, name: "Atlanta", local_name: "Atlanta", country: "Georgia, USA", population: 506804, lat: 33.754466, lon: -84.389815 },
  { osm_id: 158618991, name: "Raleigh", local_name: "Raleigh", country: "North Carolina, USA", population: 506306, lat: 35.780398, lon: -78.639099 },
  { osm_id: 150959789, name: "Sacramento", local_name: "Sacramento", country: "California, USA", population: 490712, lat: 38.581061, lon: -121.493895 },
  { osm_id: 151499384, name: "Omaha", local_name: "Omaha", country: "Nebraska, USA", population: 486051, lat: 41.258746, lon: -95.938376 },
  { osm_id: 151363387, name: "Colorado Springs", local_name: "Colorado Springs", country: "Colorado, USA", population: 478961, lat: 38.833958, lon: -104.825348 },
  { osm_id: 1979158327, name: "Virginia Beach", local_name: "Virginia Beach", country: "Virginia, USA", population: 453737, lat: 36.849658, lon: -75.976075 },
  { osm_id: 154158458, name: "Miami", local_name: "Miami", country: "Florida, USA", population: 442241, lat: 25.774157, lon: -80.193597 },
  { osm_id: 99513584, name: "Orlando", local_name: "Orlando", country: "Florida, USA", population: 441600, lat: 28.542122, lon: -81.379045 },
  { osm_id: 151538698, name: "Minneapolis", local_name: "Minneapolis", country: "Minnesota, USA", population: 429954, lat: 44.9773, lon: -93.265469 },
  { osm_id: 1979182884, name: "Bakersfield", local_name: "Bakersfield", country: "California, USA", population: 422165, lat: 35.373871, lon: -119.019463 },
  { osm_id: 153970120, name: "Tampa", local_name: "Tampa", country: "Florida, USA", population: 413554, lat: 27.94951, lon: -82.457707 },
  { osm_id: 1917308451, name: "Tulsa", local_name: "Tulsa", country: "Oklahoma, USA", population: 413066, lat: 36.156312, lon: -95.992752 },
  { osm_id: 151817485, name: "Wichita", local_name: "Wichita", country: "Kansas, USA", population: 400991, lat: 37.692236, lon: -97.337545 },
  { osm_id: 28110976, name: "New Orleans", local_name: "New Orleans", country: "Louisiana, USA", population: 362701, lat: 29.957466, lon: -90.062949 },
  { osm_id: 18948478, name: "Cleveland", local_name: "Cleveland", country: "Ohio, USA", population: 361464, lat: 41.499657, lon: -81.693677 },
  { osm_id: 21442033, name: "Honolulu", local_name: "Honolulu", country: "Hawaii, USA", population: 350964, lat: 21.304547, lon: -157.855676 },
];

export function parsePopulation(raw) {
  if (raw === null || raw === undefined) return null;
  const text = String(raw).trim().replace(/^[~≈>\s]+/, "");
  if (!text) return null;
  const match = text.match(/^(\d[\d,\s._]*)/);
  if (!match) return null;
  const digits = match[1].replace(/[^\d]/g, "");
  if (!digits) return null;
  const value = Number.parseInt(digits, 10);
  if (!Number.isFinite(value) || value <= 0 || value > 60_000_000) return null;
  return value;
}

export function parseLatLon(query) {
  if (!query) return null;
  const cleaned = String(query)
    .trim()
    .replace(/\b(?:lat(?:itude)?|lon(?:gitude)?|lng)\s*[:=]\s*/gi, "");
  if (!cleaned) return null;

  const part = "([NSEW])?\\s*([+-]?\\d+(?:\\.\\d+)?)\\s*°?\\s*([NSEW])?";
  const fullRe = new RegExp(`^\\s*${part}\\s*[,;/\\s]+\\s*${part}\\s*$`, "i");
  const match = cleaned.match(fullRe);
  if (!match) return null;

  const [, h1Pre, num1, h1Post, h2Pre, num2, h2Post] = match;
  if ((h1Pre && h1Post) || (h2Pre && h2Post)) return null;

  const h1 = (h1Pre || h1Post || "").toUpperCase();
  const h2 = (h2Pre || h2Post || "").toUpperCase();

  let v1 = Number.parseFloat(num1);
  let v2 = Number.parseFloat(num2);
  if (!Number.isFinite(v1) || !Number.isFinite(v2)) return null;

  if (h1 === "S" || h1 === "W") v1 = -Math.abs(v1);
  else if (h1 === "N" || h1 === "E") v1 = Math.abs(v1);

  if (h2 === "S" || h2 === "W") v2 = -Math.abs(v2);
  else if (h2 === "N" || h2 === "E") v2 = Math.abs(v2);

  let lat = v1;
  let lon = v2;
  if ((h1 === "E" || h1 === "W") && (h2 === "N" || h2 === "S")) {
    lat = v2;
    lon = v1;
  }

  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
  return [Number(lat.toFixed(6)), Number(lon.toFixed(6))];
}

function haversineKm(lat1, lon1, lat2, lon2) {
  const r = 6371.0;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const p1 = toRad(lat1);
  const p2 = toRad(lat2);
  const dp = toRad(lat2 - lat1);
  const dl = toRad(lon2 - lon1);
  const a =
    Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * r * Math.asin(Math.sqrt(a));
}

function normalizeScope(raw) {
  const val = String(raw || "world").trim().toLowerCase();
  return ["us", "usa", "united_states", "united-states"].includes(val) ? "us" : "world";
}

export function normalizeOsmElements(elements, scope = "world") {
  const nodeLabels = scope === "us" ? US_CITY_OSM_NODES : MAJOR_CITY_OSM_NODES;
  const candidates = [];

  for (const elem of elements || []) {
    if (elem.type !== "node") continue;
    const { lat, lon } = elem;
    const tags = elem.tags || {};
    if (lat === undefined || lat === null || lon === undefined || lon === null) continue;

    const pop = parsePopulation(tags.population);
    if (!pop) continue;

    const localName = String(tags.name || "").trim();
    const enName = String(tags["name:en"] || tags.int_name || localName).trim();
    if (!enName) continue;

    const osmId = Number(elem.id);
    let country = "";
    if (scope === "us") {
      country = String(US_CITY_OSM_NODES[osmId] || tags["is_in:state"] || "United States").trim();
    } else {
      country = String(
        tags["is_in:country"] ||
          tags["addr:country"] ||
          tags["is_in:country_code"] ||
          nodeLabels[osmId] ||
          ""
      ).trim();
    }

    candidates.push({
      osm_id: osmId,
      name: enName,
      local_name: localName || enName,
      country,
      population: pop,
      lat: Number(Number(lat).toFixed(6)),
      lon: Number(Number(lon).toFixed(6)),
      rank: 0,
    });
  }

  candidates.sort((a, b) => b.population - a.population);

  const dedupKm = scope === "us" ? 10.0 : 35.0;
  const deduped = [];
  const seenNames = new Set();

  for (const city of candidates) {
    const key = city.name.toLowerCase();
    if (seenNames.has(key)) continue;
    const tooClose = deduped.some((ex) => haversineKm(city.lat, city.lon, ex.lat, ex.lon) < dedupKm);
    if (tooClose) continue;
    seenNames.add(key);
    deduped.push({ ...city, rank: deduped.length + 1 });
    if (deduped.length >= 50) break;
  }

  return deduped;
}

function zoomFromBbox(bbox, placeType = "") {
  if (Array.isArray(bbox) && bbox.length === 4) {
    const latSpan = Math.abs(Number(bbox[1]) - Number(bbox[0]));
    const lonSpan = Math.abs(Number(bbox[3]) - Number(bbox[2]));
    const span = Math.max(latSpan, lonSpan);
    if (Number.isFinite(span)) {
      if (span > 30) return 4;
      if (span > 10) return 6;
      if (span > 3) return 8;
      if (span > 0.8) return 10;
      if (span > 0.15) return 12;
      if (span > 0.03) return 14;
      return 15;
    }
  }
  if (placeType === "country" || placeType === "continent") return 5;
  if (placeType === "state" || placeType === "region") return 7;
  return 12;
}

export class OSMClient {
  constructor({ cacheDir, fetchImpl } = {}) {
    this.cacheDir = cacheDir || getDefaultCacheDir();
    this.tilesDir = path.join(this.cacheDir, "tiles");
    this.fetch = fetchImpl || globalThis.fetch.bind(globalThis);
    this._tileMem = new Map();
    this._nominatimQueue = Promise.resolve();
    this._lastNominatimTs = 0;
  }

  _citiesCacheFile(scope) {
    return path.join(this.cacheDir, `osm_cities_${scope}.json`);
  }

  async _ensureDir(dir) {
    await fs.mkdir(dir, { recursive: true });
  }

  // ------------------------------------------------------------------
  // Cities (OpenStreetMap Core API v0.6 + Overpass API)
  // ------------------------------------------------------------------
  async getTopCities({ limit = 50, scope = "world", forceRefresh = false } = {}) {
    const clampedLimit = Math.max(1, Math.min(Number.parseInt(limit, 10) || 50, 50));
    const normScope = normalizeScope(scope);

    const cached = await this._loadCachedCities(normScope);
    if (cached && !forceRefresh) {
      const age = Date.now() - (cached.fetched_at || 0);
      if (age < CITIES_CACHE_TTL_MS) {
        return this._sliceCitiesPayload(cached, clampedLimit, normScope);
      }
    }

    let livePayload = await this._fetchCitiesFromOsmCoreApi(normScope);
    if (!livePayload && normScope === "world") {
      livePayload = await this._fetchCitiesFromOverpass();
    }

    if (livePayload) {
      await this._saveCachedCities(normScope, livePayload);
      return this._sliceCitiesPayload(livePayload, clampedLimit, normScope);
    }

    if (cached) {
      return this._sliceCitiesPayload(
        { ...cached, source: "cached_osm_api" },
        clampedLimit,
        normScope
      );
    }

    return this._sliceCitiesPayload(
      this._buildFallbackPayload(normScope),
      clampedLimit,
      normScope
    );
  }

  async _fetchCitiesFromOsmCoreApi(scope = "world") {
    const nodeMap = scope === "us" ? US_CITY_OSM_NODES : MAJOR_CITY_OSM_NODES;
    const nodeIds = Object.keys(nodeMap).join(",");
    const url = `${OSM_CORE_NODES_URL}?nodes=${encodeURIComponent(nodeIds)}`;
    try {
      const resp = await this.fetch(url, {
        headers: { "User-Agent": USER_AGENT },
        signal: AbortSignal.timeout(10_000),
      });
      if (!resp.ok) return null;
      const raw = await resp.json();
      const parsed = normalizeOsmElements(raw.elements || [], scope);
      if (parsed.length >= 25) {
        return {
          scope,
          source: "live_osm_api",
          source_label: "OpenStreetMap API v0.6 (Live)",
          endpoint: OSM_CORE_NODES_URL,
          fetched_at: Date.now(),
          cities: parsed.slice(0, 50),
        };
      }
    } catch {
      return null;
    }
    return null;
  }

  async _fetchCitiesFromOverpass() {
    for (const endpoint of OVERPASS_ENDPOINTS) {
      try {
        const body = new URLSearchParams({ data: OVERPASS_MAJOR_CITIES_QUERY });
        const resp = await this.fetch(endpoint, {
          method: "POST",
          headers: {
            "User-Agent": USER_AGENT,
            "Content-Type": "application/x-www-form-urlencoded",
          },
          body,
          signal: AbortSignal.timeout(8_000),
        });
        if (!resp.ok) continue;
        const raw = await resp.json();
        const parsed = normalizeOsmElements(raw.elements || [], "world");
        if (parsed.length >= 25) {
          return {
            scope: "world",
            source: "live_osm_overpass",
            source_label: "OpenStreetMap Overpass API (Live)",
            endpoint,
            fetched_at: Date.now(),
            cities: parsed.slice(0, 50),
          };
        }
      } catch {
        continue;
      }
    }
    return null;
  }

  _sliceCitiesPayload(payload, limit, scope) {
    const cities = payload.cities.slice(0, limit);
    return {
      scope,
      source: payload.source,
      source_label: payload.source_label,
      endpoint: payload.endpoint || "",
      fetched_at: payload.fetched_at || 0,
      total_available: payload.cities.length,
      count: cities.length,
      attribution: "© OpenStreetMap contributors",
      cities,
    };
  }

  async _loadCachedCities(scope) {
    try {
      const text = await fs.readFile(this._citiesCacheFile(scope), "utf8");
      const data = JSON.parse(text);
      if (data && Array.isArray(data.cities) && data.cities.length >= 25) {
        return data;
      }
    } catch {
      return null;
    }
    return null;
  }

  async _saveCachedCities(scope, payload) {
    try {
      await this._ensureDir(this.cacheDir);
      await fs.writeFile(this._citiesCacheFile(scope), JSON.stringify(payload, null, 2), "utf8");
    } catch {
      // Ignore disk cache write errors
    }
  }

  _buildFallbackPayload(scope = "world") {
    const list = scope === "us" ? FALLBACK_US_OSM_CITIES : FALLBACK_OSM_CITIES;
    const ordered = [...list].sort((a, b) => b.population - a.population).slice(0, 50);
    const cities = ordered.map((item, idx) => ({ ...item, rank: idx + 1 }));
    return {
      scope,
      source: "osm_fallback_snapshot",
      source_label: "OpenStreetMap City Snapshot (Offline Fallback)",
      endpoint: OSM_CORE_NODES_URL,
      fetched_at: Date.now(),
      cities,
    };
  }

  // ------------------------------------------------------------------
  // Search & Reverse Geocoding (Nominatim API)
  // ------------------------------------------------------------------
  _respectNominatimRateLimit() {
    const run = async () => {
      const now = Date.now();
      const elapsed = now - this._lastNominatimTs;
      if (elapsed < 1050) {
        await new Promise((resolve) => setTimeout(resolve, 1050 - elapsed));
      }
      this._lastNominatimTs = Date.now();
    };
    const next = this._nominatimQueue.then(run, run);
    this._nominatimQueue = next;
    return next;
  }

  async searchLocation(query) {
    const text = String(query || "").trim();
    if (!text) {
      return { mode: "error", error: "Enter a location name or latitude, longitude." };
    }

    const coords = parseLatLon(text);
    if (coords) {
      const [lat, lon] = coords;
      const label = `${lat.toFixed(5)}, ${lon.toFixed(5)}`;
      const reverseInfo = await this.reverseGeocode(lat, lon);
      return {
        mode: "coordinates",
        query: text,
        results: [
          {
            name: reverseInfo.display_name || label,
            short_name: reverseInfo.short_name || "Direct Coordinates",
            lat,
            lon,
            zoom: 13,
            type: "coordinates",
            osm_id: reverseInfo.osm_id ?? null,
            osm_type: reverseInfo.osm_type ?? null,
          },
        ],
        attribution: "© OpenStreetMap contributors",
      };
    }

    await this._respectNominatimRateLimit();
    const params = new URLSearchParams({
      q: text,
      format: "jsonv2",
      addressdetails: "1",
      limit: "6",
      "accept-language": "en",
    });

    let rawResults;
    try {
      const resp = await this.fetch(`${NOMINATIM_SEARCH_URL}?${params}`, {
        headers: { "User-Agent": USER_AGENT },
        signal: AbortSignal.timeout(15_000),
      });
      if (!resp.ok) {
        return { mode: "error", error: `OpenStreetMap Nominatim returned HTTP ${resp.status}` };
      }
      rawResults = await resp.json();
    } catch (err) {
      return { mode: "error", error: `OpenStreetMap Nominatim search failed: ${err.message}` };
    }

    const formatted = (rawResults || []).map((item) => {
      const lat = Number(Number(item.lat).toFixed(6));
      const lon = Number(Number(item.lon).toFixed(6));
      const displayName = item.display_name || text;
      const shortName = item.name || displayName.split(",")[0].trim();
      return {
        name: displayName,
        short_name: shortName,
        lat,
        lon,
        zoom: zoomFromBbox(item.boundingbox, item.type || ""),
        type: item.type || item.class || "place",
        osm_id: item.osm_id ?? null,
        osm_type: item.osm_type ?? null,
        boundingbox: item.boundingbox,
      };
    });

    return {
      mode: "location",
      query: text,
      results: formatted,
      attribution: "© OpenStreetMap contributors",
    };
  }

  async reverseGeocode(lat, lon) {
    await this._respectNominatimRateLimit();
    const params = new URLSearchParams({
      lat: String(lat),
      lon: String(lon),
      format: "jsonv2",
      "accept-language": "en",
    });

    try {
      const resp = await this.fetch(`${NOMINATIM_REVERSE_URL}?${params}`, {
        headers: { "User-Agent": USER_AGENT },
        signal: AbortSignal.timeout(10_000),
      });
      if (!resp.ok) return {};
      const data = await resp.json();
      if (data.error) return {};
      const displayName = data.display_name || "";
      const addr = data.address || {};
      const shortName =
        data.name ||
        addr.city ||
        addr.town ||
        addr.village ||
        addr.state ||
        addr.country ||
        (displayName ? displayName.split(",")[0].trim() : "");
      return {
        display_name: displayName,
        short_name: shortName,
        osm_id: data.osm_id ?? null,
        osm_type: data.osm_type ?? null,
      };
    } catch {
      return {};
    }
  }

  // ------------------------------------------------------------------
  // Map Tiles (tile.openstreetmap.org with local cache)
  // ------------------------------------------------------------------
  async getTile(z, x, y) {
    if (!Number.isInteger(z) || z < 0 || z > 19) return null;
    const maxTile = 1 << z;
    if (!Number.isInteger(x) || x < 0 || x >= maxTile) return null;
    if (!Number.isInteger(y) || y < 0 || y >= maxTile) return null;

    const key = `${z}/${x}/${y}`;
    if (this._tileMem.has(key)) {
      const cached = this._tileMem.get(key);
      this._tileMem.delete(key);
      this._tileMem.set(key, cached);
      return cached;
    }

    const tilePath = path.join(this.tilesDir, String(z), String(x), `${y}.png`);
    try {
      const diskBuf = await fs.readFile(tilePath);
      if (diskBuf && diskBuf.length > 0) {
        this._rememberTile(key, diskBuf);
        return diskBuf;
      }
    } catch {
      // Cache miss
    }

    const url = OSM_TILE_URL.replace("{z}", z).replace("{x}", x).replace("{y}", y);
    let data;
    try {
      const resp = await this.fetch(url, {
        headers: { "User-Agent": USER_AGENT },
        signal: AbortSignal.timeout(12_000),
      });
      if (!resp.ok) return null;
      data = Buffer.from(await resp.arrayBuffer());
      if (!data.length) return null;
    } catch {
      return null;
    }

    try {
      await this._ensureDir(path.dirname(tilePath));
      await fs.writeFile(tilePath, data);
    } catch {
      // Ignore disk write failures
    }

    this._rememberTile(key, data);
    return data;
  }

  _rememberTile(key, data) {
    if (this._tileMem.has(key)) this._tileMem.delete(key);
    this._tileMem.set(key, data);
    while (this._tileMem.size > TILE_MEMORY_CACHE_MAX) {
      const oldestKey = this._tileMem.keys().next().value;
      this._tileMem.delete(oldestKey);
    }
  }
}
