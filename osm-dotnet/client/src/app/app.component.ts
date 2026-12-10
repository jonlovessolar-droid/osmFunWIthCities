import { Component, OnInit, ViewChild, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { firstValueFrom } from 'rxjs';
import { CityRecord, CityScope, FavoriteCity, MapTarget } from './models/osm.models';
import { OsmApiService } from './services/osm-api.service';
import { FavoritesService } from './services/favorites.service';
import { getCitiesSortedByPopulationDesc } from './utils/geo-utils';
import { SearchPanelComponent } from './components/search-panel/search-panel.component';
import { BubbleClusterComponent } from './components/bubble-cluster/bubble-cluster.component';
import { MapViewerComponent } from './components/map-viewer/map-viewer.component';
import { FavoritesPanelComponent } from './components/favorites-panel/favorites-panel.component';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    CommonModule,
    SearchPanelComponent,
    BubbleClusterComponent,
    MapViewerComponent,
    FavoritesPanelComponent,
  ],
  templateUrl: './app.component.html',
  styleUrl: './app.component.css',
})
export class AppComponent implements OnInit {
  private readonly osmApi = inject(OsmApiService);
  readonly favoritesService = inject(FavoritesService);

  @ViewChild('searchPanel') searchPanel?: SearchPanelComponent;
  @ViewChild('mapViewer') mapViewer?: MapViewerComponent;
  @ViewChild('favoritesPanel') favoritesPanel?: FavoritesPanelComponent;

  readonly title = 'osmCities.NET';
  readonly osmSourceText = signal('Connecting to OSM…');
  readonly limit = signal(25);
  readonly scope = signal<CityScope>('world');
  readonly cities = signal<CityRecord[]>([]);
  readonly loadingCities = signal(false);
  readonly loadError = signal('');
  readonly selectedCityId = signal<number | null>(null);
  readonly activeTarget = signal<MapTarget | null>(null);
  readonly targetVersion = signal(0);

  readonly isActiveTargetFavorited = computed(() =>
    this.favoritesService.isTargetFavorited(this.activeTarget())
  );

  ngOnInit(): void {
    void this.loadCities(25, false, 'world');
  }

  onScopeChanged(nextScope: CityScope): void {
    void this.loadCities(this.limit(), false, nextScope);
  }

  onLimitChanged(nextLimit: number): void {
    void this.loadCities(nextLimit, false, this.scope());
  }

  async loadCities(
    limit: number = this.limit(),
    forceRefresh = false,
    scope: CityScope = this.scope()
  ): Promise<void> {
    this.limit.set(limit);
    this.scope.set(scope);
    this.loadingCities.set(true);
    this.loadError.set('');

    try {
      const data = await firstValueFrom(this.osmApi.getCities(limit, scope, forceRefresh));
      this.cities.set(getCitiesSortedByPopulationDesc(data.cities || []));
      this.osmSourceText.set(data.source_label || 'OpenStreetMap API v0.6 (Live)');
    } catch (err) {
      this.cities.set([]);
      this.osmSourceText.set('OSM Connection Issue');
      this.loadError.set(err instanceof Error ? err.message : 'Unable to reach API');
    } finally {
      this.loadingCities.set(false);
    }
  }

  selectCity(city: CityRecord): void {
    this.selectedCityId.set(city.osm_id);
    this.searchPanel?.clearFeedback();

    const localPart = city.local_name && city.local_name !== city.name ? city.local_name : '';
    const subtitleParts = [localPart, city.country, `OSM Node #${city.osm_id}`].filter(Boolean);

    this.setActiveTarget({
      title: city.name,
      shortLabel: city.name,
      localName: city.local_name || city.name,
      country: city.country || '',
      subtitle: subtitleParts.join(' • '),
      lat: city.lat,
      lon: city.lon,
      zoom: 11,
      population: city.population,
      rank: city.rank,
      scope: this.scope(),
      osmId: city.osm_id,
    });
  }

  autoSelectFirstCity(): void {
    const list = this.cities();
    if (list.length > 0) {
      this.selectCity(list[0]);
    }
  }

  onSearchTargetSelected(target: MapTarget): void {
    this.selectedCityId.set(null);
    this.setActiveTarget(target);
  }

  onSearchTargetEnriched(enriched: {
    lat: number;
    lon: number;
    title: string;
    shortLabel: string;
    country: string;
    subtitle: string;
    osmId?: number | null;
  }): void {
    const current = this.activeTarget();
    if (current && current.lat === enriched.lat && current.lon === enriched.lon) {
      this.activeTarget.set({
        ...current,
        title: enriched.title,
        shortLabel: enriched.shortLabel,
        country: enriched.country,
        subtitle: enriched.subtitle,
        osmId: enriched.osmId ?? current.osmId,
      });
    }
  }

  toggleCurrentFavorite(): void {
    this.favoritesService.toggleTarget(this.activeTarget());
  }

  onViewFavorite(fav: FavoriteCity): void {
    this.selectedCityId.set(fav.osmId ?? null);
    this.setActiveTarget({
      title: fav.name,
      shortLabel: fav.name,
      localName: fav.localName,
      country: fav.country,
      subtitle:
        fav.subtitle ||
        [fav.country, fav.osmId ? `OSM Node #${fav.osmId}` : ''].filter(Boolean).join(' • '),
      lat: fav.lat,
      lon: fav.lon,
      zoom: fav.zoom || 11,
      population: fav.population,
      rank: fav.rank,
      scope: fav.scope,
      osmId: fav.osmId,
    });
  }

  async scrollToFavorites(): Promise<void> {
    await this.mapViewer?.exitFullscreenIfActive();
    this.favoritesPanel?.scrollIntoViewAndHighlight();
  }

  private setActiveTarget(target: MapTarget): void {
    this.activeTarget.set(target);
    this.targetVersion.update((v) => v + 1);
  }
}
