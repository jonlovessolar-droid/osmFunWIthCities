# osmCities.NET

A .NET Core 8 (ASP.NET Core Web API) and Angular 19 port of **osmCities**, preserving the dark neon-blue theme, packed population bubble cluster, smart location/coordinate search, custom slippy map tile viewer (Classic OSM, Neon Night, Satellite, Hybrid), full-screen mode, and `localStorage`-backed Favorites with CSV export.

## Structure

- `OsmCities.NET.sln` — .NET 8 solution
- `src/OsmCities.Api/` — ASP.NET Core 8 Web API & static SPA host (OpenStreetMap API v0.6, Overpass API, Nominatim search/reverse geocoding, and local disk + LRU memory tile proxy cache)
- `tests/OsmCities.Api.Tests/` — xUnit unit & integration tests
- `client/` — Angular 19 standalone frontend (builds into `src/OsmCities.Api/wwwroot`)

## Prerequisites

- .NET 8 SDK (`dotnet`)
- Node.js 20+ & npm (for developing or rebuilding the Angular frontend)

## Build & Run

### 1. Build the Angular frontend (outputs to `src/OsmCities.Api/wwwroot`)

```bash
cd client
npm install
npm run build
```

### 2. Run the ASP.NET Core server (serves API + Angular SPA on port 8050)

```bash
dotnet run --project src/OsmCities.Api
```

Then open [http://127.0.0.1:8050](http://127.0.0.1:8050).

### Development Mode (Angular Live Reload + API Proxy)

In one terminal, start the .NET API:

```bash
dotnet run --project src/OsmCities.Api
```

In a second terminal, start the Angular dev server (proxies `/api` to `http://127.0.0.1:8050`):

```bash
cd client
npm start
```

## Tests

### .NET Backend Tests (xUnit)

```bash
dotnet test OsmCities.NET.sln
```

### Angular Frontend Tests

```bash
cd client
npm test -- --watch=false --browsers=ChromeHeadless
```
