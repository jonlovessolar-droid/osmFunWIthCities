export type CityScope = 'world' | 'us';
export type InputMode = 'unified' | 'coords';
export type MapStyle = 'standard' | 'neon' | 'satellite' | 'hybrid';

export interface CityRecord {
  osm_id: number;
  name: string;
  local_name: string;
  country: string;
  population: number;
  lat: number;
  lon: number;
  rank: number;
}

export interface CitiesResponse {
  scope: CityScope;
  source: string;
  source_label: string;
  endpoint: string;
  fetched_at: number;
  total_available: number;
  count: number;
  attribution: string;
  cities: CityRecord[];
}

export interface SearchResultItem {
  name: string;
  short_name: string;
  lat: number;
  lon: number;
  zoom: number;
  type: string;
  osm_id?: number | null;
  osm_type?: string | null;
  boundingbox?: string[] | null;
}

export interface SearchResponse {
  mode: 'coordinates' | 'location' | 'error';
  query?: string;
  error?: string;
  results?: SearchResultItem[];
  attribution?: string;
}

export interface ReverseGeocodeResponse {
  lat: number;
  lon: number;
  display_name: string;
  short_name: string;
  osm_id?: number | null;
  osm_type?: string | null;
  attribution: string;
}

export interface MapTarget {
  title: string;
  shortLabel: string;
  localName: string;
  country: string;
  subtitle: string;
  lat: number;
  lon: number;
  zoom: number;
  population?: number | null;
  rank?: number | null;
  scope: string;
  osmId?: number | null;
}

export interface FavoriteCity {
  key: string;
  name: string;
  localName: string;
  country: string;
  population: number | null;
  rank: number | null;
  scope: string;
  lat: number;
  lon: number;
  zoom: number;
  osmId: number | null;
  subtitle: string;
  savedAt: string;
}

export interface BubblePalette {
  hi: string;
  mid: string;
  lo: string;
  border: string;
  glow: string;
}

export interface BubbleNode {
  city: CityRecord;
  idx: number;
  x: number;
  y: number;
  r: number;
  diameter: number;
  nameSize: number;
  popSize: number;
  palette: BubblePalette;
}
