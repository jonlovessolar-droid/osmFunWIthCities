import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";

import {
  OSMClient,
  normalizeOsmElements,
  parseLatLon,
  parsePopulation,
} from "../src/osmClient.js";
import { createOsmCitiesServer } from "../src/server.js";

describe("Parsing & OSM Normalization", () => {
  it("parses OpenStreetMap population tags", () => {
    assert.equal(parsePopulation("24870895"), 24870895);
    assert.equal(parsePopulation("12,442,373"), 12442373);
    assert.equal(parsePopulation("9 668 465 (2023)"), 9668465);
    assert.equal(parsePopulation("~8,804,190"), 8804190);
    assert.equal(parsePopulation(""), null);
    assert.equal(parsePopulation("unknown"), null);
    assert.equal(parsePopulation("999999999"), null);
  });

  it("parses latitude/longitude formats and rejects invalid input", () => {
    assert.deepEqual(parseLatLon("40.7128, -74.0060"), [40.7128, -74.006]);
    assert.deepEqual(parseLatLon("35.6762 139.6503"), [35.6762, 139.6503]);
    assert.deepEqual(parseLatLon("40.7128° N, 74.0060° W"), [40.7128, -74.006]);
    assert.deepEqual(parseLatLon("74.0060 W, 40.7128 N"), [40.7128, -74.006]);
    assert.deepEqual(parseLatLon("lat: -33.8688, lon: 151.2093"), [-33.8688, 151.2093]);
    assert.equal(parseLatLon("Tokyo, Japan"), null);
    assert.equal(parseLatLon("95.0, 10.0"), null);
    assert.equal(parseLatLon("10.0, 200.0"), null);
  });

  it("deduplicates, ranks, and prefers English names from OSM nodes", () => {
    const elements = [
      {
        type: "node",
        id: 1,
        lat: 35.68,
        lon: 139.76,
        tags: { name: "東京都", "name:en": "Tokyo", population: "14094034", "is_in:country": "Japan" },
      },
      {
        type: "node",
        id: 2,
        lat: 35.69,
        lon: 139.77,
        tags: { name: "Tokyo Duplicate", population: "10000000" },
      },
      {
        type: "node",
        id: 3,
        lat: 31.23,
        lon: 121.47,
        tags: { name: "上海市", "name:en": "Shanghai", population: "24,870,895", "addr:country": "CN" },
      },
    ];
    const cities = normalizeOsmElements(elements, "world");
    assert.equal(cities.length, 2);
    assert.equal(cities[0].name, "Shanghai");
    assert.equal(cities[0].rank, 1);
    assert.equal(cities[1].name, "Tokyo");
    assert.equal(cities[1].rank, 2);
  });
});

describe("osmCities Node HTTP Server", () => {
  let tmpDir;
  let server;
  let baseUrl;
  let tileFetchCalls = 0;

  before(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "osmcities-node-test-"));
    const fakePng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);

    const mockFetch = async (url) => {
      if (String(url).includes("tile.openstreetmap.org")) {
        tileFetchCalls += 1;
        return new Response(fakePng, { status: 200 });
      }
      // Force fallback snapshot for offline unit tests
      return new Response("offline", { status: 503 });
    };

    const client = new OSMClient({ cacheDir: tmpDir, fetchImpl: mockFetch });
    client.reverseGeocode = async () => ({
      display_name: "Manhattan, New York, USA",
      short_name: "Manhattan",
      osm_id: 61785451,
      osm_type: "node",
    });

    server = createOsmCitiesServer({ osmClient: client });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}`;
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it("serves index.html, static assets, and /api/health", async () => {
    const htmlResp = await fetch(`${baseUrl}/`);
    assert.equal(htmlResp.status, 200);
    const html = await htmlResp.text();
    assert.match(html, /osmCities/);
    assert.match(html, /OpenStreetMap contributors/);
    assert.match(html, /id="mapFavoriteBtn"/);
    assert.match(html, /id="showFavoritesLink"/);
    assert.match(html, /id="favoritesSection"/);
    assert.match(html, /id="exportFavoritesBtn"/);
    assert.match(html, /id="btnScopeWorld"/);
    assert.match(html, /id="btnScopeUS"/);

    const jsResp = await fetch(`${baseUrl}/static/app.js`);
    assert.equal(jsResp.status, 200);
    const js = await jsResp.text();
    assert.match(js, /localStorage/);
    assert.match(js, /exportFavoritesCsv/);

    const healthResp = await fetch(`${baseUrl}/api/health`);
    const health = await healthResp.json();
    assert.equal(health.app, "osmCities");
    assert.equal(health.runtime, "node");
    assert.equal(health.status, "ok");
  });

  it("returns Top 25 and Top 50 cities for both World and US scopes", async () => {
    const w25 = await (await fetch(`${baseUrl}/api/cities?limit=25&scope=world`)).json();
    assert.equal(w25.scope, "world");
    assert.equal(w25.count, 25);
    assert.equal(w25.cities[0].rank, 1);

    const w50 = await (await fetch(`${baseUrl}/api/cities?limit=50&scope=world`)).json();
    assert.equal(w50.scope, "world");
    assert.equal(w50.count, 50);
    assert.ok(w50.cities[0].population >= w50.cities[49].population);

    const us25 = await (await fetch(`${baseUrl}/api/cities?limit=25&scope=us`)).json();
    assert.equal(us25.scope, "us");
    assert.equal(us25.count, 25);
    assert.equal(us25.cities[0].name, "New York");
    assert.match(us25.cities[0].country, /USA/);

    const us50 = await (await fetch(`${baseUrl}/api/cities?limit=50&scope=us`)).json();
    assert.equal(us50.scope, "us");
    assert.equal(us50.count, 50);
    assert.ok(us50.cities[0].population >= us50.cities[49].population);
  });

  it("handles direct coordinate search", async () => {
    const res = await (await fetch(`${baseUrl}/api/search?q=40.7128,%20-74.0060`)).json();
    assert.equal(res.mode, "coordinates");
    assert.equal(res.results.length, 1);
    assert.ok(Math.abs(res.results[0].lat - 40.7128) < 1e-4);
    assert.ok(Math.abs(res.results[0].lon - -74.006) < 1e-4);
  });

  it("proxies and caches OSM tiles", async () => {
    tileFetchCalls = 0;
    const r1 = await fetch(`${baseUrl}/api/tiles/1/0/0.png`);
    assert.equal(r1.status, 200);
    const b1 = Buffer.from(await r1.arrayBuffer());
    assert.equal(b1[0], 0x89);

    const r2 = await fetch(`${baseUrl}/api/tiles/1/0/0.png`);
    assert.equal(r2.status, 200);
    const b2 = Buffer.from(await r2.arrayBuffer());
    assert.deepEqual(b1, b2);
    assert.equal(tileFetchCalls, 1);
  });

  it("blocks path traversal on /static/", async () => {
    const r = await fetch(`${baseUrl}/static/%2e%2e/package.json`);
    assert.ok(r.status === 403 || r.status === 404);
  });
});
