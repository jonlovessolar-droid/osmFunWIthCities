import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { AppComponent } from './app.component';
import { CitiesResponse } from './models/osm.models';
import { parseLatLonClient } from './utils/geo-utils';

const MOCK_CITIES_RESPONSE: CitiesResponse = {
  scope: 'world',
  source: 'live_osm_api',
  source_label: 'OpenStreetMap API v0.6 (Live)',
  endpoint: 'https://api.openstreetmap.org/api/0.6/nodes.json',
  fetched_at: 1700000000,
  total_available: 2,
  count: 2,
  attribution: '© OpenStreetMap contributors',
  cities: [
    {
      osm_id: 25107185,
      name: 'Shanghai',
      local_name: '上海市',
      country: 'China',
      population: 24870895,
      lat: 31.232344,
      lon: 121.469102,
      rank: 1,
    },
    {
      osm_id: 265018692,
      name: 'Tokyo',
      local_name: '東京都',
      country: 'Japan',
      population: 14094034,
      lat: 35.682194,
      lon: 139.762221,
      rank: 2,
    },
  ],
};

describe('AppComponent (osmCities.NET)', () => {
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    window.localStorage.removeItem('osmCities.favorites.v1');
    await TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
    window.localStorage.removeItem('osmCities.favorites.v1');
  });

  it('should create the app with title osmCities.NET', () => {
    const fixture = TestBed.createComponent(AppComponent);
    const app = fixture.componentInstance;
    expect(app).toBeTruthy();
    expect(app.title).toEqual('osmCities.NET');
  });

  it('should render osmCities.NET heading, load cities, toggle bubbles, select city, favorite it, and switch map styles', async () => {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();

    const req = httpMock.expectOne('/api/cities?limit=25&scope=world&refresh=0');
    expect(req.request.method).toBe('GET');
    req.flush(MOCK_CITIES_RESPONSE);

    await fixture.whenStable();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('h1.brand-title')?.textContent?.trim()).toBe('osmCities.NET');
    expect(el.querySelector('#osmSourceText')?.textContent?.trim()).toBe('OpenStreetMap API v0.6 (Live)');

    // Dropdown has placeholder + 2 cities sorted by population descending
    const options = Array.from(el.querySelectorAll('#cityDropdownSelect option'));
    expect(options.length).toBe(3);
    expect(options[1].textContent).toContain('#1 Shanghai');
    expect(options[2].textContent).toContain('#2 Tokyo');

    // Bubbles default hidden
    const toggleBtn = el.querySelector('#toggleBubblesBtn') as HTMLButtonElement;
    expect(toggleBtn.getAttribute('aria-checked')).toBe('false');
    expect(el.querySelector('#bubbleStageWrap')?.classList.contains('hidden')).toBeTrue();

    // Toggle bubbles visible and verify city bubbles render
    toggleBtn.click();
    fixture.detectChanges();
    await new Promise((r) => setTimeout(r, 20));
    fixture.detectChanges();

    expect(toggleBtn.getAttribute('aria-checked')).toBe('true');
    const bubbles = el.querySelectorAll('button.city-bubble');
    expect(bubbles.length).toBe(2);

    // Click Shanghai bubble to activate map viewer
    (bubbles[0] as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(el.querySelector('#mapPlaceholder')?.classList.contains('hidden')).toBeTrue();
    expect(el.querySelector('#mapViewport')?.classList.contains('hidden')).toBeFalse();
    expect(el.querySelector('#mapLocationTitle')?.textContent?.trim()).toBe('Shanghai');
    expect(el.querySelector('#overlayRankBadge')?.textContent?.trim()).toBe('#1');

    // Favorite Shanghai
    const favBtn = el.querySelector('#mapFavoriteBtn') as HTMLButtonElement;
    expect(favBtn.getAttribute('aria-pressed')).toBe('false');
    favBtn.click();
    fixture.detectChanges();

    expect(favBtn.getAttribute('aria-pressed')).toBe('true');
    expect(el.querySelector('#favoritesLinkCount')?.textContent?.trim()).toBe('1');
    expect(el.querySelectorAll('.fav-card').length).toBe(1);
    expect((el.querySelector('#exportFavoritesBtn') as HTMLButtonElement).disabled).toBeFalse();

    // Switch map styles: Neon Night -> Satellite -> Hybrid
    (el.querySelector('#styleNeonBtn') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelector('#mapViewport')?.classList.contains('style-neon')).toBeTrue();
    expect(el.querySelector('#mapCreditBadge')?.textContent?.trim()).toBe('OSM');

    (el.querySelector('#styleSatelliteBtn') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelector('#mapViewport')?.classList.contains('style-neon')).toBeFalse();
    expect(el.querySelector('#mapCreditBadge')?.textContent?.trim()).toBe('SAT');

    (el.querySelector('#styleHybridBtn') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelector('#mapCreditBadge')?.textContent?.trim()).toBe('HYB');
    expect(el.querySelector('#overlayTileLayer')?.classList.contains('hidden')).toBeFalse();
  });

  it('should parse coordinates accurately', () => {
    expect(parseLatLonClient('40.7128, -74.0060')).toEqual({ lat: 40.7128, lon: -74.006 });
    expect(parseLatLonClient('40.7128° N, 74.0060° W')).toEqual({ lat: 40.7128, lon: -74.006 });
    expect(parseLatLonClient('Tokyo, Japan')).toBeNull();
  });
});
