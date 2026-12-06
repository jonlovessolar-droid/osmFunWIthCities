# osmCities

An interactive Python OpenStreetMap explorer featuring a dark neon-blue interface, a colorful packed bubble group of the world's top 25 or 50 most populated cities directly from OpenStreetMap (Overpass API), a search bar for both location names (Nominatim API) and direct latitude/longitude navigation, and an interactive OSM tile map viewer with OpenStreetMap attribution overlay and full-screen mode.

## Run

```bash
python3 main.py
```

Or run as a module with custom options:

```bash
python3 -m osmCities --port 8050 --no-browser
```

## Tests

From the `osm` directory:

```bash
./run_tests.sh
```

Or run with `pytest`:

```bash
./run_tests.sh --pytest
```

## Features

- **Direct OpenStreetMap APIs**: Fetches live major populated city nodes via OpenStreetMap Core API v0.6 (`api.openstreetmap.org`, with Overpass API fallback), searches locations and reverse-geocodes coordinates via Nominatim API, and renders map tiles from `tile.openstreetmap.org` (cached locally in `.cache/`).
- **Colorful Bubble Group**: Switch between **World** and **United States** cities, and toggle between the Top 25 and Top 50 major populated cities sized by population in a packed neon-blue palette.
- **Smart Location / Coordinate Search**: Search by place name (e.g., `Eiffel Tower, Paris`) or enter coordinates directly (e.g., `35.6762, 139.6503` or `40.7128 N, 74.0060 W`) and click **GO**.
- **Interactive OSM Map Viewer**: Renders below the bubble cluster with pan/zoom, map style filter (Standard OSM / Neon Dark), favorite toggle star next to the city name, OpenStreetMap attribution overlay, and **Full-Screen** toggle.
- **Favorites & CSV Export**: Save favorite cities from the map viewer into a persistent `localStorage`-backed Favorites list below the map (accessible directly from the **Favorites** link in the bubble menu) and export saved favorites to CSV with coordinates and demographics.
