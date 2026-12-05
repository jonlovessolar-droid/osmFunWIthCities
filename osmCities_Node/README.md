# osmCities (Node.js)

Node.js conversion of **osmCities** — an interactive OpenStreetMap explorer with a dark neon-blue interface, packed colorful bubble clusters of the Top 25 or Top 50 **World** or **United States** cities, direct location and latitude/longitude search, an interactive OSM tile viewer with OpenStreetMap attribution overlay and Full-Screen mode, and `localStorage`-persisted Favorites with CSV export.

Built with zero external npm dependencies (uses Node.js 18+ built-in `http`, `fetch`, `fs/promises`, and `node:test`).

## Run

```bash
cd osnCities_Node
npm start
```

Or with custom CLI options:

```bash
node src/index.js --port 8050 --no-browser
```

## Test

```bash
cd osmCities_Node
npm test
```

## Build Standalone macOS Binary

Builds a self-contained Apple Silicon / Intel macOS executable (`dist/osmcities`) using Node.js Single Executable Applications (SEA) with `public/` assets embedded:

```bash
cd osmCities_Node
npm install
npm run build:mac
./dist/osmcities
```

## Features

- **Direct OpenStreetMap APIs**: Fetches live city populations, names, and coordinates via OpenStreetMap Core API v0.6 (`api.openstreetmap.org`, with Overpass API fallback), searches locations and reverse-geocodes coordinates via Nominatim API, and proxies/caches map tiles from `tile.openstreetmap.org`.
- **World & United States Bubble Clusters**: Switch between **World** and **United States** cities and between **Top 25** and **Top 50**.
- **Smart Location / Coordinate Search**: Search by place name or enter latitude/longitude directly and press **GO**.
- **Interactive OSM Map Viewer**: Pan, zoom, switch between **Classic OSM** and **Neon Night**, toggle **Full Screen**, and star cities from inside the map viewer.
- **Favorites & CSV Export**: Saved in `localStorage`, accessible via the **Favorites** link in the bubble menu, and exportable to CSV with coordinates and demographics.
