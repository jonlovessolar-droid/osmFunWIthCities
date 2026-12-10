import {
  AfterViewInit,
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
  ViewChild,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { MapStyle, MapTarget } from '../../models/osm.models';
import { formatPopFull } from '../../utils/geo-utils';

interface PinInfo {
  lat: number;
  lon: number;
  label: string;
}

@Component({
  selector: 'app-map-viewer',
  standalone: true,
  imports: [CommonModule],
  template: `
    <section
      #mapSectionEl
      id="mapSection"
      class="map-panel glass-panel"
      [class.is-fullscreen]="isCssFullscreen()"
      aria-label="OpenStreetMap interactive tile viewer"
    >
      <div class="map-toolbar">
        <div class="map-title-group">
          <span class="section-eyebrow">OPENSTREETMAP TILE VIEWER</span>
          <h2 id="mapLocationTitle" class="panel-title">
            {{ target ? target.title : 'Select a city bubble or search above' }}
          </h2>
        </div>

        <div class="map-actions">
          <div class="segmented-control compact" role="group" aria-label="Map tile visual style">
            <button
              type="button"
              id="styleStandardBtn"
              class="seg-btn"
              [class.active]="mapStyle() === 'standard'"
              data-style="standard"
              (click)="setMapStyle('standard')"
            >Classic OSM</button>
            <button
              type="button"
              id="styleNeonBtn"
              class="seg-btn"
              [class.active]="mapStyle() === 'neon'"
              data-style="neon"
              (click)="setMapStyle('neon')"
            >Neon Night</button>
            <button
              type="button"
              id="styleSatelliteBtn"
              class="seg-btn"
              [class.active]="mapStyle() === 'satellite'"
              data-style="satellite"
              (click)="setMapStyle('satellite')"
            >Satellite</button>
            <button
              type="button"
              id="styleHybridBtn"
              class="seg-btn"
              [class.active]="mapStyle() === 'hybrid'"
              data-style="hybrid"
              (click)="setMapStyle('hybrid')"
            >Hybrid</button>
          </div>

          <button
            type="button"
            id="recenterBtn"
            class="ghost-btn"
            [disabled]="!target"
            title="Recenter map on selected location"
            (click)="recenter()"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <circle cx="12" cy="12" r="3"></circle>
              <path d="M12 2v4M12 18v4M2 12h4M18 12h4"></path>
            </svg>
            <span>Recenter</span>
          </button>

          <button
            type="button"
            id="fullscreenBtn"
            class="neon-outline-btn"
            title="Toggle Full-Screen Map (F)"
            (click)="toggleFullscreen()"
          >
            <svg
              id="fsExpandIcon"
              [class.hidden]="isFullscreenActive()"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              aria-hidden="true"
            >
              <polyline points="15 3 21 3 21 9"></polyline>
              <polyline points="9 21 3 21 3 15"></polyline>
              <line x1="21" y1="3" x2="14" y2="10"></line>
              <line x1="3" y1="21" x2="10" y2="14"></line>
            </svg>
            <svg
              id="fsExitIcon"
              [class.hidden]="!isFullscreenActive()"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              aria-hidden="true"
            >
              <polyline points="4 14 10 14 10 20"></polyline>
              <polyline points="20 10 14 10 14 4"></polyline>
              <line x1="14" y1="10" x2="21" y2="3"></line>
              <line x1="3" y1="21" x2="10" y2="14"></line>
            </svg>
            <span id="fullscreenBtnText">{{ isFullscreenActive() ? 'Exit Full Screen' : 'Full Screen' }}</span>
          </button>
        </div>
      </div>

      <!-- Empty / Ready State before first selection -->
      <div id="mapPlaceholder" class="map-placeholder" [class.hidden]="!!target">
        <div class="placeholder-radar" aria-hidden="true">
          <span class="radar-ring r1"></span>
          <span class="radar-ring r2"></span>
          <span class="radar-ring r3"></span>
          <span class="radar-dot"></span>
        </div>
        <h3>Ready to Render OpenStreetMap Tiles</h3>
        <p>Click any neon city bubble above, or enter a location name or coordinates and press <strong>GO</strong>.</p>
      </div>

      <!-- Active Slippy Map Viewport -->
      <div
        #mapViewportEl
        id="mapViewport"
        class="map-viewport"
        [class.hidden]="!target"
        [class.style-neon]="mapStyle() === 'neon'"
        tabindex="0"
        aria-label="Interactive OpenStreetMap canvas"
      >
        <div #tileLayerEl id="tileLayer" class="tile-layer"></div>
        <div
          #overlayTileLayerEl
          id="overlayTileLayer"
          class="tile-layer overlay-tile-layer"
          [class.hidden]="mapStyle() !== 'hybrid'"
          aria-hidden="true"
        ></div>

        <!-- Target Marker -->
        <div #mapMarkerEl id="mapMarker" class="map-marker hidden" aria-hidden="true">
          <span class="marker-pulse"></span>
          <span class="marker-core"></span>
          <span #markerLabelEl id="markerLabel" class="marker-label">{{ target?.shortLabel || target?.title || '' }}</span>
        </div>

        <!-- Top-Left Location Info HUD Overlay -->
        <div id="mapInfoOverlay" class="map-overlay map-info-overlay">
          <div class="overlay-header-row">
            <span id="overlayRankBadge" class="rank-chip" [class.hidden]="!target?.rank">#{{ target?.rank }}</span>
            <strong id="overlayTitle">{{ target?.title || '—' }}</strong>
            <button
              type="button"
              id="mapFavoriteBtn"
              class="fav-star-btn"
              [class.is-favorited]="isFavorited"
              [attr.aria-pressed]="isFavorited ? 'true' : 'false'"
              [attr.aria-label]="isFavorited ? 'Remove city from favorites' : 'Add city to favorites'"
              [title]="isFavorited ? 'Remove from Favorites' : 'Add to Favorites'"
              (click)="onFavoriteClick($event)"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon>
              </svg>
            </button>
          </div>
          <div id="overlaySubtitle" class="overlay-subtitle">{{ target?.subtitle || '' }}</div>
          <div class="overlay-stats">
            <span id="overlayCoords">
              {{ target ? target.lat.toFixed(5) + ', ' + target.lon.toFixed(5) : '0.00000, 0.00000' }}
            </span>
            <span class="dot-sep">•</span>
            <span id="overlayZoom">Zoom {{ currentZoom() }}</span>
            <span id="overlayPopWrap" [class.hidden]="!target?.population">
              <span class="dot-sep">•</span>
              <span id="overlayPop">{{ target?.population ? 'Pop ' + formatPopFull(target?.population) : '' }}</span>
            </span>
          </div>
        </div>

        <!-- Top-Right Zoom & Fullscreen Controls -->
        <div class="map-controls-stack">
          <button type="button" id="zoomInBtn" class="map-ctrl-btn" title="Zoom in (+)" aria-label="Zoom in" (click)="zoomBy(1)">+</button>
          <button type="button" id="zoomOutBtn" class="map-ctrl-btn" title="Zoom out (-)" aria-label="Zoom out" (click)="zoomBy(-1)">&minus;</button>
          <button type="button" id="overlayFsBtn" class="map-ctrl-btn" title="Toggle Full Screen (F)" aria-label="Toggle Full Screen" (click)="toggleFullscreen()">&#x26F6;</button>
        </div>

        <!-- Bottom-Left Live Cursor Coordinates -->
        <div id="cursorCoordsOverlay" class="map-overlay map-cursor-overlay">
          Cursor: <span #cursorCoordsEl id="cursorCoordsText">—</span>
        </div>

        <!-- Bottom-Right Mandatory Map Attribution Credit Overlay -->
        <div class="map-overlay osm-credit-overlay" role="contentinfo" aria-label="Map data attribution">
          <span id="mapCreditBadge" class="osm-credit-badge">
            {{ mapStyle() === 'satellite' ? 'SAT' : mapStyle() === 'hybrid' ? 'HYB' : 'OSM' }}
          </span>
          <span id="mapCreditText">
            @if (mapStyle() === 'satellite') {
              Imagery &copy; <a href="https://www.esri.com/" target="_blank" rel="noopener noreferrer">Esri</a>, Maxar, Earthstar Geographics
            } @else if (mapStyle() === 'hybrid') {
              Imagery &amp; labels &copy; <a href="https://www.esri.com/" target="_blank" rel="noopener noreferrer">Esri</a>, Maxar, Earthstar Geographics
            } @else {
              Map data &amp; tiles &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap contributors</a>
            }
          </span>
          <span class="dot-sep">•</span>
          <a #openInOsmLinkEl id="openInOsmLink" href="https://www.openstreetmap.org/" target="_blank" rel="noopener noreferrer">View on OSM ↗</a>
        </div>
      </div>
    </section>
  `,
})
export class MapViewerComponent implements OnChanges, AfterViewInit, OnDestroy {
  @Input() target: MapTarget | null = null;
  @Input() targetVersion = 0;
  @Input() isFavorited = false;

  @Output() favoriteToggled = new EventEmitter<void>();
  @Output() autoSelectFirstRequested = new EventEmitter<void>();

  @ViewChild('mapSectionEl') mapSectionEl?: ElementRef<HTMLElement>;
  @ViewChild('mapViewportEl') mapViewportEl?: ElementRef<HTMLDivElement>;
  @ViewChild('tileLayerEl') tileLayerEl?: ElementRef<HTMLDivElement>;
  @ViewChild('overlayTileLayerEl') overlayTileLayerEl?: ElementRef<HTMLDivElement>;
  @ViewChild('mapMarkerEl') mapMarkerEl?: ElementRef<HTMLDivElement>;
  @ViewChild('cursorCoordsEl') cursorCoordsEl?: ElementRef<HTMLSpanElement>;
  @ViewChild('openInOsmLinkEl') openInOsmLinkEl?: ElementRef<HTMLAnchorElement>;

  readonly mapStyle = signal<MapStyle>('standard');
  readonly currentZoom = signal(11);
  readonly isCssFullscreen = signal(false);
  readonly isNativeFullscreen = signal(false);

  readonly formatPopFull = formatPopFull;

  // Slippy map state
  private lat = 35.682194;
  private lon = 139.762221;
  private zoom = 11;
  private readonly minZoom = 2;
  private readonly maxZoom = 18;
  private pin: PinInfo | null = null;
  private baseLayer: 'osm' | 'satellite' = 'osm';
  private showHybridOverlay = false;

  private readonly tiles = new Map<string, HTMLImageElement>();
  private readonly overlayTiles = new Map<string, HTMLImageElement>();
  private isDragging = false;
  private dragStart: { clientX: number; clientY: number; worldX: number; worldY: number } | null = null;
  private wheelCooldown = 0;
  private resizeTimer: ReturnType<typeof setTimeout> | null = null;
  private viewReady = false;
  private cleanupListeners: Array<() => void> = [];

  isFullscreenActive(): boolean {
    return this.isNativeFullscreen() || this.isCssFullscreen();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if ((changes['target'] || changes['targetVersion']) && this.target && this.viewReady) {
      const shouldPan =
        !changes['target'] ||
        !changes['target'].previousValue ||
        changes['target'].previousValue.lat !== this.target.lat ||
        changes['target'].previousValue.lon !== this.target.lon ||
        changes['targetVersion'];

      if (shouldPan) {
        setTimeout(() => {
          if (!this.target) return;
          this.setView(this.target.lat, this.target.lon, this.target.zoom || 11, {
            lat: this.target.lat,
            lon: this.target.lon,
            label: this.target.shortLabel || this.target.title,
          });
          if (!this.isFullscreenActive()) {
            this.mapSectionEl?.nativeElement.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          }
        });
      }
    }
  }

  ngAfterViewInit(): void {
    this.viewReady = true;
    this.bindViewportEvents();
    if (this.target) {
      setTimeout(() => {
        if (!this.target) return;
        this.setView(this.target.lat, this.target.lon, this.target.zoom || 11, {
          lat: this.target.lat,
          lon: this.target.lon,
          label: this.target.shortLabel || this.target.title,
        });
      });
    }
  }

  ngOnDestroy(): void {
    for (const fn of this.cleanupListeners) fn();
    this.cleanupListeners = [];
    if (this.resizeTimer) clearTimeout(this.resizeTimer);
    document.body.style.overflow = '';
  }

  @HostListener('document:fullscreenchange')
  onFullscreenChange(): void {
    const active = document.fullscreenElement === this.mapSectionEl?.nativeElement;
    this.isNativeFullscreen.set(active);
    this.syncFullscreenLayout();
  }

  @HostListener('document:keydown', ['$event'])
  onDocumentKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape' && this.isCssFullscreen()) {
      this.isCssFullscreen.set(false);
      this.syncFullscreenLayout();
    }
  }

  @HostListener('window:resize')
  onWindowResize(): void {
    if (!this.target) return;
    if (this.resizeTimer) clearTimeout(this.resizeTimer);
    this.resizeTimer = setTimeout(() => this.renderMap(), 100);
  }

  setMapStyle(mode: MapStyle): void {
    this.mapStyle.set(mode);
    const nextBase: 'osm' | 'satellite' = mode === 'satellite' || mode === 'hybrid' ? 'satellite' : 'osm';
    const nextOverlay = mode === 'hybrid';

    if (this.baseLayer !== nextBase) {
      this.baseLayer = nextBase;
      for (const img of this.tiles.values()) img.remove();
      this.tiles.clear();
    }

    this.showHybridOverlay = nextOverlay;
    if (!nextOverlay) {
      for (const img of this.overlayTiles.values()) img.remove();
      this.overlayTiles.clear();
    }

    if (this.target) {
      this.renderMap();
    }
  }

  recenter(): void {
    if (!this.target) return;
    this.setView(this.target.lat, this.target.lon, this.target.zoom || 11, {
      lat: this.target.lat,
      lon: this.target.lon,
      label: this.target.shortLabel || this.target.title,
    });
  }

  onFavoriteClick(event: MouseEvent): void {
    event.stopPropagation();
    this.favoriteToggled.emit();
  }

  async exitFullscreenIfActive(): Promise<void> {
    if (!this.isFullscreenActive()) return;
    await this.toggleFullscreen();
  }

  async toggleFullscreen(): Promise<void> {
    if (!this.target) {
      this.autoSelectFirstRequested.emit();
    }

    const section = this.mapSectionEl?.nativeElement;
    if (section && document.fullscreenElement === section) {
      try {
        await document.exitFullscreen();
      } catch {
        this.isCssFullscreen.set(false);
      }
      this.isNativeFullscreen.set(false);
      this.syncFullscreenLayout();
      return;
    }

    if (this.isCssFullscreen()) {
      this.isCssFullscreen.set(false);
      this.syncFullscreenLayout();
      return;
    }

    if (section?.requestFullscreen) {
      try {
        await section.requestFullscreen();
        this.isNativeFullscreen.set(true);
        this.syncFullscreenLayout();
        return;
      } catch {
        // Fall back to CSS fullscreen
      }
    }

    this.isCssFullscreen.set(true);
    this.syncFullscreenLayout();
  }

  private syncFullscreenLayout(): void {
    document.body.style.overflow = this.isCssFullscreen() ? 'hidden' : '';
    if (this.target) {
      requestAnimationFrame(() => this.renderMap());
    }
  }

  // ------------------------------------------------------------------------
  // Slippy Map Projection & Rendering Engine
  // ------------------------------------------------------------------------
  private static clampLat(lat: number): number {
    return Math.max(-85.05112878, Math.min(85.05112878, lat));
  }

  private static wrapLon(lon: number): number {
    let l = (((lon + 180) % 360) + 360) % 360 - 180;
    if (l === -180 && lon > 0) l = 180;
    return l;
  }

  private static project(lat: number, lon: number, zoom: number): { x: number; y: number; worldSize: number } {
    const clampedLat = MapViewerComponent.clampLat(lat);
    const worldSize = 256 * Math.pow(2, zoom);
    const x = ((lon + 180) / 360) * worldSize;
    const latRad = (clampedLat * Math.PI) / 180;
    const y = ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * worldSize;
    return { x, y, worldSize };
  }

  private static unproject(x: number, y: number, zoom: number): { lat: number; lon: number } {
    const worldSize = 256 * Math.pow(2, zoom);
    const lon = MapViewerComponent.wrapLon((x / worldSize) * 360 - 180);
    const n = Math.PI - (2 * Math.PI * y) / worldSize;
    const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
    return { lat: MapViewerComponent.clampLat(lat), lon };
  }

  setView(lat: number, lon: number, zoom?: number, pinInfo: PinInfo | null = null): void {
    this.lat = MapViewerComponent.clampLat(lat);
    this.lon = MapViewerComponent.wrapLon(lon);
    if (typeof zoom === 'number') {
      this.zoom = Math.max(this.minZoom, Math.min(this.maxZoom, Math.round(zoom)));
      this.currentZoom.set(this.zoom);
    }
    if (pinInfo !== null) {
      this.pin = pinInfo;
    }
    this.renderMap();
  }

  zoomBy(delta: number, anchorX: number | null = null, anchorY: number | null = null): void {
    const nextZoom = Math.max(this.minZoom, Math.min(this.maxZoom, this.zoom + delta));
    if (nextZoom === this.zoom) return;

    const viewport = this.mapViewportEl?.nativeElement;
    if (viewport && anchorX !== null && anchorY !== null) {
      const rect = viewport.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const centerProj = MapViewerComponent.project(this.lat, this.lon, this.zoom);
        const anchorWorldX = centerProj.x + (anchorX - rect.width / 2);
        const anchorWorldY = centerProj.y + (anchorY - rect.height / 2);
        const anchorGeo = MapViewerComponent.unproject(anchorWorldX, anchorWorldY, this.zoom);

        const nextAnchorProj = MapViewerComponent.project(anchorGeo.lat, anchorGeo.lon, nextZoom);
        const nextCenterX = nextAnchorProj.x - (anchorX - rect.width / 2);
        const nextCenterY = nextAnchorProj.y - (anchorY - rect.height / 2);
        const nextCenter = MapViewerComponent.unproject(nextCenterX, nextCenterY, nextZoom);

        this.lat = nextCenter.lat;
        this.lon = nextCenter.lon;
      }
    }

    this.zoom = nextZoom;
    this.currentZoom.set(nextZoom);
    this.renderMap();
  }

  private tileUrlFor(layer: string, z: number, wrappedX: number, ty: number): string {
    if (layer === 'satellite') {
      return `/api/tiles/satellite/${z}/${wrappedX}/${ty}.jpg`;
    }
    if (layer === 'hybrid_labels') {
      return `/api/tiles/hybrid_labels/${z}/${wrappedX}/${ty}.png`;
    }
    return `/api/tiles/${z}/${wrappedX}/${ty}.png`;
  }

  private syncTileGrid(
    layerName: string,
    containerEl: HTMLElement,
    tileMap: Map<string, HTMLImageElement>,
    z: number,
    numTiles: number,
    center: { x: number; y: number },
    width: number,
    height: number,
    bounds: { minTileX: number; maxTileX: number; minTileY: number; maxTileY: number }
  ): void {
    const neededKeys = new Set<string>();

    for (let tx = bounds.minTileX; tx <= bounds.maxTileX; tx++) {
      const wrappedX = ((tx % numTiles) + numTiles) % numTiles;
      for (let ty = bounds.minTileY; ty <= bounds.maxTileY; ty++) {
        const key = `${layerName}/${z}/${tx}/${ty}`;
        neededKeys.add(key);

        const screenX = Math.round(tx * 256 - center.x + width / 2);
        const screenY = Math.round(ty * 256 - center.y + height / 2);

        let img = tileMap.get(key);
        if (!img) {
          img = document.createElement('img');
          img.className = 'map-tile';
          img.alt = '';
          img.decoding = 'async';
          img.draggable = false;
          img.addEventListener('load', () => img!.classList.add('loaded'), { once: true });
          img.addEventListener('error', () => img!.classList.add('tile-error'), { once: true });
          img.src = this.tileUrlFor(layerName, z, wrappedX, ty);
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

  renderMap(): void {
    const viewport = this.mapViewportEl?.nativeElement;
    const tileLayer = this.tileLayerEl?.nativeElement;
    const overlayLayer = this.overlayTileLayerEl?.nativeElement;
    const marker = this.mapMarkerEl?.nativeElement;
    if (!viewport || !tileLayer || !marker) return;

    const width = viewport.clientWidth;
    const height = viewport.clientHeight;
    if (!width || !height) return;

    const z = this.zoom;
    const numTiles = Math.pow(2, z);
    const center = MapViewerComponent.project(this.lat, this.lon, z);

    const bounds = {
      minTileX: Math.floor((center.x - width / 2) / 256) - 1,
      maxTileX: Math.floor((center.x + width / 2) / 256) + 1,
      minTileY: Math.max(0, Math.floor((center.y - height / 2) / 256) - 1),
      maxTileY: Math.min(numTiles - 1, Math.floor((center.y + height / 2) / 256) + 1),
    };

    this.syncTileGrid(this.baseLayer, tileLayer, this.tiles, z, numTiles, center, width, height, bounds);

    if (this.showHybridOverlay && overlayLayer) {
      this.syncTileGrid(
        'hybrid_labels',
        overlayLayer,
        this.overlayTiles,
        z,
        numTiles,
        center,
        width,
        height,
        bounds
      );
    }

    if (this.pin) {
      const pinProj = MapViewerComponent.project(this.pin.lat, this.pin.lon, z);
      let dx = pinProj.x - center.x;
      if (dx > center.worldSize / 2) dx -= center.worldSize;
      if (dx < -center.worldSize / 2) dx += center.worldSize;
      const pinX = dx + width / 2;
      const pinY = pinProj.y - center.y + height / 2;
      marker.style.left = `${pinX}px`;
      marker.style.top = `${pinY}px`;
      marker.classList.remove('hidden');
    } else {
      marker.classList.add('hidden');
    }

    this.updateOsmLink();
  }

  private updateOsmLink(): void {
    const link = this.openInOsmLinkEl?.nativeElement;
    if (link) {
      link.href = `https://www.openstreetmap.org/#map=${this.zoom}/${this.lat.toFixed(5)}/${this.lon.toFixed(5)}`;
    }
  }

  private bindViewportEvents(): void {
    const viewport = this.mapViewportEl?.nativeElement;
    if (!viewport) return;

    const onPointerDown = (e: PointerEvent) => {
      const el = e.target as HTMLElement | null;
      if (el?.closest('.map-overlay') || el?.closest('.map-controls-stack')) return;
      this.isDragging = true;
      viewport.setPointerCapture(e.pointerId);
      const startProj = MapViewerComponent.project(this.lat, this.lon, this.zoom);
      this.dragStart = {
        clientX: e.clientX,
        clientY: e.clientY,
        worldX: startProj.x,
        worldY: startProj.y,
      };
    };

    const onPointerMove = (e: PointerEvent) => {
      const rect = viewport.getBoundingClientRect();
      const localX = e.clientX - rect.left;
      const localY = e.clientY - rect.top;

      if (this.isDragging && this.dragStart) {
        const dx = e.clientX - this.dragStart.clientX;
        const dy = e.clientY - this.dragStart.clientY;
        const worldSize = 256 * Math.pow(2, this.zoom);
        const nextX = this.dragStart.worldX - dx;
        const nextY = Math.max(0, Math.min(worldSize, this.dragStart.worldY - dy));
        const geo = MapViewerComponent.unproject(nextX, nextY, this.zoom);
        this.lat = geo.lat;
        this.lon = geo.lon;
        this.renderMap();
      }

      if (rect.width > 0 && rect.height > 0 && this.cursorCoordsEl?.nativeElement) {
        const center = MapViewerComponent.project(this.lat, this.lon, this.zoom);
        const cursorGeo = MapViewerComponent.unproject(
          center.x + (localX - rect.width / 2),
          center.y + (localY - rect.height / 2),
          this.zoom
        );
        this.cursorCoordsEl.nativeElement.textContent = `${cursorGeo.lat.toFixed(5)}, ${cursorGeo.lon.toFixed(5)}`;
      }
    };

    const endDrag = () => {
      this.isDragging = false;
      this.dragStart = null;
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const now = performance.now();
      if (now - this.wheelCooldown < 95) return;
      this.wheelCooldown = now;
      const rect = viewport.getBoundingClientRect();
      const delta = e.deltaY < 0 ? 1 : -1;
      this.zoomBy(delta, e.clientX - rect.left, e.clientY - rect.top);
    };

    const onDblClick = (e: MouseEvent) => {
      const el = e.target as HTMLElement | null;
      if (el?.closest('.map-overlay') || el?.closest('.map-controls-stack')) return;
      const rect = viewport.getBoundingClientRect();
      this.zoomBy(1, e.clientX - rect.left, e.clientY - rect.top);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        this.zoomBy(1);
      } else if (e.key === '-' || e.key === '_') {
        e.preventDefault();
        this.zoomBy(-1);
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        void this.toggleFullscreen();
      }
    };

    viewport.addEventListener('pointerdown', onPointerDown);
    viewport.addEventListener('pointermove', onPointerMove);
    viewport.addEventListener('pointerup', endDrag);
    viewport.addEventListener('pointercancel', endDrag);
    viewport.addEventListener('wheel', onWheel, { passive: false });
    viewport.addEventListener('dblclick', onDblClick);
    viewport.addEventListener('keydown', onKeyDown);

    this.cleanupListeners.push(
      () => viewport.removeEventListener('pointerdown', onPointerDown),
      () => viewport.removeEventListener('pointermove', onPointerMove),
      () => viewport.removeEventListener('pointerup', endDrag),
      () => viewport.removeEventListener('pointercancel', endDrag),
      () => viewport.removeEventListener('wheel', onWheel),
      () => viewport.removeEventListener('dblclick', onDblClick),
      () => viewport.removeEventListener('keydown', onKeyDown)
    );
  }
}
