/* ==========================================================================
   osmCities — Frontend Application
   Direct OpenStreetMap Bubble Cluster, Search & Interactive Tile Viewer
   ========================================================================== */

(() => {
  "use strict";

  // ------------------------------------------------------------------------
  // Palette: Luminous shades of neon blue, cyan, aqua, cerulean & electric indigo
  // ------------------------------------------------------------------------
  const NEON_BLUE_PALETTE = [
    { hi: "#e0fbff", mid: "#00e5ff", lo: "#035388", border: "#67f3ff", glow: "rgba(0, 229, 255, 0.58)" },
    { hi: "#d8f3ff", mid: "#00b8ff", lo: "#0b3b8c", border: "#5cd6ff", glow: "rgba(0, 184, 255, 0.56)" },
    { hi: "#ccfbf1", mid: "#14f1d9", lo: "#0b5269", border: "#5eead4", glow: "rgba(20, 241, 217, 0.52)" },
    { hi: "#dbeafe", mid: "#3b82f6", lo: "#172554", border: "#93c5fd", glow: "rgba(59, 130, 246, 0.58)" },
    { hi: "#e0f2fe", mid: "#38bdf8", lo: "#0c4a6e", border: "#7dd3fc", glow: "rgba(56, 189, 248, 0.55)" },
    { hi: "#e0e7ff", mid: "#6366f1", lo: "#1e1b4b", border: "#a5b4fc", glow: "rgba(99, 102, 241, 0.55)" },
    { hi: "#cffafe", mid: "#06b6d4", lo: "#164e63", border: "#67e8f9", glow: "rgba(6, 182, 212, 0.54)" },
    { hi: "#dbeafe", mid: "#1d7bff", lo: "#0a2a6e", border: "#60a5fa", glow: "rgba(29, 123, 255, 0.6)" },
    { hi: "#f0f9ff", mid: "#0ea5e9", lo: "#082f49", border: "#7dd3fc", glow: "rgba(14, 165, 233, 0.55)" },
    { hi: "#e0e7ff", mid: "#4f7cff", lo: "#162456", border: "#8fb0ff", glow: "rgba(79, 124, 255, 0.55)" },
    { hi: "#ecfeff", mid: "#22d3ee", lo: "#0e4f68", border: "#a5f3fc", glow: "rgba(34, 211, 238, 0.56)" },
    { hi: "#dbeafe", mid: "#2563eb", lo: "#0f1e4f", border: "#93c5fd", glow: "rgba(37, 99, 235, 0.56)" },
  ];

  const FAVORITES_STORAGE_KEY = "osmCities.favorites.v1";

  // ------------------------------------------------------------------------
  // State
  // ------------------------------------------------------------------------
  const state = {
    limit: 25,
    scope: "world", // "world" | "us"
    cities: [],
    favorites: [],
    bubblesVisible: false,
    selectedCityId: null,
    inputMode: "unified", // "unified" | "coords"
    mapStyle: "standard", // "standard" | "neon" | "satellite" | "hybrid"
    mapActive: false,
    isCssFullscreen: false,
    target: null, // { title, shortLabel, localName, country, subtitle, lat, lon, zoom, population, rank, scope, osmId }
  };

  // ------------------------------------------------------------------------
  // DOM Elements
  // ------------------------------------------------------------------------
  const els = {
    osmSourceText: document.getElementById("osmSourceText"),
    searchForm: document.getElementById("searchForm"),
    searchInput: document.getElementById("searchInput"),
    clearSearchBtn: document.getElementById("clearSearchBtn"),
    latInput: document.getElementById("latInput"),
    lonInput: document.getElementById("lonInput"),
    unifiedInputWrap: document.getElementById("unifiedInputWrap"),
    coordInputsWrap: document.getElementById("coordInputsWrap"),
    modeUnifiedBtn: document.getElementById("modeUnifiedBtn"),
    modeCoordBtn: document.getElementById("modeCoordBtn"),
    searchModeHint: document.getElementById("searchModeHint"),
    goBtn: document.getElementById("goBtn"),
    searchStatus: document.getElementById("searchStatus"),
    searchResultsBar: document.getElementById("searchResultsBar"),

    bubblesPanel: document.getElementById("bubblesPanel"),
    bubbleCountTitle: document.getElementById("bubbleCountTitle"),
    bubbleScopeTitle: document.getElementById("bubbleScopeTitle"),
    btnScopeWorld: document.getElementById("btnScopeWorld"),
    btnScopeUS: document.getElementById("btnScopeUS"),
    btnTop25: document.getElementById("btnTop25"),
    btnTop50: document.getElementById("btnTop50"),
    btnTop100: document.getElementById("btnTop100"),
    btnTop200: document.getElementById("btnTop200"),
    showFavoritesLink: document.getElementById("showFavoritesLink"),
    favoritesLinkCount: document.getElementById("favoritesLinkCount"),
    toggleBubblesBtn: document.getElementById("toggleBubblesBtn"),
    toggleBubblesBtnText: document.getElementById("toggleBubblesBtnText"),
    refreshCitiesBtn: document.getElementById("refreshCitiesBtn"),
    cityDropdownSelect: document.getElementById("cityDropdownSelect"),
    cityDropdownMeta: document.getElementById("cityDropdownMeta"),
    bubbleStageWrap: document.getElementById("bubbleStageWrap"),
    bubbleLoading: document.getElementById("bubbleLoading"),
    bubbleStage: document.getElementById("bubbleStage"),
    bubbleTooltip: document.getElementById("bubbleTooltip"),

    mapSection: document.getElementById("mapSection"),
    mapLocationTitle: document.getElementById("mapLocationTitle"),
    mapPlaceholder: document.getElementById("mapPlaceholder"),
    mapViewport: document.getElementById("mapViewport"),
    tileLayer: document.getElementById("tileLayer"),
    overlayTileLayer: document.getElementById("overlayTileLayer"),
    mapMarker: document.getElementById("mapMarker"),
    markerLabel: document.getElementById("markerLabel"),
    overlayRankBadge: document.getElementById("overlayRankBadge"),
    overlayTitle: document.getElementById("overlayTitle"),
    mapFavoriteBtn: document.getElementById("mapFavoriteBtn"),
    overlaySubtitle: document.getElementById("overlaySubtitle"),
    overlayCoords: document.getElementById("overlayCoords"),
    overlayZoom: document.getElementById("overlayZoom"),
    overlayPopWrap: document.getElementById("overlayPopWrap"),
    overlayPop: document.getElementById("overlayPop"),
    cursorCoordsText: document.getElementById("cursorCoordsText"),
    mapCreditBadge: document.getElementById("mapCreditBadge"),
    mapCreditText: document.getElementById("mapCreditText"),
    openInOsmLink: document.getElementById("openInOsmLink"),

    styleStandardBtn: document.getElementById("styleStandardBtn"),
    styleNeonBtn: document.getElementById("styleNeonBtn"),
    styleSatelliteBtn: document.getElementById("styleSatelliteBtn"),
    styleHybridBtn: document.getElementById("styleHybridBtn"),
    recenterBtn: document.getElementById("recenterBtn"),
    fullscreenBtn: document.getElementById("fullscreenBtn"),
    fullscreenBtnText: document.getElementById("fullscreenBtnText"),
    fsExpandIcon: document.getElementById("fsExpandIcon"),
    fsExitIcon: document.getElementById("fsExitIcon"),
    zoomInBtn: document.getElementById("zoomInBtn"),
    zoomOutBtn: document.getElementById("zoomOutBtn"),
    overlayFsBtn: document.getElementById("overlayFsBtn"),

    favoritesSection: document.getElementById("favoritesSection"),
    favoritesCountTitle: document.getElementById("favoritesCountTitle"),
    favoritesEmpty: document.getElementById("favoritesEmpty"),
    favoritesList: document.getElementById("favoritesList"),
    exportFavoritesBtn: document.getElementById("exportFavoritesBtn"),
    clearFavoritesBtn: document.getElementById("clearFavoritesBtn"),
  };

  // ------------------------------------------------------------------------
  // Helpers
  // ------------------------------------------------------------------------
  function formatPopCompact(pop) {
    if (!pop) return "";
    if (pop >= 1_000_000) return `${(pop / 1_000_000).toFixed(1)}M`;
    if (pop >= 1_000) return `${Math.round(pop / 1_000)}K`;
    return String(pop);
  }

  function formatPopFull(pop) {
    return Number(pop).toLocaleString("en-US");
  }

  function parseLatLonClient(raw) {
    if (!raw) return null;
    const cleaned = raw
      .trim()
      .replace(/\b(?:lat(?:itude)?|lon(?:gitude)?|lng)\s*[:=]\s*/gi, "");
    const part = "([NSEW])?\\s*([+-]?\\d+(?:\\.\\d+)?)\\s*°?\\s*([NSEW])?";
    const re = new RegExp(`^\\s*${part}\\s*[,;/\\s]+\\s*${part}\\s*$`, "i");
    const m = cleaned.match(re);
    if (!m) return null;
    const [, h1Pre, n1, h1Post, h2Pre, n2, h2Post] = m;
    if ((h1Pre && h1Post) || (h2Pre && h2Post)) return null;
    const h1 = (h1Pre || h1Post || "").toUpperCase();
    const h2 = (h2Pre || h2Post || "").toUpperCase();
    let v1 = parseFloat(n1);
    let v2 = parseFloat(n2);
    if (Number.isNaN(v1) || Number.isNaN(v2)) return null;
    if (h1 === "S" || h1 === "W") v1 = -Math.abs(v1);
    if (h1 === "N" || h1 === "E") v1 = Math.abs(v1);
    if (h2 === "S" || h2 === "W") v2 = -Math.abs(v2);
    if (h2 === "N" || h2 === "E") v2 = Math.abs(v2);
    let lat = v1;
    let lon = v2;
    if ((h1 === "E" || h1 === "W") && (h2 === "N" || h2 === "S")) {
      lat = v2;
      lon = v1;
    }
    if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
    return { lat: Number(lat.toFixed(6)), lon: Number(lon.toFixed(6)) };
  }

  // ------------------------------------------------------------------------
  // Custom Slippy OSM Tile Map Engine (zero external JS CDN)
  // ------------------------------------------------------------------------
  class OsmSlippyMap {
    constructor(viewportEl, tileLayerEl, overlayTileLayerEl, markerEl) {
      this.viewport = viewportEl;
      this.tileLayer = tileLayerEl;
      this.overlayTileLayer = overlayTileLayerEl;
      this.marker = markerEl;

      this.lat = 35.682194;
      this.lon = 139.762221;
      this.zoom = 11;
      this.minZoom = 2;
      this.maxZoom = 18;
      this.pin = null;

      this.baseLayer = "osm"; // "osm" | "satellite"
      this.showHybridOverlay = false;

      this.tiles = new Map(); // key -> <img>
      this.overlayTiles = new Map(); // key -> <img>
      this.isDragging = false;
      this.dragStart = null;

      this._bindEvents();
    }

    static clampLat(lat) {
      return Math.max(-85.05112878, Math.min(85.05112878, lat));
    }

    static wrapLon(lon) {
      let l = ((lon + 180) % 360 + 360) % 360 - 180;
      if (l === -180 && lon > 0) l = 180;
      return l;
    }

    static project(lat, lon, zoom) {
      const clampedLat = OsmSlippyMap.clampLat(lat);
      const worldSize = 256 * Math.pow(2, zoom);
      const x = ((lon + 180) / 360) * worldSize;
      const latRad = (clampedLat * Math.PI) / 180;
      const y =
        ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) *
        worldSize;
      return { x, y, worldSize };
    }

    static unproject(x, y, zoom) {
      const worldSize = 256 * Math.pow(2, zoom);
      const lon = OsmSlippyMap.wrapLon((x / worldSize) * 360 - 180);
      const n = Math.PI - (2 * Math.PI * y) / worldSize;
      const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
      return { lat: OsmSlippyMap.clampLat(lat), lon };
    }

    setView(lat, lon, zoom, pinInfo = null) {
      this.lat = OsmSlippyMap.clampLat(lat);
      this.lon = OsmSlippyMap.wrapLon(lon);
      if (typeof zoom === "number") {
        this.zoom = Math.max(this.minZoom, Math.min(this.maxZoom, Math.round(zoom)));
      }
      if (pinInfo !== null) {
        this.pin = pinInfo;
      }
      this.render();
    }

    zoomBy(delta, anchorX = null, anchorY = null) {
      const nextZoom = Math.max(this.minZoom, Math.min(this.maxZoom, this.zoom + delta));
      if (nextZoom === this.zoom) return;

      const rect = this.viewport.getBoundingClientRect();
      if (anchorX !== null && anchorY !== null && rect.width > 0 && rect.height > 0) {
        const centerProj = OsmSlippyMap.project(this.lat, this.lon, this.zoom);
        const anchorWorldX = centerProj.x + (anchorX - rect.width / 2);
        const anchorWorldY = centerProj.y + (anchorY - rect.height / 2);
        const anchorGeo = OsmSlippyMap.unproject(anchorWorldX, anchorWorldY, this.zoom);

        const nextAnchorProj = OsmSlippyMap.project(anchorGeo.lat, anchorGeo.lon, nextZoom);
        const nextCenterX = nextAnchorProj.x - (anchorX - rect.width / 2);
        const nextCenterY = nextAnchorProj.y - (anchorY - rect.height / 2);
        const nextCenter = OsmSlippyMap.unproject(nextCenterX, nextCenterY, nextZoom);

        this.lat = nextCenter.lat;
        this.lon = nextCenter.lon;
      }

      this.zoom = nextZoom;
      this.render();
    }

    setLayerMode(mode) {
      const nextBase = mode === "satellite" || mode === "hybrid" ? "satellite" : "osm";
      const nextOverlay = mode === "hybrid";

      if (this.baseLayer !== nextBase) {
        this.baseLayer = nextBase;
        for (const img of this.tiles.values()) {
          img.remove();
        }
        this.tiles.clear();
      }

      this.showHybridOverlay = nextOverlay;
      if (this.overlayTileLayer) {
        this.overlayTileLayer.classList.toggle("hidden", !nextOverlay);
      }
      if (!nextOverlay) {
        for (const img of this.overlayTiles.values()) {
          img.remove();
        }
        this.overlayTiles.clear();
      }

      this.render();
    }

    _tileUrlFor(layer, z, wrappedX, ty) {
      if (layer === "satellite") {
        return `/api/tiles/satellite/${z}/${wrappedX}/${ty}.jpg`;
      }
      if (layer === "hybrid_labels") {
        return `/api/tiles/hybrid_labels/${z}/${wrappedX}/${ty}.png`;
      }
      return `/api/tiles/${z}/${wrappedX}/${ty}.png`;
    }

    _syncTileGrid(layerName, containerEl, tileMap, z, numTiles, center, width, height, bounds) {
      const neededKeys = new Set();

      for (let tx = bounds.minTileX; tx <= bounds.maxTileX; tx++) {
        const wrappedX = ((tx % numTiles) + numTiles) % numTiles;
        for (let ty = bounds.minTileY; ty <= bounds.maxTileY; ty++) {
          const key = `${layerName}/${z}/${tx}/${ty}`;
          neededKeys.add(key);

          const screenX = Math.round(tx * 256 - center.x + width / 2);
          const screenY = Math.round(ty * 256 - center.y + height / 2);

          let img = tileMap.get(key);
          if (!img) {
            img = document.createElement("img");
            img.className = "map-tile";
            img.alt = "";
            img.decoding = "async";
            img.draggable = false;
            img.addEventListener("load", () => img.classList.add("loaded"), { once: true });
            img.addEventListener("error", () => img.classList.add("tile-error"), { once: true });
            img.src = this._tileUrlFor(layerName, z, wrappedX, ty);
            containerEl.appendChild(img);
            tileMap.set(key, img);
          }
          img.style.transform = `translate3d(${screenX}px, ${screenY}px, 0)`;
        }
      }

      for (const [key, img] of tileMap.entries()) {
        if (!neededKeys.has(key)) {
          img.remove();
          tileMap.delete(key);
        }
      }
    }

    render() {
      const width = this.viewport.clientWidth;
      const height = this.viewport.clientHeight;
      if (!width || !height) return;

      const z = this.zoom;
      const numTiles = Math.pow(2, z);
      const center = OsmSlippyMap.project(this.lat, this.lon, z);

      const bounds = {
        minTileX: Math.floor((center.x - width / 2) / 256) - 1,
        maxTileX: Math.floor((center.x + width / 2) / 256) + 1,
        minTileY: Math.max(0, Math.floor((center.y - height / 2) / 256) - 1),
        maxTileY: Math.min(numTiles - 1, Math.floor((center.y + height / 2) / 256) + 1),
      };

      this._syncTileGrid(this.baseLayer, this.tileLayer, this.tiles, z, numTiles, center, width, height, bounds);

      if (this.showHybridOverlay && this.overlayTileLayer) {
        this._syncTileGrid(
          "hybrid_labels",
          this.overlayTileLayer,
          this.overlayTiles,
          z,
          numTiles,
          center,
          width,
          height,
          bounds
        );
      }

      // Position target marker
      if (this.pin) {
        const pinProj = OsmSlippyMap.project(this.pin.lat, this.pin.lon, z);
        let dx = pinProj.x - center.x;
        // Choose shortest wrapped horizontal distance
        if (dx > center.worldSize / 2) dx -= center.worldSize;
        if (dx < -center.worldSize / 2) dx += center.worldSize;
        const pinX = dx + width / 2;
        const pinY = pinProj.y - center.y + height / 2;
        this.marker.style.left = `${pinX}px`;
        this.marker.style.top = `${pinY}px`;
        this.marker.classList.remove("hidden");
        els.markerLabel.textContent = this.pin.label || "";
      } else {
        this.marker.classList.add("hidden");
      }

      this._updateHud();
    }

    _updateHud() {
      els.overlayZoom.textContent = `Zoom ${this.zoom}`;
      els.openInOsmLink.href = `https://www.openstreetmap.org/#map=${this.zoom}/${this.lat.toFixed(5)}/${this.lon.toFixed(5)}`;
    }

    _bindEvents() {
      // Pointer pan
      this.viewport.addEventListener("pointerdown", (e) => {
        if (e.target.closest(".map-overlay") || e.target.closest(".map-controls-stack")) return;
        this.isDragging = true;
        this.viewport.setPointerCapture(e.pointerId);
        const startProj = OsmSlippyMap.project(this.lat, this.lon, this.zoom);
        this.dragStart = {
          clientX: e.clientX,
          clientY: e.clientY,
          worldX: startProj.x,
          worldY: startProj.y,
        };
      });

      this.viewport.addEventListener("pointermove", (e) => {
        const rect = this.viewport.getBoundingClientRect();
        const localX = e.clientX - rect.left;
        const localY = e.clientY - rect.top;

        if (this.isDragging && this.dragStart) {
          const dx = e.clientX - this.dragStart.clientX;
          const dy = e.clientY - this.dragStart.clientY;
          const worldSize = 256 * Math.pow(2, this.zoom);
          const nextX = this.dragStart.worldX - dx;
          const nextY = Math.max(0, Math.min(worldSize, this.dragStart.worldY - dy));
          const geo = OsmSlippyMap.unproject(nextX, nextY, this.zoom);
          this.lat = geo.lat;
          this.lon = geo.lon;
          this.render();
        }

        // Update live cursor coordinates
        if (rect.width > 0 && rect.height > 0) {
          const center = OsmSlippyMap.project(this.lat, this.lon, this.zoom);
          const cursorGeo = OsmSlippyMap.unproject(
            center.x + (localX - rect.width / 2),
            center.y + (localY - rect.height / 2),
            this.zoom
          );
          els.cursorCoordsText.textContent = `${cursorGeo.lat.toFixed(5)}, ${cursorGeo.lon.toFixed(5)}`;
        }
      });

      const endDrag = () => {
        this.isDragging = false;
        this.dragStart = null;
      };
      this.viewport.addEventListener("pointerup", endDrag);
      this.viewport.addEventListener("pointercancel", endDrag);

      // Wheel zoom centered on cursor
      let wheelCooldown = 0;
      this.viewport.addEventListener(
        "wheel",
        (e) => {
          e.preventDefault();
          const now = performance.now();
          if (now - wheelCooldown < 95) return;
          wheelCooldown = now;
          const rect = this.viewport.getBoundingClientRect();
          const delta = e.deltaY < 0 ? 1 : -1;
          this.zoomBy(delta, e.clientX - rect.left, e.clientY - rect.top);
        },
        { passive: false }
      );

      // Double-click zoom in
      this.viewport.addEventListener("dblclick", (e) => {
        if (e.target.closest(".map-overlay") || e.target.closest(".map-controls-stack")) return;
        const rect = this.viewport.getBoundingClientRect();
        this.zoomBy(1, e.clientX - rect.left, e.clientY - rect.top);
      });

      // Keyboard shortcuts when viewport is focused
      this.viewport.addEventListener("keydown", (e) => {
        if (e.key === "+" || e.key === "=") {
          e.preventDefault();
          this.zoomBy(1);
        } else if (e.key === "-" || e.key === "_") {
          e.preventDefault();
          this.zoomBy(-1);
        } else if (e.key === "f" || e.key === "F") {
          e.preventDefault();
          toggleFullscreen();
        }
      });
    }
  }

  const mapEngine = new OsmSlippyMap(
    els.mapViewport,
    els.tileLayer,
    els.overlayTileLayer,
    els.mapMarker
  );

  // ------------------------------------------------------------------------
  // Circle-Packing Layout for Colorful City Bubble Cluster
  // ------------------------------------------------------------------------
  function computeBubbleLayout(cities, containerWidth) {
    const count = cities.length;
    if (!count) return { nodes: [], height: 420 };

    const isCompact = containerWidth < 680;
    const minPop = cities[cities.length - 1].population || 1;
    const maxPop = cities[0].population || 1;
    let minR;
    let maxR;
    let pad;
    let spiralStep;
    if (count <= 25) {
      minR = isCompact ? 34 : 44;
      maxR = isCompact ? 62 : 80;
      pad = 6;
      spiralStep = 46;
    } else if (count <= 50) {
      minR = isCompact ? 27 : 34;
      maxR = isCompact ? 54 : 68;
      pad = 6;
      spiralStep = 38;
    } else if (count <= 100) {
      minR = isCompact ? 22 : 27;
      maxR = isCompact ? 46 : 58;
      pad = 5;
      spiralStep = 31;
    } else {
      minR = isCompact ? 17 : 21;
      maxR = isCompact ? 40 : 52;
      pad = 4;
      spiralStep = 25;
    }

    const nodes = cities.map((city, idx) => {
      const ratio =
        maxPop === minPop
          ? 0.5
          : (Math.sqrt(city.population) - Math.sqrt(minPop)) /
            (Math.sqrt(maxPop) - Math.sqrt(minPop));
      const r = minR + ratio * (maxR - minR);

      // Place initially along an elliptical phyllotaxis spiral (wider horizontally)
      const goldenAngle = 2.399963229728653;
      const angle = idx * goldenAngle;
      const dist = idx === 0 ? 0 : Math.sqrt(idx) * spiralStep;
      return {
        city,
        idx,
        r,
        x: Math.cos(angle) * dist * 1.48,
        y: Math.sin(angle) * dist * 0.72,
      };
    });

    // Iterative collision resolution + gentle elliptical gravity
    const aspectX = isCompact ? 1.05 : 1.85;
    const iterations = count > 100 ? 90 : count > 50 ? 110 : 135;
    for (let iter = 0; iter < iterations; iter++) {
      // Gentle pull toward center (elliptical so cluster fills wide panel harmoniously)
      const pull = 0.036;
      for (let i = 0; i < nodes.length; i++) {
        nodes[i].x -= (nodes[i].x / aspectX) * pull;
        nodes[i].y -= nodes[i].y * pull * 1.4;
      }

      // Resolve overlaps
      for (let i = 0; i < nodes.length; i++) {
        const a = nodes[i];
        for (let j = i + 1; j < nodes.length; j++) {
          const b = nodes[j];
          let dx = b.x - a.x;
          let dy = b.y - a.y;
          let dist = Math.hypot(dx, dy);
          const minDist = a.r + b.r + pad;

          if (dist < minDist) {
            if (dist < 0.001) {
              dx = 1;
              dy = 0;
              dist = 1;
            }
            const overlap = (minDist - dist) * 0.52;
            const ux = dx / dist;
            const uy = dy / dist;
            a.x -= ux * overlap;
            a.y -= uy * overlap;
            b.x += ux * overlap;
            b.y += uy * overlap;
          }
        }
      }
    }

    // Compute bounding box and scale to fit container width cleanly
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const n of nodes) {
      minX = Math.min(minX, n.x - n.r);
      maxX = Math.max(maxX, n.x + n.r);
      minY = Math.min(minY, n.y - n.r);
      maxY = Math.max(maxY, n.y + n.r);
    }

    const rawW = Math.max(1, maxX - minX);
    const rawH = Math.max(1, maxY - minY);
    const margin = 22;
    const availW = Math.max(280, containerWidth - margin * 2);
    const scale = rawW > availW ? availW / rawW : 1;

    const scaledW = rawW * scale;
    const scaledH = rawH * scale;
    const offsetX = (containerWidth - scaledW) / 2 - minX * scale;
    const offsetY = margin - minY * scale;

    for (const n of nodes) {
      n.x = n.x * scale + offsetX;
      n.y = n.y * scale + offsetY;
      n.r = n.r * scale;
    }

    return {
      nodes,
      height: Math.max(380, Math.ceil(scaledH + margin * 2)),
    };
  }

  function renderBubbles() {
    if (!state.bubblesVisible) return;
    const stage = els.bubbleStage;
    const width = stage.clientWidth || 960;
    const { nodes, height } = computeBubbleLayout(state.cities, width);

    stage.style.height = `${height}px`;
    stage.innerHTML = "";

    const fragment = document.createDocumentFragment();
    for (const node of nodes) {
      const { city, idx, x, y, r } = node;
      const palette = NEON_BLUE_PALETTE[idx % NEON_BLUE_PALETTE.length];
      const diameter = Math.round(r * 2);

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "city-bubble";
      if (state.selectedCityId === city.osm_id) {
        btn.classList.add("selected");
      }

      btn.style.left = `${x.toFixed(1)}px`;
      btn.style.top = `${y.toFixed(1)}px`;
      btn.style.width = `${diameter}px`;
      btn.style.height = `${diameter}px`;
      btn.style.setProperty("--bubble-hi", palette.hi);
      btn.style.setProperty("--bubble-mid", palette.mid);
      btn.style.setProperty("--bubble-lo", palette.lo);
      btn.style.setProperty("--bubble-border", palette.border);
      btn.style.setProperty("--bubble-glow", palette.glow);

      const nameSize = Math.max(8.5, Math.min(15.5, r * 0.27));
      const popSize = Math.max(8.5, Math.min(12, r * 0.19));

      const nameEl = document.createElement("span");
      nameEl.className = "bubble-name";
      nameEl.style.fontSize = `${nameSize.toFixed(1)}px`;
      nameEl.textContent = city.name;

      const popEl = document.createElement("span");
      popEl.className = "bubble-pop";
      popEl.style.fontSize = `${popSize.toFixed(1)}px`;
      popEl.textContent = formatPopCompact(city.population);

      btn.appendChild(nameEl);
      if (diameter >= 58) {
        btn.appendChild(popEl);
      }

      btn.setAttribute(
        "aria-label",
        `#${city.rank} ${city.name}, population ${formatPopFull(city.population)}`
      );

      btn.addEventListener("click", () => selectCity(city));
      btn.addEventListener("mouseenter", (e) => showTooltip(city, e));
      btn.addEventListener("mousemove", (e) => positionTooltip(e));
      btn.addEventListener("mouseleave", hideTooltip);
      btn.addEventListener("focus", () => showTooltipAtNode(city, x, y - r));
      btn.addEventListener("blur", hideTooltip);

      fragment.appendChild(btn);
    }

    stage.appendChild(fragment);
  }

  function showTooltip(city, event) {
    fillTooltip(city);
    els.bubbleTooltip.classList.remove("hidden");
    positionTooltip(event);
  }

  function showTooltipAtNode(city, x, y) {
    fillTooltip(city);
    els.bubbleTooltip.classList.remove("hidden");
    els.bubbleTooltip.style.left = `${Math.max(10, x - 95)}px`;
    els.bubbleTooltip.style.top = `${Math.max(10, y - 78)}px`;
  }

  function fillTooltip(city) {
    const localSuffix =
      city.local_name && city.local_name !== city.name ? ` (${city.local_name})` : "";
    const countryLine = city.country ? `${city.country} • ` : "";
    els.bubbleTooltip.innerHTML = `
      <div class="tooltip-title">#${city.rank} ${escapeHtml(city.name)}${escapeHtml(localSuffix)}</div>
      <div class="tooltip-meta">
        ${escapeHtml(countryLine)}Pop: <strong>${formatPopFull(city.population)}</strong><br/>
        Coords: ${city.lat.toFixed(4)}, ${city.lon.toFixed(4)}<br/>
        OSM Node: ${city.osm_id}
      </div>
    `;
  }

  function positionTooltip(event) {
    const wrapRect = els.bubbleStage.parentElement.getBoundingClientRect();
    const tipRect = els.bubbleTooltip.getBoundingClientRect();
    let left = event.clientX - wrapRect.left + 16;
    let top = event.clientY - wrapRect.top - tipRect.height - 12;

    if (left + tipRect.width > wrapRect.width - 10) {
      left = event.clientX - wrapRect.left - tipRect.width - 16;
    }
    if (top < 10) {
      top = event.clientY - wrapRect.top + 18;
    }
    els.bubbleTooltip.style.left = `${Math.max(8, left)}px`;
    els.bubbleTooltip.style.top = `${Math.max(8, top)}px`;
  }

  function hideTooltip() {
    els.bubbleTooltip.classList.add("hidden");
  }

  function escapeHtml(text) {
    return String(text || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  // ------------------------------------------------------------------------
  // Show / Hide Bubble Links Toggle (defaults to Hide)
  // ------------------------------------------------------------------------
  function setBubblesVisible(visible) {
    state.bubblesVisible = Boolean(visible);
    const isVisible = state.bubblesVisible;

    if (els.bubbleStageWrap) {
      els.bubbleStageWrap.classList.toggle("hidden", !isVisible);
    }
    if (els.bubblesPanel) {
      els.bubblesPanel.classList.toggle("bubbles-collapsed", !isVisible);
    }
    if (els.toggleBubblesBtn) {
      els.toggleBubblesBtn.setAttribute("aria-checked", String(isVisible));
      els.toggleBubblesBtn.classList.toggle("is-on", isVisible);
      els.toggleBubblesBtn.title = isVisible
        ? "Hide clickable bubble links"
        : "Show clickable bubble links";
    }
    if (els.toggleBubblesBtnText) {
      els.toggleBubblesBtnText.textContent = isVisible ? "Show" : "Hide";
    }

    if (!isVisible) {
      hideTooltip();
    } else if (state.cities.length) {
      renderBubbles();
    }
  }

  // ------------------------------------------------------------------------
  // Available Cities Dropdown (Sorted by Population Descending)
  // ------------------------------------------------------------------------
  function getCitiesSortedByPopulationDesc(cities) {
    return [...(cities || [])].sort((a, b) => {
      const popDiff = (Number(b.population) || 0) - (Number(a.population) || 0);
      if (popDiff !== 0) return popDiff;
      const rankDiff = (Number(a.rank) || Infinity) - (Number(b.rank) || Infinity);
      if (rankDiff !== 0) return rankDiff;
      return String(a.name || "").localeCompare(String(b.name || ""));
    });
  }

  function syncCityDropdownSelection() {
    if (!els.cityDropdownSelect) return;
    const targetVal = state.selectedCityId != null ? String(state.selectedCityId) : "";
    const hasMatch =
      targetVal !== "" &&
      Array.from(els.cityDropdownSelect.options).some((opt) => opt.value === targetVal);
    els.cityDropdownSelect.value = hasMatch ? targetVal : "";
  }

  function renderCityDropdown() {
    if (!els.cityDropdownSelect) return;
    const sortedCities = getCitiesSortedByPopulationDesc(state.cities);
    els.cityDropdownSelect.innerHTML = "";

    if (!sortedCities.length) {
      const emptyOpt = document.createElement("option");
      emptyOpt.value = "";
      emptyOpt.textContent = "No cities available";
      els.cityDropdownSelect.appendChild(emptyOpt);
      els.cityDropdownSelect.disabled = true;
      if (els.cityDropdownMeta) {
        els.cityDropdownMeta.textContent = "0 available • Pop high → low";
      }
      return;
    }

    const scopeLabel = state.scope === "us" ? "US" : "World";
    const placeholderOpt = document.createElement("option");
    placeholderOpt.value = "";
    placeholderOpt.textContent = `Select a ${scopeLabel} city (${sortedCities.length} available, sorted by population ↓)…`;
    els.cityDropdownSelect.appendChild(placeholderOpt);

    const fragment = document.createDocumentFragment();
    sortedCities.forEach((city, idx) => {
      const opt = document.createElement("option");
      opt.value = String(city.osm_id);
      const countrySuffix = city.country ? ` (${city.country})` : "";
      const popSuffix = city.population ? ` — Pop ${formatPopFull(city.population)}` : "";
      opt.textContent = `#${idx + 1} ${city.name}${countrySuffix}${popSuffix}`;
      fragment.appendChild(opt);
    });

    els.cityDropdownSelect.appendChild(fragment);
    els.cityDropdownSelect.disabled = false;
    if (els.cityDropdownMeta) {
      els.cityDropdownMeta.textContent = `${sortedCities.length} available • Pop high → low`;
    }
    syncCityDropdownSelection();
  }

  // ------------------------------------------------------------------------
  // Load Cities from Python -> OpenStreetMap API
  // ------------------------------------------------------------------------
  async function loadCities(limit = state.limit, forceRefresh = false, scope = state.scope) {
    state.limit = limit;
    state.scope = scope;
    els.bubbleCountTitle.textContent = String(limit);
    els.bubbleScopeTitle.textContent = scope === "us" ? "United States" : "World";
    els.btnScopeWorld.classList.toggle("active", scope === "world");
    els.btnScopeUS.classList.toggle("active", scope === "us");
    els.btnTop25.classList.toggle("active", limit === 25);
    els.btnTop50.classList.toggle("active", limit === 50);
    if (els.btnTop100) els.btnTop100.classList.toggle("active", limit === 100);
    if (els.btnTop200) els.btnTop200.classList.toggle("active", limit === 200);

    const loadingMsg = els.bubbleLoading.querySelector("p");
    if (loadingMsg) {
      loadingMsg.textContent = `Querying OpenStreetMap API for top ${limit} ${scope === "us" ? "United States" : "world"} cities…`;
    }

    els.bubbleLoading.classList.remove("hidden");
    els.refreshCitiesBtn.disabled = true;
    if (els.cityDropdownSelect) {
      els.cityDropdownSelect.disabled = true;
      els.cityDropdownSelect.innerHTML = `<option value="">Loading ${scope === "us" ? "United States" : "World"} cities…</option>`;
    }

    try {
      const resp = await fetch(
        `/api/cities?limit=${limit}&scope=${encodeURIComponent(scope)}&refresh=${forceRefresh ? 1 : 0}`
      );
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();

      state.cities = getCitiesSortedByPopulationDesc(data.cities || []);
      els.osmSourceText.textContent = data.source_label || "OpenStreetMap API v0.6 (Live)";
      renderCityDropdown();
      renderBubbles();
    } catch (err) {
      state.cities = [];
      renderCityDropdown();
      els.osmSourceText.textContent = "OSM Connection Issue";
      els.bubbleStage.innerHTML = `<div class="bubble-loading"><p>Failed to load cities from server: ${escapeHtml(err.message)}</p></div>`;
    } finally {
      els.bubbleLoading.classList.add("hidden");
      els.refreshCitiesBtn.disabled = false;
    }
  }

  // ------------------------------------------------------------------------
  // Map Navigation (City Bubble Click or Search / Lat-Lon GO)
  // ------------------------------------------------------------------------
  function activateMapView(target, shouldScroll = true) {
    state.target = target;
    state.mapActive = true;

    els.mapPlaceholder.classList.add("hidden");
    els.mapViewport.classList.remove("hidden");
    els.recenterBtn.disabled = false;

    els.mapLocationTitle.textContent = target.title;
    els.overlayTitle.textContent = target.title;
    els.overlaySubtitle.textContent = target.subtitle || "";
    els.overlayCoords.textContent = `${target.lat.toFixed(5)}, ${target.lon.toFixed(5)}`;

    if (target.rank) {
      els.overlayRankBadge.textContent = `#${target.rank}`;
      els.overlayRankBadge.classList.remove("hidden");
    } else {
      els.overlayRankBadge.classList.add("hidden");
    }

    if (target.population) {
      els.overlayPop.textContent = `Pop ${formatPopFull(target.population)}`;
      els.overlayPopWrap.classList.remove("hidden");
    } else {
      els.overlayPopWrap.classList.add("hidden");
    }

    mapEngine.setView(target.lat, target.lon, target.zoom || 11, {
      lat: target.lat,
      lon: target.lon,
      label: target.shortLabel || target.title,
    });

    syncMapFavoriteButton();

    if (shouldScroll && !isInFullscreen()) {
      els.mapSection.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }

  function selectCity(city) {
    state.selectedCityId = city.osm_id;
    syncCityDropdownSelection();
    renderBubbles();
    els.searchResultsBar.classList.add("hidden");
    els.searchStatus.classList.add("hidden");

    const localPart =
      city.local_name && city.local_name !== city.name ? `${city.local_name}` : "";
    const subtitleParts = [localPart, city.country, `OSM Node #${city.osm_id}`].filter(Boolean);

    activateMapView({
      title: city.name,
      shortLabel: city.name,
      localName: city.local_name || city.name,
      country: city.country || "",
      subtitle: subtitleParts.join(" • "),
      lat: city.lat,
      lon: city.lon,
      zoom: 11,
      population: city.population,
      rank: city.rank,
      scope: state.scope,
      osmId: city.osm_id,
    });
  }

  // ------------------------------------------------------------------------
  // Search & Direct Lat/Lon Navigation
  // ------------------------------------------------------------------------
  function setSearchStatus(message, isError = false) {
    if (!message) {
      els.searchStatus.classList.add("hidden");
      return;
    }
    els.searchStatus.textContent = message;
    els.searchStatus.classList.toggle("error", isError);
    els.searchStatus.classList.remove("hidden");
  }

  async function handleSearchSubmit(event) {
    event.preventDefault();
    els.searchResultsBar.classList.add("hidden");
    els.searchResultsBar.innerHTML = "";

    let rawQuery = "";
    if (state.inputMode === "coords") {
      const latText = els.latInput.value.trim();
      const lonText = els.lonInput.value.trim();
      if (!latText || !lonText) {
        setSearchStatus("Please enter both Latitude (-90 to 90) and Longitude (-180 to 180).", true);
        return;
      }
      rawQuery = `${latText}, ${lonText}`;
      const parsed = parseLatLonClient(rawQuery);
      if (!parsed) {
        setSearchStatus("Invalid coordinates. Latitude must be -90..90 and Longitude -180..180.", true);
        return;
      }
      await navigateDirectCoordinates(parsed.lat, parsed.lon);
      return;
    }

    rawQuery = els.searchInput.value.trim();
    if (!rawQuery) {
      setSearchStatus("Enter a location name or latitude, longitude to navigate.", true);
      return;
    }

    // Fast path: direct latitude/longitude navigation
    const directCoords = parseLatLonClient(rawQuery);
    if (directCoords) {
      await navigateDirectCoordinates(directCoords.lat, directCoords.lon);
      return;
    }

    // Location name search via Python -> OSM Nominatim API
    els.goBtn.disabled = true;
    setSearchStatus(`Searching OpenStreetMap Nominatim for "${rawQuery}"…`);

    try {
      const resp = await fetch(`/api/search?q=${encodeURIComponent(rawQuery)}`);
      const data = await resp.json();

      if (data.mode === "error") {
        setSearchStatus(data.error || "Search failed.", true);
        return;
      }

      const results = data.results || [];
      if (!results.length) {
        setSearchStatus(`No OpenStreetMap results found for "${rawQuery}". Try a broader name or lat, lon.`, true);
        return;
      }

      state.selectedCityId = null;
      syncCityDropdownSelection();
      renderBubbles();

      const primary = results[0];
      setSearchStatus(`Navigated to ${primary.name} via OpenStreetMap Nominatim.`);
      activateSearchResult(primary);

      if (results.length > 1) {
        renderSearchMatches(results, 0);
      }
    } catch (err) {
      setSearchStatus(`Search request failed: ${err.message}`, true);
    } finally {
      els.goBtn.disabled = false;
    }
  }

  async function navigateDirectCoordinates(lat, lon) {
    state.selectedCityId = null;
    syncCityDropdownSelection();
    renderBubbles();

    setSearchStatus(`Navigated directly to coordinates ${lat.toFixed(5)}, ${lon.toFixed(5)}. Resolving OSM location…`);
    activateMapView({
      title: `${lat.toFixed(5)}, ${lon.toFixed(5)}`,
      shortLabel: `${lat.toFixed(4)}, ${lon.toFixed(4)}`,
      localName: "",
      country: "",
      subtitle: "Direct Coordinate Navigation • OpenStreetMap",
      lat,
      lon,
      zoom: 13,
      scope: "coordinates",
    });

    // Asynchronously enrich with OSM Nominatim reverse geocoding
    try {
      const resp = await fetch(`/api/reverse?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}`);
      if (!resp.ok) return;
      const info = await resp.json();
      if (state.target && state.target.lat === lat && state.target.lon === lon) {
        const displayName = info.display_name || `${lat.toFixed(5)}, ${lon.toFixed(5)}`;
        const shortName = info.short_name || `${lat.toFixed(4)}, ${lon.toFixed(4)}`;
        state.target.title = shortName;
        state.target.shortLabel = shortName;
        state.target.country = displayName;
        state.target.subtitle = displayName;
        if (info.osm_id) state.target.osmId = info.osm_id;

        els.mapLocationTitle.textContent = shortName;
        els.overlayTitle.textContent = shortName;
        els.overlaySubtitle.textContent = displayName;
        els.markerLabel.textContent = shortName;
        syncMapFavoriteButton();
        setSearchStatus(`Coordinates ${lat.toFixed(5)}, ${lon.toFixed(5)} — ${displayName}`);
      }
    } catch {
      setSearchStatus(`Navigated directly to ${lat.toFixed(5)}, ${lon.toFixed(5)}.`);
    }
  }

  function activateSearchResult(item) {
    const shortName = item.short_name || item.name;
    activateMapView({
      title: shortName,
      shortLabel: shortName,
      localName: shortName,
      country: item.name || "",
      subtitle: item.name,
      lat: item.lat,
      lon: item.lon,
      zoom: item.zoom || 12,
      scope: "search",
      osmId: item.osm_id,
    });
  }

  function renderSearchMatches(results, activeIndex) {
    els.searchResultsBar.innerHTML = "";
    results.forEach((item, index) => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "result-chip" + (index === activeIndex ? " active" : "");
      chip.title = item.name;
      chip.textContent = item.name;
      chip.addEventListener("click", () => {
        activateSearchResult(item);
        renderSearchMatches(results, index);
        setSearchStatus(`Navigated to ${item.name}`);
      });
      els.searchResultsBar.appendChild(chip);
    });
    els.searchResultsBar.classList.remove("hidden");
  }

  function setInputMode(mode) {
    state.inputMode = mode;
    const isUnified = mode === "unified";
    els.modeUnifiedBtn.classList.toggle("active", isUnified);
    els.modeUnifiedBtn.setAttribute("aria-selected", String(isUnified));
    els.modeCoordBtn.classList.toggle("active", !isUnified);
    els.modeCoordBtn.setAttribute("aria-selected", String(!isUnified));
    els.unifiedInputWrap.classList.toggle("hidden", !isUnified);
    els.coordInputsWrap.classList.toggle("hidden", isUnified);
    updateSearchModeHint();
    if (isUnified) {
      els.searchInput.focus();
    } else {
      els.latInput.focus();
    }
  }

  function updateSearchModeHint() {
    if (state.inputMode === "coords") {
      els.searchModeHint.textContent = "Direct Lat / Lon Mode";
      els.searchModeHint.classList.add("coord-detected");
      return;
    }
    const text = els.searchInput.value.trim();
    els.clearSearchBtn.classList.toggle("hidden", !text);
    const coords = parseLatLonClient(text);
    if (coords) {
      els.searchModeHint.textContent = `Coordinates Detected (${coords.lat.toFixed(3)}, ${coords.lon.toFixed(3)})`;
      els.searchModeHint.classList.add("coord-detected");
    } else if (text) {
      els.searchModeHint.textContent = "OSM Location Search";
      els.searchModeHint.classList.remove("coord-detected");
    } else {
      els.searchModeHint.textContent = "Location or Lat, Lon";
      els.searchModeHint.classList.remove("coord-detected");
    }
  }

  // ------------------------------------------------------------------------
  // Full-Screen Map Mode (Native Fullscreen API + CSS Fullscreen Fallback)
  // ------------------------------------------------------------------------
  function isInFullscreen() {
    return Boolean(document.fullscreenElement === els.mapSection || state.isCssFullscreen);
  }

  function syncFullscreenUi() {
    const active = isInFullscreen();
    els.mapSection.classList.toggle("is-fullscreen", state.isCssFullscreen);
    els.fullscreenBtnText.textContent = active ? "Exit Full Screen" : "Full Screen";
    els.fsExpandIcon.classList.toggle("hidden", active);
    els.fsExitIcon.classList.toggle("hidden", !active);
    document.body.style.overflow = state.isCssFullscreen ? "hidden" : "";
    if (state.mapActive) {
      requestAnimationFrame(() => mapEngine.render());
    }
  }

  async function toggleFullscreen() {
    if (!state.mapActive && state.cities.length) {
      // If user clicks Full Screen before selecting a city, open the #1 city automatically
      selectCity(state.cities[0]);
    }

    if (document.fullscreenElement === els.mapSection) {
      try {
        await document.exitFullscreen();
      } catch {
        state.isCssFullscreen = false;
      }
      syncFullscreenUi();
      return;
    }

    if (state.isCssFullscreen) {
      state.isCssFullscreen = false;
      syncFullscreenUi();
      return;
    }

    if (els.mapSection.requestFullscreen) {
      try {
        await els.mapSection.requestFullscreen();
        syncFullscreenUi();
        return;
      } catch {
        // Fall back to full-viewport CSS fullscreen
      }
    }

    state.isCssFullscreen = true;
    syncFullscreenUi();
  }

  document.addEventListener("fullscreenchange", syncFullscreenUi);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && state.isCssFullscreen) {
      state.isCssFullscreen = false;
      syncFullscreenUi();
    }
  });

  // ------------------------------------------------------------------------
  // Favorites Management (localStorage persistence + CSV export)
  // ------------------------------------------------------------------------
  function buildFavoriteKey(item) {
    if (item && item.osmId) {
      return `osm:${item.osmId}`;
    }
    const lat = Number(item?.lat ?? 0).toFixed(4);
    const lon = Number(item?.lon ?? 0).toFixed(4);
    return `coord:${lat},${lon}`;
  }

  function loadFavoritesFromStorage() {
    try {
      const raw = window.localStorage.getItem(FAVORITES_STORAGE_KEY);
      if (!raw) {
        state.favorites = [];
        return;
      }
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) {
        state.favorites = [];
        return;
      }
      state.favorites = parsed
        .filter(
          (f) =>
            f &&
            typeof f.name === "string" &&
            typeof f.lat === "number" &&
            typeof f.lon === "number" &&
            Number.isFinite(f.lat) &&
            Number.isFinite(f.lon)
        )
        .map((f) => ({
          key: typeof f.key === "string" && f.key ? f.key : buildFavoriteKey(f),
          name: f.name,
          localName: typeof f.localName === "string" ? f.localName : "",
          country: typeof f.country === "string" ? f.country : "",
          population: typeof f.population === "number" && f.population > 0 ? f.population : null,
          rank: typeof f.rank === "number" && f.rank > 0 ? f.rank : null,
          scope: typeof f.scope === "string" ? f.scope : "world",
          lat: f.lat,
          lon: f.lon,
          zoom: typeof f.zoom === "number" ? f.zoom : 11,
          osmId: f.osmId ?? null,
          subtitle: typeof f.subtitle === "string" ? f.subtitle : "",
          savedAt: typeof f.savedAt === "string" ? f.savedAt : new Date().toISOString(),
        }));
    } catch {
      state.favorites = [];
    }
  }

  function saveFavoritesToStorage() {
    try {
      window.localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(state.favorites));
    } catch {
      // Ignore storage quota or private browsing errors gracefully
    }
  }

  function isTargetFavorited(target) {
    if (!target) return false;
    const key = buildFavoriteKey(target);
    return state.favorites.some((f) => f.key === key);
  }

  function syncMapFavoriteButton() {
    const favored = isTargetFavorited(state.target);
    els.mapFavoriteBtn.classList.toggle("is-favorited", favored);
    els.mapFavoriteBtn.setAttribute("aria-pressed", String(favored));
    els.mapFavoriteBtn.title = favored ? "Remove from Favorites" : "Add to Favorites";
    els.mapFavoriteBtn.setAttribute(
      "aria-label",
      favored ? "Remove city from favorites" : "Add city to favorites"
    );
  }

  function toggleCurrentFavorite() {
    if (!state.target) return;
    const key = buildFavoriteKey(state.target);
    const existingIdx = state.favorites.findIndex((f) => f.key === key);

    if (existingIdx >= 0) {
      state.favorites.splice(existingIdx, 1);
    } else {
      state.favorites.unshift({
        key,
        name: state.target.title || "Selected Location",
        localName: state.target.localName || "",
        country: state.target.country || "",
        population: state.target.population || null,
        rank: state.target.rank || null,
        scope: state.target.scope || "search",
        lat: Number(state.target.lat),
        lon: Number(state.target.lon),
        zoom: state.target.zoom || 11,
        osmId: state.target.osmId ?? null,
        subtitle: state.target.subtitle || "",
        savedAt: new Date().toISOString(),
      });
    }

    saveFavoritesToStorage();
    syncMapFavoriteButton();
    renderFavorites();
  }

  function removeFavoriteByKey(key) {
    state.favorites = state.favorites.filter((f) => f.key !== key);
    saveFavoritesToStorage();
    syncMapFavoriteButton();
    renderFavorites();
  }

  function clearAllFavorites() {
    state.favorites = [];
    saveFavoritesToStorage();
    syncMapFavoriteButton();
    renderFavorites();
  }

  function scopeDisplayLabel(scope) {
    if (scope === "us") return "US";
    if (scope === "world") return "World";
    if (scope === "coordinates") return "Coords";
    return "Search";
  }

  function renderFavorites() {
    const count = state.favorites.length;
    els.favoritesLinkCount.textContent = String(count);
    els.favoritesCountTitle.textContent = `(${count})`;
    els.showFavoritesLink.classList.toggle("has-items", count > 0);
    els.exportFavoritesBtn.disabled = count === 0;
    els.clearFavoritesBtn.classList.toggle("hidden", count === 0);

    if (count === 0) {
      els.favoritesEmpty.classList.remove("hidden");
      els.favoritesList.classList.add("hidden");
      els.favoritesList.innerHTML = "";
      return;
    }

    els.favoritesEmpty.classList.add("hidden");
    els.favoritesList.classList.remove("hidden");
    els.favoritesList.innerHTML = "";

    const fragment = document.createDocumentFragment();
    for (const fav of state.favorites) {
      const card = document.createElement("article");
      card.className = "fav-card";

      const localSuffix =
        fav.localName && fav.localName !== fav.name ? ` (${fav.localName})` : "";
      const regionText = fav.country || fav.subtitle || "OpenStreetMap Location";
      const popHtml = fav.population
        ? `<span>Pop: <strong>${formatPopFull(fav.population)}</strong></span>`
        : "";
      const rankHtml = fav.rank ? `<span>Rank: <strong>#${fav.rank}</strong></span>` : "";

      card.innerHTML = `
        <div class="fav-card-top">
          <div class="fav-card-title-wrap">
            <h3 class="fav-card-name">
              <span>${escapeHtml(fav.name)}${escapeHtml(localSuffix)}</span>
              <span class="fav-scope-badge">${escapeHtml(scopeDisplayLabel(fav.scope))}</span>
            </h3>
            <div class="fav-card-region" title="${escapeHtml(regionText)}">${escapeHtml(regionText)}</div>
          </div>
        </div>
        <div class="fav-card-meta">
          ${popHtml}
          ${rankHtml}
          <span>Coords: <strong>${fav.lat.toFixed(5)}, ${fav.lon.toFixed(5)}</strong></span>
        </div>
        <div class="fav-card-actions">
          <button type="button" class="fav-view-btn">View on Map</button>
          <button type="button" class="fav-remove-btn" aria-label="Remove ${escapeHtml(fav.name)} from favorites">Remove</button>
        </div>
      `;

      card.querySelector(".fav-view-btn").addEventListener("click", () => {
        state.selectedCityId = fav.osmId || null;
        syncCityDropdownSelection();
        renderBubbles();
        activateMapView({
          title: fav.name,
          shortLabel: fav.name,
          localName: fav.localName,
          country: fav.country,
          subtitle: fav.subtitle || [fav.country, fav.osmId ? `OSM Node #${fav.osmId}` : ""].filter(Boolean).join(" • "),
          lat: fav.lat,
          lon: fav.lon,
          zoom: fav.zoom || 11,
          population: fav.population,
          rank: fav.rank,
          scope: fav.scope,
          osmId: fav.osmId,
        });
      });

      card.querySelector(".fav-remove-btn").addEventListener("click", () => {
        removeFavoriteByKey(fav.key);
      });

      fragment.appendChild(card);
    }

    els.favoritesList.appendChild(fragment);
  }

  function csvCell(value) {
    const str = value === null || value === undefined ? "" : String(value);
    if (/[",\r\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  }

  function exportFavoritesCsv() {
    if (!state.favorites.length) return;
    const headers = [
      "name",
      "local_name",
      "country_region",
      "population",
      "scope",
      "rank",
      "latitude",
      "longitude",
      "osm_id",
      "saved_at",
    ];
    const rows = [headers.join(",")];
    for (const fav of state.favorites) {
      rows.push(
        [
          fav.name,
          fav.localName || "",
          fav.country || fav.subtitle || "",
          fav.population ?? "",
          fav.scope || "",
          fav.rank ?? "",
          fav.lat.toFixed(6),
          fav.lon.toFixed(6),
          fav.osmId ?? "",
          fav.savedAt || "",
        ]
          .map(csvCell)
          .join(",")
      );
    }

    const csvContent = rows.join("\r\n") + "\r\n";
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const dateStamp = new Date().toISOString().slice(0, 10);
    const link = document.createElement("a");
    link.href = url;
    link.download = `osmCities_favorites_${dateStamp}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function scrollToFavorites(event) {
    if (event) event.preventDefault();
    if (isInFullscreen()) {
      toggleFullscreen();
    }
    els.favoritesSection.scrollIntoView({ behavior: "smooth", block: "start" });
    els.favoritesSection.classList.remove("pulse-highlight");
    void els.favoritesSection.offsetWidth;
    els.favoritesSection.classList.add("pulse-highlight");
    setTimeout(() => els.favoritesSection.classList.remove("pulse-highlight"), 1200);
  }

  // ------------------------------------------------------------------------
  // Event Wiring
  // ------------------------------------------------------------------------
  els.searchForm.addEventListener("submit", handleSearchSubmit);
  els.searchInput.addEventListener("input", updateSearchModeHint);
  els.clearSearchBtn.addEventListener("click", () => {
    els.searchInput.value = "";
    updateSearchModeHint();
    setSearchStatus("");
    els.searchResultsBar.classList.add("hidden");
    els.searchInput.focus();
  });

  els.modeUnifiedBtn.addEventListener("click", () => setInputMode("unified"));
  els.modeCoordBtn.addEventListener("click", () => setInputMode("coords"));

  els.btnScopeWorld.addEventListener("click", () => loadCities(state.limit, false, "world"));
  els.btnScopeUS.addEventListener("click", () => loadCities(state.limit, false, "us"));
  els.btnTop25.addEventListener("click", () => loadCities(25, false, state.scope));
  els.btnTop50.addEventListener("click", () => loadCities(50, false, state.scope));
  if (els.btnTop100) {
    els.btnTop100.addEventListener("click", () => loadCities(100, false, state.scope));
  }
  if (els.btnTop200) {
    els.btnTop200.addEventListener("click", () => loadCities(200, false, state.scope));
  }
  els.showFavoritesLink.addEventListener("click", scrollToFavorites);
  if (els.toggleBubblesBtn) {
    els.toggleBubblesBtn.addEventListener("click", () => {
      setBubblesVisible(!state.bubblesVisible);
    });
  }
  els.refreshCitiesBtn.addEventListener("click", () => loadCities(state.limit, true, state.scope));
  els.cityDropdownSelect.addEventListener("change", () => {
    const selectedVal = els.cityDropdownSelect.value;
    if (!selectedVal) return;
    const city = state.cities.find((c) => String(c.osm_id) === selectedVal);
    if (city) {
      selectCity(city);
    }
  });

  els.mapFavoriteBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    toggleCurrentFavorite();
  });
  els.exportFavoritesBtn.addEventListener("click", exportFavoritesCsv);
  els.clearFavoritesBtn.addEventListener("click", clearAllFavorites);

  function setMapStyle(mode) {
    const allowed = new Set(["standard", "neon", "satellite", "hybrid"]);
    const nextMode = allowed.has(mode) ? mode : "standard";
    state.mapStyle = nextMode;

    els.mapViewport.classList.toggle("style-neon", nextMode === "neon");
    els.styleStandardBtn.classList.toggle("active", nextMode === "standard");
    els.styleNeonBtn.classList.toggle("active", nextMode === "neon");
    if (els.styleSatelliteBtn) {
      els.styleSatelliteBtn.classList.toggle("active", nextMode === "satellite");
    }
    if (els.styleHybridBtn) {
      els.styleHybridBtn.classList.toggle("active", nextMode === "hybrid");
    }

    if (els.mapCreditBadge && els.mapCreditText) {
      if (nextMode === "satellite") {
        els.mapCreditBadge.textContent = "SAT";
        els.mapCreditText.innerHTML =
          'Imagery &copy; <a href="https://www.esri.com/" target="_blank" rel="noopener noreferrer">Esri</a>, Maxar, Earthstar Geographics';
      } else if (nextMode === "hybrid") {
        els.mapCreditBadge.textContent = "HYB";
        els.mapCreditText.innerHTML =
          'Imagery &amp; labels &copy; <a href="https://www.esri.com/" target="_blank" rel="noopener noreferrer">Esri</a>, Maxar, Earthstar Geographics';
      } else {
        els.mapCreditBadge.textContent = "OSM";
        els.mapCreditText.innerHTML =
          'Map data &amp; tiles &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap contributors</a>';
      }
    }

    mapEngine.setLayerMode(nextMode);
  }

  els.styleStandardBtn.addEventListener("click", () => setMapStyle("standard"));
  els.styleNeonBtn.addEventListener("click", () => setMapStyle("neon"));
  if (els.styleSatelliteBtn) {
    els.styleSatelliteBtn.addEventListener("click", () => setMapStyle("satellite"));
  }
  if (els.styleHybridBtn) {
    els.styleHybridBtn.addEventListener("click", () => setMapStyle("hybrid"));
  }

  els.recenterBtn.addEventListener("click", () => {
    if (!state.target) return;
    mapEngine.setView(state.target.lat, state.target.lon, state.target.zoom || 11, {
      lat: state.target.lat,
      lon: state.target.lon,
      label: state.target.shortLabel || state.target.title,
    });
  });

  els.fullscreenBtn.addEventListener("click", toggleFullscreen);
  els.overlayFsBtn.addEventListener("click", toggleFullscreen);
  els.zoomInBtn.addEventListener("click", () => mapEngine.zoomBy(1));
  els.zoomOutBtn.addEventListener("click", () => mapEngine.zoomBy(-1));

  // Re-layout bubbles & map on viewport resize
  let resizeTimer = null;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (state.cities.length && state.bubblesVisible) renderBubbles();
      if (state.mapActive) mapEngine.render();
    }, 100);
  });

  // Boot: default bubbles hidden, restore saved favorites from localStorage & load top 25 cities
  setBubblesVisible(false);
  loadFavoritesFromStorage();
  renderFavorites();
  loadCities(25, false);
})();
