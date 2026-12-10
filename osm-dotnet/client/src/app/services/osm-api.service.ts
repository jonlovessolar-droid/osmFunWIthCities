import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import {
  CitiesResponse,
  CityScope,
  ReverseGeocodeResponse,
  SearchResponse,
} from '../models/osm.models';

@Injectable({ providedIn: 'root' })
export class OsmApiService {
  private readonly http = inject(HttpClient);

  getCities(limit: number, scope: CityScope, forceRefresh = false): Observable<CitiesResponse> {
    const params = new HttpParams()
      .set('limit', String(limit))
      .set('scope', scope)
      .set('refresh', forceRefresh ? '1' : '0');
    return this.http.get<CitiesResponse>('/api/cities', { params });
  }

  searchLocation(query: string): Observable<SearchResponse> {
    const params = new HttpParams().set('q', query);
    return this.http.get<SearchResponse>('/api/search', { params });
  }

  reverseGeocode(lat: number, lon: number): Observable<ReverseGeocodeResponse> {
    const params = new HttpParams()
      .set('lat', String(lat))
      .set('lon', String(lon));
    return this.http.get<ReverseGeocodeResponse>('/api/reverse', { params });
  }
}
