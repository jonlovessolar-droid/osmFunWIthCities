import {
  Component,
  ElementRef,
  EventEmitter,
  Output,
  ViewChild,
  computed,
  inject,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { InputMode, MapTarget, SearchResultItem } from '../../models/osm.models';
import { OsmApiService } from '../../services/osm-api.service';
import { parseLatLonClient } from '../../utils/geo-utils';

@Component({
  selector: 'app-search-panel',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <section class="search-panel glass-panel" aria-label="Location and coordinate search">
      <div class="search-panel-top">
        <div class="search-label-group">
          <span class="section-eyebrow">DIRECT MAP NAVIGATION</span>
          <span
            id="searchModeHint"
            class="mode-badge"
            [class.coord-detected]="isCoordDetected()"
          >{{ searchModeHint() }}</span>
        </div>
        <div class="search-input-modes" role="tablist" aria-label="Search input style">
          <button
            type="button"
            id="modeUnifiedBtn"
            class="mini-tab"
            [class.active]="inputMode() === 'unified'"
            role="tab"
            [attr.aria-selected]="inputMode() === 'unified'"
            (click)="setInputMode('unified')"
          >
            Smart Search
          </button>
          <button
            type="button"
            id="modeCoordBtn"
            class="mini-tab"
            [class.active]="inputMode() === 'coords'"
            role="tab"
            [attr.aria-selected]="inputMode() === 'coords'"
            (click)="setInputMode('coords')"
          >
            Lat / Lon Fields
          </button>
        </div>
      </div>

      <form id="searchForm" class="search-form" autocomplete="off" (ngSubmit)="onSubmit()">
        <!-- Unified smart search input -->
        <div
          id="unifiedInputWrap"
          class="search-field-wrap"
          [class.hidden]="inputMode() !== 'unified'"
        >
          <svg class="search-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <circle cx="11" cy="11" r="7"></circle>
            <path d="M20 20l-3.5-3.5"></path>
          </svg>
          <input
            #searchInputEl
            id="searchInput"
            name="searchInput"
            type="text"
            class="neon-input"
            [ngModel]="searchText()"
            (ngModelChange)="searchText.set($event)"
            placeholder="Search a place (e.g. Reykjavik, Golden Gate Bridge) or enter Lat, Lon (e.g. 35.6762, 139.6503)"
            aria-label="Search by location name or latitude and longitude"
          />
          <button
            type="button"
            id="clearSearchBtn"
            class="clear-btn"
            [class.hidden]="!searchText().trim()"
            aria-label="Clear search"
            (click)="clearSearch()"
          >&times;</button>
        </div>

        <!-- Explicit Latitude / Longitude inputs -->
        <div
          id="coordInputsWrap"
          class="coord-inputs-wrap"
          [class.hidden]="inputMode() !== 'coords'"
        >
          <div class="coord-field">
            <label for="latInput">LAT</label>
            <input
              #latInputEl
              id="latInput"
              name="latInput"
              type="text"
              inputmode="decimal"
              class="neon-input"
              [ngModel]="latText()"
              (ngModelChange)="latText.set($event)"
              placeholder="e.g. 40.7128"
              aria-label="Latitude"
            />
          </div>
          <div class="coord-field">
            <label for="lonInput">LON</label>
            <input
              id="lonInput"
              name="lonInput"
              type="text"
              inputmode="decimal"
              class="neon-input"
              [ngModel]="lonText()"
              (ngModelChange)="lonText.set($event)"
              placeholder="e.g. -74.0060"
              aria-label="Longitude"
            />
          </div>
        </div>

        <button type="submit" id="goBtn" class="go-btn" [disabled]="searching()">
          <span class="go-btn-label">GO</span>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true">
            <path d="M5 12h14M13 5l7 7-7 7"></path>
          </svg>
        </button>
      </form>

      <div
        id="searchStatus"
        class="search-status"
        [class.hidden]="!statusMessage()"
        [class.error]="statusIsError()"
        role="status"
        aria-live="polite"
      >{{ statusMessage() }}</div>

      <div
        id="searchResultsBar"
        class="search-results-bar"
        [class.hidden]="searchResults().length <= 1"
        aria-label="Search matches"
      >
        @for (item of searchResults(); track $index) {
          <button
            type="button"
            class="result-chip"
            [class.active]="$index === activeResultIndex()"
            [title]="item.name"
            (click)="selectMatch(item, $index)"
          >
            {{ item.name }}
          </button>
        }
      </div>
    </section>
  `,
})
export class SearchPanelComponent {
  private readonly osmApi = inject(OsmApiService);

  @ViewChild('searchInputEl') searchInputEl?: ElementRef<HTMLInputElement>;
  @ViewChild('latInputEl') latInputEl?: ElementRef<HTMLInputElement>;

  @Output() targetSelected = new EventEmitter<MapTarget>();
  @Output() targetEnriched = new EventEmitter<{
    lat: number;
    lon: number;
    title: string;
    shortLabel: string;
    country: string;
    subtitle: string;
    osmId?: number | null;
  }>();

  readonly inputMode = signal<InputMode>('unified');
  readonly searchText = signal('');
  readonly latText = signal('');
  readonly lonText = signal('');
  readonly searching = signal(false);
  readonly statusMessage = signal('');
  readonly statusIsError = signal(false);
  readonly searchResults = signal<SearchResultItem[]>([]);
  readonly activeResultIndex = signal(0);

  readonly detectedCoords = computed(() => {
    if (this.inputMode() === 'coords') return null;
    return parseLatLonClient(this.searchText().trim());
  });

  readonly isCoordDetected = computed(() => {
    if (this.inputMode() === 'coords') return true;
    return this.detectedCoords() !== null;
  });

  readonly searchModeHint = computed(() => {
    if (this.inputMode() === 'coords') {
      return 'Direct Lat / Lon Mode';
    }
    const coords = this.detectedCoords();
    if (coords) {
      return `Coordinates Detected (${coords.lat.toFixed(3)}, ${coords.lon.toFixed(3)})`;
    }
    if (this.searchText().trim()) {
      return 'OSM Location Search';
    }
    return 'Location or Lat, Lon';
  });

  setInputMode(mode: InputMode): void {
    this.inputMode.set(mode);
    setTimeout(() => {
      if (mode === 'unified') {
        this.searchInputEl?.nativeElement.focus();
      } else {
        this.latInputEl?.nativeElement.focus();
      }
    });
  }

  clearSearch(): void {
    this.searchText.set('');
    this.clearFeedback();
    setTimeout(() => this.searchInputEl?.nativeElement.focus());
  }

  clearFeedback(): void {
    this.statusMessage.set('');
    this.statusIsError.set(false);
    this.searchResults.set([]);
    this.activeResultIndex.set(0);
  }

  private setStatus(message: string, isError = false): void {
    this.statusMessage.set(message);
    this.statusIsError.set(isError);
  }

  async onSubmit(): Promise<void> {
    this.searchResults.set([]);
    this.activeResultIndex.set(0);

    if (this.inputMode() === 'coords') {
      const latVal = this.latText().trim();
      const lonVal = this.lonText().trim();
      if (!latVal || !lonVal) {
        this.setStatus('Please enter both Latitude (-90 to 90) and Longitude (-180 to 180).', true);
        return;
      }
      const parsed = parseLatLonClient(`${latVal}, ${lonVal}`);
      if (!parsed) {
        this.setStatus('Invalid coordinates. Latitude must be -90..90 and Longitude -180..180.', true);
        return;
      }
      await this.navigateDirectCoordinates(parsed.lat, parsed.lon);
      return;
    }

    const rawQuery = this.searchText().trim();
    if (!rawQuery) {
      this.setStatus('Enter a location name or latitude, longitude to navigate.', true);
      return;
    }

    const directCoords = parseLatLonClient(rawQuery);
    if (directCoords) {
      await this.navigateDirectCoordinates(directCoords.lat, directCoords.lon);
      return;
    }

    this.searching.set(true);
    this.setStatus(`Searching OpenStreetMap Nominatim for "${rawQuery}"…`);

    try {
      const data = await firstValueFrom(this.osmApi.searchLocation(rawQuery));
      if (data.mode === 'error') {
        this.setStatus(data.error || 'Search failed.', true);
        return;
      }

      const results = data.results || [];
      if (!results.length) {
        this.setStatus(
          `No OpenStreetMap results found for "${rawQuery}". Try a broader name or lat, lon.`,
          true
        );
        return;
      }

      const primary = results[0];
      this.setStatus(`Navigated to ${primary.name} via OpenStreetMap Nominatim.`);
      this.searchResults.set(results);
      this.activeResultIndex.set(0);
      this.emitSearchResult(primary);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Network error';
      this.setStatus(`Search request failed: ${msg}`, true);
    } finally {
      this.searching.set(false);
    }
  }

  selectMatch(item: SearchResultItem, index: number): void {
    this.activeResultIndex.set(index);
    this.setStatus(`Navigated to ${item.name}`);
    this.emitSearchResult(item);
  }

  private emitSearchResult(item: SearchResultItem): void {
    const shortName = item.short_name || item.name;
    this.targetSelected.emit({
      title: shortName,
      shortLabel: shortName,
      localName: shortName,
      country: item.name || '',
      subtitle: item.name,
      lat: item.lat,
      lon: item.lon,
      zoom: item.zoom || 12,
      scope: 'search',
      osmId: item.osm_id ?? null,
    });
  }

  private async navigateDirectCoordinates(lat: number, lon: number): Promise<void> {
    this.setStatus(
      `Navigated directly to coordinates ${lat.toFixed(5)}, ${lon.toFixed(5)}. Resolving OSM location…`
    );

    this.targetSelected.emit({
      title: `${lat.toFixed(5)}, ${lon.toFixed(5)}`,
      shortLabel: `${lat.toFixed(4)}, ${lon.toFixed(4)}`,
      localName: '',
      country: '',
      subtitle: 'Direct Coordinate Navigation • OpenStreetMap',
      lat,
      lon,
      zoom: 13,
      scope: 'coordinates',
    });

    try {
      const info = await firstValueFrom(this.osmApi.reverseGeocode(lat, lon));
      const displayName = info.display_name || `${lat.toFixed(5)}, ${lon.toFixed(5)}`;
      const shortName = info.short_name || `${lat.toFixed(4)}, ${lon.toFixed(4)}`;

      this.targetEnriched.emit({
        lat,
        lon,
        title: shortName,
        shortLabel: shortName,
        country: displayName,
        subtitle: displayName,
        osmId: info.osm_id ?? null,
      });

      this.setStatus(`Coordinates ${lat.toFixed(5)}, ${lon.toFixed(5)} — ${displayName}`);
    } catch {
      this.setStatus(`Navigated directly to ${lat.toFixed(5)}, ${lon.toFixed(5)}.`);
    }
  }
}
