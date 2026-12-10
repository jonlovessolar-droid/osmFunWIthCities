import { Component, ElementRef, EventEmitter, Input, Output, ViewChild, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FavoriteCity } from '../../models/osm.models';
import { formatPopFull, scopeDisplayLabel } from '../../utils/geo-utils';

@Component({
  selector: 'app-favorites-panel',
  standalone: true,
  imports: [CommonModule],
  template: `
    <section
      #favoritesSectionEl
      id="favoritesSection"
      class="favorites-panel glass-panel"
      [class.pulse-highlight]="pulsing()"
      aria-label="Favorite cities list"
    >
      <div class="panel-header favorites-header">
        <div>
          <span class="section-eyebrow">SAVED LOCATIONS &amp; DEMOGRAPHICS</span>
          <h2 class="panel-title">
            Favorite Cities <span id="favoritesCountTitle" class="fav-title-count">({{ favorites.length }})</span>
          </h2>
        </div>

        <div class="favorites-actions">
          <button
            type="button"
            id="exportFavoritesBtn"
            class="neon-outline-btn"
            [disabled]="favorites.length === 0"
            title="Download favorites as CSV with coordinates and demographics"
            (click)="exportCsv.emit()"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
              <polyline points="7 10 12 15 17 10"></polyline>
              <line x1="12" y1="15" x2="12" y2="3"></line>
            </svg>
            <span>Export Favorites CSV</span>
          </button>
          <button
            type="button"
            id="clearFavoritesBtn"
            class="ghost-btn"
            [class.hidden]="favorites.length === 0"
            title="Remove all saved favorites"
            (click)="clearAll.emit()"
          >
            <span>Clear All</span>
          </button>
        </div>
      </div>

      <div id="favoritesEmpty" class="favorites-empty" [class.hidden]="favorites.length > 0">
        <p>
          No favorite cities saved yet. Click a city bubble or search a location, then click the
          <strong>&#9734;</strong> star next to the city name inside the map viewer to save it here.
        </p>
      </div>

      <div
        id="favoritesList"
        class="favorites-list"
        [class.hidden]="favorites.length === 0"
        aria-live="polite"
      >
        @for (fav of favorites; track fav.key) {
          <article class="fav-card">
            <div class="fav-card-top">
              <div class="fav-card-title-wrap">
                <h3 class="fav-card-name">
                  <span>{{ fav.name }}{{ fav.localName && fav.localName !== fav.name ? ' (' + fav.localName + ')' : '' }}</span>
                  <span class="fav-scope-badge">{{ scopeDisplayLabel(fav.scope) }}</span>
                </h3>
                <div class="fav-card-region" [title]="fav.country || fav.subtitle || 'OpenStreetMap Location'">
                  {{ fav.country || fav.subtitle || 'OpenStreetMap Location' }}
                </div>
              </div>
            </div>

            <div class="fav-card-meta">
              @if (fav.population) {
                <span>Pop: <strong>{{ formatPopFull(fav.population) }}</strong></span>
              }
              @if (fav.rank) {
                <span>Rank: <strong>#{{ fav.rank }}</strong></span>
              }
              <span>Coords: <strong>{{ fav.lat.toFixed(5) }}, {{ fav.lon.toFixed(5) }}</strong></span>
            </div>

            <div class="fav-card-actions">
              <button type="button" class="fav-view-btn" (click)="viewFavorite.emit(fav)">View on Map</button>
              <button
                type="button"
                class="fav-remove-btn"
                [attr.aria-label]="'Remove ' + fav.name + ' from favorites'"
                (click)="removeFavorite.emit(fav.key)"
              >Remove</button>
            </div>
          </article>
        }
      </div>
    </section>
  `,
})
export class FavoritesPanelComponent {
  @Input() favorites: FavoriteCity[] = [];

  @Output() viewFavorite = new EventEmitter<FavoriteCity>();
  @Output() removeFavorite = new EventEmitter<string>();
  @Output() clearAll = new EventEmitter<void>();
  @Output() exportCsv = new EventEmitter<void>();

  @ViewChild('favoritesSectionEl') favoritesSectionEl?: ElementRef<HTMLElement>;

  readonly pulsing = signal(false);
  private pulseTimer: ReturnType<typeof setTimeout> | null = null;

  readonly formatPopFull = formatPopFull;
  readonly scopeDisplayLabel = scopeDisplayLabel;

  scrollIntoViewAndHighlight(): void {
    const el = this.favoritesSectionEl?.nativeElement;
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    this.pulsing.set(false);
    setTimeout(() => {
      this.pulsing.set(true);
      if (this.pulseTimer) clearTimeout(this.pulseTimer);
      this.pulseTimer = setTimeout(() => this.pulsing.set(false), 1200);
    }, 10);
  }
}
