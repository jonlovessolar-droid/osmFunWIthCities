import { CityRecord } from '../models/osm.models';

export function formatPopCompact(pop: number | null | undefined): string {
  if (!pop) return '';
  if (pop >= 1_000_000) return `${(pop / 1_000_000).toFixed(1)}M`;
  if (pop >= 1_000) return `${Math.round(pop / 1_000)}K`;
  return String(pop);
}

export function formatPopFull(pop: number | null | undefined): string {
  if (pop == null) return '';
  return Number(pop).toLocaleString('en-US');
}

export function parseLatLonClient(raw: string | null | undefined): { lat: number; lon: number } | null {
  if (!raw) return null;
  const cleaned = raw
    .trim()
    .replace(/\b(?:lat(?:itude)?|lon(?:gitude)?|lng)\s*[:=]\s*/gi, '');
  const part = '([NSEW])?\\s*([+-]?\\d+(?:\\.\\d+)?)\\s*°?\\s*([NSEW])?';
  const re = new RegExp(`^\\s*${part}\\s*[,;/\\s]+\\s*${part}\\s*$`, 'i');
  const m = cleaned.match(re);
  if (!m) return null;

  const [, h1Pre, n1, h1Post, h2Pre, n2, h2Post] = m;
  if ((h1Pre && h1Post) || (h2Pre && h2Post)) return null;

  const h1 = (h1Pre || h1Post || '').toUpperCase();
  const h2 = (h2Pre || h2Post || '').toUpperCase();
  let v1 = parseFloat(n1);
  let v2 = parseFloat(n2);
  if (Number.isNaN(v1) || Number.isNaN(v2)) return null;

  if (h1 === 'S' || h1 === 'W') v1 = -Math.abs(v1);
  if (h1 === 'N' || h1 === 'E') v1 = Math.abs(v1);
  if (h2 === 'S' || h2 === 'W') v2 = -Math.abs(v2);
  if (h2 === 'N' || h2 === 'E') v2 = Math.abs(v2);

  let lat = v1;
  let lon = v2;
  if ((h1 === 'E' || h1 === 'W') && (h2 === 'N' || h2 === 'S')) {
    lat = v2;
    lon = v1;
  }

  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
  return { lat: Number(lat.toFixed(6)), lon: Number(lon.toFixed(6)) };
}

export function getCitiesSortedByPopulationDesc(cities: CityRecord[] | null | undefined): CityRecord[] {
  return [...(cities || [])].sort((a, b) => {
    const popDiff = (Number(b.population) || 0) - (Number(a.population) || 0);
    if (popDiff !== 0) return popDiff;
    const rankDiff = (Number(a.rank) || Infinity) - (Number(b.rank) || Infinity);
    if (rankDiff !== 0) return rankDiff;
    return String(a.name || '').localeCompare(String(b.name || ''));
  });
}

export function scopeDisplayLabel(scope: string): string {
  if (scope === 'us') return 'US';
  if (scope === 'world') return 'World';
  if (scope === 'coordinates') return 'Coords';
  return 'Search';
}

export function csvCell(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}
