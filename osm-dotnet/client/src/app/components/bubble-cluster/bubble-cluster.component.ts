import {
  AfterViewInit,
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
  ViewChild,
  computed,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { BubbleNode, CityRecord, CityScope } from '../../models/osm.models';
import { computeBubbleLayout } from '../../utils/bubble-layout';
import { formatPopCompact, formatPopFull, getCitiesSortedByPopulationDesc } from '../../utils/geo-utils';

@Component({
  selector: 'app-bubble-cluster',
  standalone: true,
  imports: [CommonModule],
  template: `
    <section
      id="bubblesPanel"
      class="bubbles-panel glass-panel"
      [class.bubbles-collapsed]="!bubblesVisible()"
      aria-label="Most populated cities bubble group"
    >
      <div class="panel-header">
        <div>
          <span class="section-eyebrow">OPENSTREETMAP POPULATION CLUSTER</span>
          <h2 class="panel-title">
            Top <span id="bubbleCountTitle">{{ limit }}</span> Major
            <span id="bubbleScopeTitle">{{ scope === 'us' ? 'United States' : 'World' }}</span> Cities
          </h2>
        </div>

        <div class="bubble-controls">
          <div class="segmented-control" role="group" aria-label="City region scope">
            <button
              type="button"
              class="seg-btn"
              [class.active]="scope === 'world'"
              data-scope="world"
              id="btnScopeWorld"
              (click)="scopeChanged.emit('world')"
            >World</button>
            <button
              type="button"
              class="seg-btn"
              [class.active]="scope === 'us'"
              data-scope="us"
              id="btnScopeUS"
              (click)="scopeChanged.emit('us')"
            >United States</button>
          </div>

          <div class="segmented-control" role="group" aria-label="Number of cities">
            <button
              type="button"
              class="seg-btn"
              [class.active]="limit === 25"
              data-limit="25"
              id="btnTop25"
              (click)="limitChanged.emit(25)"
            >Top 25</button>
            <button
              type="button"
              class="seg-btn"
              [class.active]="limit === 50"
              data-limit="50"
              id="btnTop50"
              (click)="limitChanged.emit(50)"
            >Top 50</button>
            <button
              type="button"
              class="seg-btn"
              [class.active]="limit === 100"
              data-limit="100"
              id="btnTop100"
              (click)="limitChanged.emit(100)"
            >Top 100</button>
            <button
              type="button"
              class="seg-btn"
              [class.active]="limit === 200"
              data-limit="200"
              id="btnTop200"
              (click)="limitChanged.emit(200)"
            >Top 200</button>
          </div>

          <a
            href="#favoritesSection"
            id="showFavoritesLink"
            class="favorites-menu-link"
            [class.has-items]="favoritesCount > 0"
            title="Jump to your saved favorite cities"
            (click)="onFavoritesJump($event)"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon>
            </svg>
            <span>Favorites</span>
            <span id="favoritesLinkCount" class="fav-count-pill">{{ favoritesCount }}</span>
          </a>

          <button
            type="button"
            id="toggleBubblesBtn"
            class="bubble-toggle-switch"
            [class.is-on]="bubblesVisible()"
            role="switch"
            [attr.aria-checked]="bubblesVisible() ? 'true' : 'false'"
            aria-controls="bubbleStageWrap"
            [title]="bubblesVisible() ? 'Hide clickable bubble links' : 'Show clickable bubble links'"
            (click)="toggleBubbles()"
          >
            <span class="bubble-toggle-label">Bubbles</span>
            <span class="bubble-toggle-track" aria-hidden="true">
              <span class="bubble-toggle-thumb"></span>
            </span>
            <span id="toggleBubblesBtnText" class="bubble-toggle-state">{{ bubblesVisible() ? 'Show' : 'Hide' }}</span>
          </button>

          <button
            type="button"
            id="refreshCitiesBtn"
            class="ghost-btn"
            [disabled]="loading"
            title="Re-query live OpenStreetMap API"
            (click)="refreshRequested.emit()"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <path d="M21 12a9 9 0 1 1-2.64-6.36"></path>
              <polyline points="21 3 21 9 15 9"></polyline>
            </svg>
            <span>Refresh OSM</span>
          </button>
        </div>
      </div>

      <!-- City Quick-Select Dropdown (Above Bubbles, Sorted by Population Descending) -->
      <div class="city-dropdown-bar">
        <label for="cityDropdownSelect" class="city-dropdown-label">
          <span>Available Cities</span>
          <span id="cityDropdownMeta" class="city-dropdown-meta">{{ dropdownMeta() }}</span>
        </label>
        <div class="city-dropdown-select-wrap">
          <select
            id="cityDropdownSelect"
            class="city-dropdown-select"
            aria-label="Select an available city sorted by population descending"
            [disabled]="loading || sortedCities().length === 0"
            [value]="dropdownSelectedValue()"
            (change)="onDropdownChange($event)"
          >
            @if (loading) {
              <option value="">Loading {{ scope === 'us' ? 'United States' : 'World' }} cities…</option>
            } @else if (sortedCities().length === 0) {
              <option value="">No cities available</option>
            } @else {
              <option value="">
                Select a {{ scope === 'us' ? 'US' : 'World' }} city ({{ sortedCities().length }} available, sorted by population ↓)…
              </option>
              @for (city of sortedCities(); track city.osm_id; let idx = $index) {
                <option [value]="city.osm_id">
                  #{{ idx + 1 }} {{ city.name }}{{ city.country ? ' (' + city.country + ')' : '' }}{{ city.population ? ' — Pop ' + formatPopFull(city.population) : '' }}
                </option>
              }
            }
          </select>
          <svg class="city-dropdown-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true">
            <polyline points="6 9 12 15 18 9"></polyline>
          </svg>
        </div>
      </div>

      <div
        #bubbleStageWrapEl
        id="bubbleStageWrap"
        class="bubble-stage-wrap"
        [class.hidden]="!bubblesVisible()"
      >
        <div id="bubbleLoading" class="bubble-loading" [class.hidden]="!loading">
          <div class="neon-spinner"></div>
          <p>Querying OpenStreetMap API for top {{ limit }} {{ scope === 'us' ? 'United States' : 'world' }} cities…</p>
        </div>

        <div
          #bubbleStageEl
          id="bubbleStage"
          class="bubble-stage"
          [style.height.px]="stageHeight()"
          aria-live="polite"
        >
          @if (loadError) {
            <div class="bubble-loading">
              <p>Failed to load cities from server: {{ loadError }}</p>
            </div>
          } @else {
            @for (node of bubbleNodes(); track node.city.osm_id) {
              <button
                type="button"
                class="city-bubble"
                [class.selected]="selectedCityId === node.city.osm_id"
                [style.left.px]="node.x"
                [style.top.px]="node.y"
                [style.width.px]="node.diameter"
                [style.height.px]="node.diameter"
                [style.--bubble-hi]="node.palette.hi"
                [style.--bubble-mid]="node.palette.mid"
                [style.--bubble-lo]="node.palette.lo"
                [style.--bubble-border]="node.palette.border"
                [style.--bubble-glow]="node.palette.glow"
                [attr.aria-label]="'#' + node.city.rank + ' ' + node.city.name + ', population ' + formatPopFull(node.city.population)"
                (click)="citySelected.emit(node.city)"
                (mouseenter)="showTooltip(node.city, $event)"
                (mousemove)="positionTooltip($event)"
                (mouseleave)="hideTooltip()"
                (focus)="showTooltipAtNode(node)"
                (blur)="hideTooltip()"
              >
                <span class="bubble-name" [style.font-size.px]="node.nameSize">{{ node.city.name }}</span>
                @if (node.diameter >= 58) {
                  <span class="bubble-pop" [style.font-size.px]="node.popSize">{{ formatPopCompact(node.city.population) }}</span>
                }
              </button>
            }
          }
        </div>

        <div
          #bubbleTooltipEl
          id="bubbleTooltip"
          class="bubble-tooltip"
          [class.hidden]="!tooltipCity()"
          [style.left.px]="tooltipLeft()"
          [style.top.px]="tooltipTop()"
          role="tooltip"
        >
          @if (tooltipCity(); as city) {
            <div class="tooltip-title">
              #{{ city.rank }} {{ city.name }}{{ city.local_name && city.local_name !== city.name ? ' (' + city.local_name + ')' : '' }}
            </div>
            <div class="tooltip-meta">
              {{ city.country ? city.country + ' • ' : '' }}Pop: <strong>{{ formatPopFull(city.population) }}</strong><br />
              Coords: {{ city.lat.toFixed(4) }}, {{ city.lon.toFixed(4) }}<br />
              OSM Node: {{ city.osm_id }}
            </div>
          }
        </div>
      </div>
    </section>
  `,
})
export class BubbleClusterComponent implements OnChanges, AfterViewInit {
  @Input() cities: CityRecord[] = [];
  @Input() limit = 25;
  @Input() scope: CityScope = 'world';
  @Input() loading = false;
  @Input() loadError = '';
  @Input() selectedCityId: number | null = null;
  @Input() favoritesCount = 0;

  @Output() scopeChanged = new EventEmitter<CityScope>();
  @Output() limitChanged = new EventEmitter<number>();
  @Output() refreshRequested = new EventEmitter<void>();
  @Output() citySelected = new EventEmitter<CityRecord>();
  @Output() favoritesJumpRequested = new EventEmitter<void>();

  @ViewChild('bubbleStageWrapEl') bubbleStageWrapEl?: ElementRef<HTMLDivElement>;
  @ViewChild('bubbleStageEl') bubbleStageEl?: ElementRef<HTMLDivElement>;
  @ViewChild('bubbleTooltipEl') bubbleTooltipEl?: ElementRef<HTMLDivElement>;

  readonly bubblesVisible = signal(false);
  readonly sortedCities = signal<CityRecord[]>([]);
  readonly bubbleNodes = signal<BubbleNode[]>([]);
  readonly stageHeight = signal(430);

  readonly tooltipCity = signal<CityRecord | null>(null);
  readonly tooltipLeft = signal(10);
  readonly tooltipTop = signal(10);

  private resizeTimer: ReturnType<typeof setTimeout> | null = null;

  readonly formatPopCompact = formatPopCompact;
  readonly formatPopFull = formatPopFull;

  readonly dropdownMeta = computed(() => {
    const count = this.sortedCities().length;
    if (this.loading && count === 0) return 'Pop high → low';
    return `${count} available • Pop high → low`;
  });

  readonly dropdownSelectedValue = computed(() => {
    if (this.selectedCityId == null) return '';
    const match = this.sortedCities().some((c) => c.osm_id === this.selectedCityId);
    return match ? String(this.selectedCityId) : '';
  });

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['cities']) {
      this.sortedCities.set(getCitiesSortedByPopulationDesc(this.cities));
      if (this.bubblesVisible()) {
        this.recomputeBubbles();
      }
    }
  }

  ngAfterViewInit(): void {
    if (this.bubblesVisible() && this.sortedCities().length) {
      this.recomputeBubbles();
    }
  }

  @HostListener('window:resize')
  onWindowResize(): void {
    if (!this.bubblesVisible() || !this.sortedCities().length) return;
    if (this.resizeTimer) clearTimeout(this.resizeTimer);
    this.resizeTimer = setTimeout(() => this.recomputeBubbles(), 100);
  }

  toggleBubbles(): void {
    const next = !this.bubblesVisible();
    this.bubblesVisible.set(next);
    if (!next) {
      this.hideTooltip();
    } else {
      setTimeout(() => this.recomputeBubbles());
    }
  }

  onDropdownChange(event: Event): void {
    const select = event.target as HTMLSelectElement;
    const val = select.value;
    if (!val) return;
    const city = this.sortedCities().find((c) => String(c.osm_id) === val);
    if (city) {
      this.citySelected.emit(city);
    }
  }

  onFavoritesJump(event: MouseEvent): void {
    event.preventDefault();
    this.favoritesJumpRequested.emit();
  }

  showTooltip(city: CityRecord, event: MouseEvent): void {
    this.tooltipCity.set(city);
    setTimeout(() => this.positionTooltip(event));
  }

  showTooltipAtNode(node: BubbleNode): void {
    this.tooltipCity.set(node.city);
    this.tooltipLeft.set(Math.max(10, node.x - 95));
    this.tooltipTop.set(Math.max(10, node.y - node.r - 78));
  }

  positionTooltip(event: MouseEvent): void {
    const wrap = this.bubbleStageWrapEl?.nativeElement;
    const tip = this.bubbleTooltipEl?.nativeElement;
    if (!wrap || !tip) return;

    const wrapRect = wrap.getBoundingClientRect();
    const tipRect = tip.getBoundingClientRect();
    let left = event.clientX - wrapRect.left + 16;
    let top = event.clientY - wrapRect.top - tipRect.height - 12;

    if (left + tipRect.width > wrapRect.width - 10) {
      left = event.clientX - wrapRect.left - tipRect.width - 16;
    }
    if (top < 10) {
      top = event.clientY - wrapRect.top + 18;
    }
    this.tooltipLeft.set(Math.max(8, left));
    this.tooltipTop.set(Math.max(8, top));
  }

  hideTooltip(): void {
    this.tooltipCity.set(null);
  }

  private recomputeBubbles(): void {
    const stage = this.bubbleStageEl?.nativeElement;
    const width = stage?.clientWidth || 960;
    const { nodes, height } = computeBubbleLayout(this.sortedCities(), width);
    this.bubbleNodes.set(nodes);
    this.stageHeight.set(height);
  }
}
