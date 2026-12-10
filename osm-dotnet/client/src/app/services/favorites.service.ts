import { Injectable, signal } from '@angular/core';
import { FavoriteCity, MapTarget } from '../models/osm.models';
import { csvCell } from '../utils/geo-utils';

const FAVORITES_STORAGE_KEY = 'osmCities.favorites.v1';

@Injectable({ providedIn: 'root' })
export class FavoritesService {
  private readonly favoritesState = signal<FavoriteCity[]>(this.loadFromStorage());

  readonly favorites = this.favoritesState.asReadonly();

  buildKey(item: { osmId?: number | null; lat?: number; lon?: number } | null | undefined): string {
    if (item && item.osmId) {
      return `osm:${item.osmId}`;
    }
    const lat = Number(item?.lat ?? 0).toFixed(4);
    const lon = Number(item?.lon ?? 0).toFixed(4);
    return `coord:${lat},${lon}`;
  }

  isTargetFavorited(target: MapTarget | null): boolean {
    if (!target) return false;
    const key = this.buildKey(target);
    return this.favoritesState().some((f) => f.key === key);
  }

  toggleTarget(target: MapTarget | null): void {
    if (!target) return;
    const key = this.buildKey(target);
    const current = this.favoritesState();
    const existingIdx = current.findIndex((f) => f.key === key);

    let next: FavoriteCity[];
    if (existingIdx >= 0) {
      next = current.filter((_, idx) => idx !== existingIdx);
    } else {
      const entry: FavoriteCity = {
        key,
        name: target.title || 'Selected Location',
        localName: target.localName || '',
        country: target.country || '',
        population: target.population || null,
        rank: target.rank || null,
        scope: target.scope || 'search',
        lat: Number(target.lat),
        lon: Number(target.lon),
        zoom: target.zoom || 11,
        osmId: target.osmId ?? null,
        subtitle: target.subtitle || '',
        savedAt: new Date().toISOString(),
      };
      next = [entry, ...current];
    }

    this.favoritesState.set(next);
    this.saveToStorage(next);
  }

  removeByKey(key: string): void {
    const next = this.favoritesState().filter((f) => f.key !== key);
    this.favoritesState.set(next);
    this.saveToStorage(next);
  }

  clearAll(): void {
    this.favoritesState.set([]);
    this.saveToStorage([]);
  }

  exportCsv(): void {
    const list = this.favoritesState();
    if (!list.length) return;

    const headers = [
      'name',
      'local_name',
      'country_region',
      'population',
      'scope',
      'rank',
      'latitude',
      'longitude',
      'osm_id',
      'saved_at',
    ];
    const rows = [headers.join(',')];

    for (const fav of list) {
      rows.push(
        [
          fav.name,
          fav.localName || '',
          fav.country || fav.subtitle || '',
          fav.population ?? '',
          fav.scope || '',
          fav.rank ?? '',
          fav.lat.toFixed(6),
          fav.lon.toFixed(6),
          fav.osmId ?? '',
          fav.savedAt || '',
        ]
          .map(csvCell)
          .join(',')
      );
    }

    const csvContent = rows.join('\r\n') + '\r\n';
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const dateStamp = new Date().toISOString().slice(0, 10);
    const link = document.createElement('a');
    link.href = url;
    link.download = `osmCities_NET_favorites_${dateStamp}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  private loadFromStorage(): FavoriteCity[] {
    try {
      const raw = window.localStorage.getItem(FAVORITES_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];

      return parsed
        .filter(
          (f) =>
            f &&
            typeof f.name === 'string' &&
            typeof f.lat === 'number' &&
            typeof f.lon === 'number' &&
            Number.isFinite(f.lat) &&
            Number.isFinite(f.lon)
        )
        .map((f) => ({
          key: typeof f.key === 'string' && f.key ? f.key : this.buildKey(f),
          name: f.name,
          localName: typeof f.localName === 'string' ? f.localName : '',
          country: typeof f.country === 'string' ? f.country : '',
          population: typeof f.population === 'number' && f.population > 0 ? f.population : null,
          rank: typeof f.rank === 'number' && f.rank > 0 ? f.rank : null,
          scope: typeof f.scope === 'string' ? f.scope : 'world',
          lat: f.lat,
          lon: f.lon,
          zoom: typeof f.zoom === 'number' ? f.zoom : 11,
          osmId: f.osmId ?? null,
          subtitle: typeof f.subtitle === 'string' ? f.subtitle : '',
          savedAt: typeof f.savedAt === 'string' ? f.savedAt : new Date().toISOString(),
        }));
    } catch {
      return [];
    }
  }

  private saveToStorage(list: FavoriteCity[]): void {
    try {
      window.localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(list));
    } catch {
      // Ignore storage quota or private browsing errors gracefully
    }
  }
}
