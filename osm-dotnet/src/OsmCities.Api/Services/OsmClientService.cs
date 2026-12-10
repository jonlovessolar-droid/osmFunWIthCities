using System.Diagnostics;
using System.Globalization;
using System.Text.Json;
using Microsoft.Extensions.Options;
using OsmCities.Api.Data;
using OsmCities.Api.Models;

namespace OsmCities.Api.Services;

public sealed class OsmClientService : IOsmClient
{
    public const int DefaultCitiesLimit = 25;
    public const int MaxCitiesLimit = 200;
    public const double CitiesCacheTtlSeconds = 24 * 60 * 60;
    public const int TileMemoryCacheMax = 512;

    public const string OsmCoreNodesUrl = "https://api.openstreetmap.org/api/0.6/nodes.json";
    public const string NominatimSearchUrl = "https://nominatim.openstreetmap.org/search";
    public const string NominatimReverseUrl = "https://nominatim.openstreetmap.org/reverse";

    public static readonly string[] OverpassEndpoints =
    {
        "https://overpass-api.de/api/interpreter",
        "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
    };

    private const string OverpassWorldCitiesQuery =
        "[out:json][timeout:18];\nnode[\"place\"=\"city\"][\"population\"~\"^([1-9][0-9]{6}|[1-5][0-9]{7})$\"];\nout body;";

    private const string OverpassUsCitiesQuery =
        "[out:json][timeout:18];\narea[\"ISO3166-1\"=\"US\"][admin_level=2]->.us;\nnode[\"place\"=\"city\"][\"population\"~\"^([1-9][0-9]{5}|[1-9][0-9]{6})$\"](area.us);\nout body;";

    public static readonly IReadOnlyDictionary<string, TileLayerConfig> TileLayers =
        new Dictionary<string, TileLayerConfig>(StringComparer.Ordinal)
        {
            ["osm"] = new(
                "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
                "png",
                "image/png",
                19),
            ["satellite"] = new(
                "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
                "jpg",
                "image/jpeg",
                18),
            ["hybrid_labels"] = new(
                "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}",
                "png",
                "image/png",
                18),
        };

    private static readonly JsonSerializerOptions JsonWriteOptions = new()
    {
        WriteIndented = true,
    };

    private readonly HttpClient _httpClient;
    private readonly OsmClientOptions _options;
    private readonly string _cacheDir;
    private readonly string _tilesDir;

    private readonly SemaphoreSlim _citiesLock = new(1, 1);
    private readonly SemaphoreSlim _nominatimLock = new(1, 1);
    private long _lastNominatimTimestamp;

    private readonly object _tileLock = new();
    private readonly Dictionary<(string Layer, int Z, int X, int Y), LinkedListNode<((string Layer, int Z, int X, int Y) Key, byte[] Data)>> _tileMem = new();
    private readonly LinkedList<((string Layer, int Z, int X, int Y) Key, byte[] Data)> _tileLru = new();

    public OsmClientService(HttpClient httpClient, IOptions<OsmClientOptions> options)
    {
        _httpClient = httpClient;
        _options = options.Value;

        if (!_httpClient.DefaultRequestHeaders.UserAgent.Any())
        {
            _httpClient.DefaultRequestHeaders.TryAddWithoutValidation("User-Agent", _options.UserAgent);
        }

        _cacheDir = !string.IsNullOrWhiteSpace(_options.CacheDir)
            ? _options.CacheDir
            : Path.Combine(Directory.GetCurrentDirectory(), ".cache");
        _tilesDir = Path.Combine(_cacheDir, "tiles");

        Directory.CreateDirectory(_cacheDir);
        Directory.CreateDirectory(_tilesDir);
    }

    public static string NormalizeScope(string? scope)
    {
        var normalized = (scope ?? "world").Trim().ToLowerInvariant();
        return normalized is "us" or "usa" or "united_states" or "united-states" ? "us" : "world";
    }

    // ------------------------------------------------------------------
    // Cities (OpenStreetMap Core API v0.6 + Overpass API)
    // ------------------------------------------------------------------
    private string GetCitiesCacheFile(string scope) => Path.Combine(_cacheDir, $"osm_cities_{scope}.json");

    public async Task<CitiesResponse> GetTopCitiesAsync(
        int limit = DefaultCitiesLimit,
        string scope = "world",
        bool forceRefresh = false,
        CancellationToken cancellationToken = default)
    {
        limit = Math.Clamp(limit, 1, MaxCitiesLimit);
        scope = NormalizeScope(scope);

        await _citiesLock.WaitAsync(cancellationToken);
        try
        {
            var cached = LoadCachedCities(scope);
            if (cached is not null && !forceRefresh)
            {
                var age = NowUnixSeconds() - cached.FetchedAt;
                if (age < CitiesCacheTtlSeconds && cached.Cities.Count >= limit)
                {
                    return SliceCitiesPayload(cached, limit, scope);
                }
            }

            CachedCitiesData? livePayload;
            if (limit <= 50)
            {
                livePayload = await FetchCitiesFromOsmCoreApiAsync(scope, cancellationToken);
                if (livePayload is null)
                {
                    livePayload = await FetchCitiesFromOverpassAsync(scope, cancellationToken);
                }
            }
            else
            {
                livePayload = await FetchCitiesFromOverpassAsync(scope, cancellationToken);
                if (livePayload is null || livePayload.Cities.Count < limit)
                {
                    var corePayload = await FetchCitiesFromOsmCoreApiAsync(scope, cancellationToken);
                    var baseLive = (livePayload is not null && livePayload.Cities.Count >= (corePayload?.Cities.Count ?? 0))
                        ? livePayload
                        : corePayload;
                    if (baseLive is not null)
                    {
                        livePayload = MergeWithFallback(baseLive, scope);
                    }
                }
            }

            if (livePayload is not null)
            {
                if (forceRefresh || cached is null || livePayload.Cities.Count >= cached.Cities.Count)
                {
                    SaveCachedCities(scope, livePayload);
                }
                return SliceCitiesPayload(livePayload, limit, scope);
            }

            if (cached is not null && cached.Cities.Count >= limit)
            {
                var stale = cached with { Source = "cached_osm_api" };
                return SliceCitiesPayload(stale, limit, scope);
            }

            var fallbackPayload = BuildFallbackPayload(scope);
            return SliceCitiesPayload(fallbackPayload, limit, scope);
        }
        finally
        {
            _citiesLock.Release();
        }
    }

    private async Task<CachedCitiesData?> FetchCitiesFromOsmCoreApiAsync(string scope, CancellationToken cancellationToken)
    {
        var nodeMap = scope == "us" ? CityFallbackData.UsCityOsmNodes : CityFallbackData.MajorCityOsmNodes;
        var nodeIds = string.Join(",", nodeMap.Keys);
        var url = $"{OsmCoreNodesUrl}?nodes={Uri.EscapeDataString(nodeIds)}";

        try
        {
            using var cts = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
            cts.CancelAfter(TimeSpan.FromSeconds(10));
            using var resp = await _httpClient.GetAsync(url, cts.Token);
            if (!resp.IsSuccessStatusCode)
                return null;

            await using var stream = await resp.Content.ReadAsStreamAsync(cts.Token);
            using var doc = await JsonDocument.ParseAsync(stream, cancellationToken: cts.Token);
            if (!doc.RootElement.TryGetProperty("elements", out var elements))
                return null;

            var parsed = NormalizeOverpassElements(elements, scope, MaxCitiesLimit);
            if (parsed.Count >= 25)
            {
                return new CachedCitiesData
                {
                    Scope = scope,
                    Source = "live_osm_api",
                    SourceLabel = "OpenStreetMap API v0.6 (Live)",
                    Endpoint = OsmCoreNodesUrl,
                    FetchedAt = NowUnixSeconds(),
                    Cities = parsed.Take(MaxCitiesLimit).ToList(),
                };
            }
        }
        catch (Exception) when (!cancellationToken.IsCancellationRequested)
        {
            return null;
        }

        return null;
    }

    private async Task<CachedCitiesData?> FetchCitiesFromOverpassAsync(string scope, CancellationToken cancellationToken)
    {
        var query = scope == "us" ? OverpassUsCitiesQuery : OverpassWorldCitiesQuery;
        foreach (var endpoint in OverpassEndpoints)
        {
            try
            {
                using var cts = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
                cts.CancelAfter(TimeSpan.FromSeconds(18));
                using var content = new FormUrlEncodedContent(new[]
                {
                    new KeyValuePair<string, string>("data", query),
                });
                using var resp = await _httpClient.PostAsync(endpoint, content, cts.Token);
                if (!resp.IsSuccessStatusCode)
                    continue;

                await using var stream = await resp.Content.ReadAsStreamAsync(cts.Token);
                using var doc = await JsonDocument.ParseAsync(stream, cancellationToken: cts.Token);
                if (!doc.RootElement.TryGetProperty("elements", out var elements))
                    continue;

                var parsed = NormalizeOverpassElements(elements, scope, MaxCitiesLimit);
                if (parsed.Count >= 25)
                {
                    return new CachedCitiesData
                    {
                        Scope = scope,
                        Source = "live_osm_overpass",
                        SourceLabel = "OpenStreetMap Overpass API (Live)",
                        Endpoint = endpoint,
                        FetchedAt = NowUnixSeconds(),
                        Cities = parsed.Take(MaxCitiesLimit).ToList(),
                    };
                }
            }
            catch (Exception) when (!cancellationToken.IsCancellationRequested)
            {
                continue;
            }
        }

        return null;
    }

    public static List<CityRecord> NormalizeOverpassElements(
        JsonElement elements,
        string scope = "world",
        int maxResults = MaxCitiesLimit)
    {
        if (elements.ValueKind != JsonValueKind.Array)
            return new List<CityRecord>();

        var nodeLabels = scope == "us" ? CityFallbackData.UsCityOsmNodes : CityFallbackData.MajorCityOsmNodes;
        var candidates = new List<CityRecord>();

        foreach (var elem in elements.EnumerateArray())
        {
            if (!elem.TryGetProperty("type", out var typeProp) || typeProp.GetString() != "node")
                continue;
            if (!elem.TryGetProperty("lat", out var latProp) || latProp.ValueKind != JsonValueKind.Number)
                continue;
            if (!elem.TryGetProperty("lon", out var lonProp) || lonProp.ValueKind != JsonValueKind.Number)
                continue;
            if (!elem.TryGetProperty("id", out var idProp) || !idProp.TryGetInt64(out var osmId))
                continue;

            var hasTags = elem.TryGetProperty("tags", out var tags) && tags.ValueKind == JsonValueKind.Object;
            var popRaw = hasTags ? GetJsonString(tags, "population") : null;
            var pop = GeoParser.ParsePopulation(popRaw);
            if (!pop.HasValue)
                continue;

            var localName = (hasTags ? GetJsonString(tags, "name") : null)?.Trim() ?? string.Empty;
            var enName = (
                (hasTags ? GetJsonString(tags, "name:en") : null)
                ?? (hasTags ? GetJsonString(tags, "int_name") : null)
                ?? localName).Trim();
            if (string.IsNullOrEmpty(enName))
                continue;

            string country;
            if (scope == "us")
            {
                var stateTag = (
                    (hasTags ? GetJsonString(tags, "is_in:state") : null)
                    ?? (hasTags ? GetJsonString(tags, "addr:state") : null)
                    ?? string.Empty).Trim();

                if (CityFallbackData.UsCityOsmNodes.TryGetValue(osmId, out var knownUs))
                    country = knownUs;
                else if (!string.IsNullOrEmpty(stateTag))
                    country = $"{stateTag}, USA";
                else
                    country = "United States";
            }
            else
            {
                country = (
                    (hasTags ? GetJsonString(tags, "is_in:country") : null)
                    ?? (hasTags ? GetJsonString(tags, "addr:country") : null)
                    ?? (hasTags ? GetJsonString(tags, "is_in:country_code") : null)
                    ?? (nodeLabels.TryGetValue(osmId, out var known) ? known : string.Empty)).Trim();
            }

            candidates.Add(new CityRecord
            {
                OsmId = osmId,
                Name = enName,
                LocalName = string.IsNullOrEmpty(localName) ? enName : localName,
                Country = country,
                Population = pop.Value,
                Lat = Math.Round(latProp.GetDouble(), 6),
                Lon = Math.Round(lonProp.GetDouble(), 6),
            });
        }

        candidates.Sort((a, b) => b.Population.CompareTo(a.Population));

        var dedupKm = scope == "us" ? 5.0 : 20.0;
        var deduped = new List<CityRecord>();
        var seenNames = new HashSet<string>(StringComparer.Ordinal);

        foreach (var city in candidates)
        {
            var key = scope == "us" && !string.IsNullOrEmpty(city.Country)
                ? $"{city.Name.ToLowerInvariant()}|{city.Country.ToLowerInvariant()}"
                : city.Name.ToLowerInvariant();
            if (!seenNames.Add(key))
                continue;

            var tooClose = deduped.Any(ex => GeoParser.HaversineKm(city.Lat, city.Lon, ex.Lat, ex.Lon) < dedupKm);
            if (tooClose)
                continue;

            deduped.Add(city with { Rank = deduped.Count + 1 });
            if (deduped.Count >= maxResults)
                break;
        }

        return deduped;
    }

    public static CachedCitiesData MergeWithFallback(CachedCitiesData livePayload, string scope = "world")
    {
        var dedupKm = scope == "us" ? 5.0 : 20.0;
        var merged = new List<CityRecord>(livePayload.Cities);
        var seenIds = new HashSet<long>(merged.Select(c => c.OsmId));
        var seenKeys = new HashSet<string>(
            merged.Select(c => scope == "us" && !string.IsNullOrEmpty(c.Country)
                ? $"{c.Name.ToLowerInvariant()}|{c.Country.ToLowerInvariant()}"
                : c.Name.ToLowerInvariant()),
            StringComparer.Ordinal);

        var fallbackList = scope == "us" ? CityFallbackData.FallbackUsCities : CityFallbackData.FallbackWorldCities;
        foreach (var item in fallbackList.OrderByDescending(c => c.Population))
        {
            if (merged.Count >= MaxCitiesLimit)
                break;
            if (seenIds.Contains(item.OsmId))
                continue;

            var key = scope == "us" && !string.IsNullOrEmpty(item.Country)
                ? $"{item.Name.ToLowerInvariant()}|{item.Country.ToLowerInvariant()}"
                : item.Name.ToLowerInvariant();
            if (seenKeys.Contains(key))
                continue;
            if (merged.Any(ex => GeoParser.HaversineKm(item.Lat, item.Lon, ex.Lat, ex.Lon) < dedupKm))
                continue;

            seenIds.Add(item.OsmId);
            seenKeys.Add(key);
            merged.Add(item);
        }

        merged.Sort((a, b) => b.Population.CompareTo(a.Population));
        var ranked = merged
            .Take(MaxCitiesLimit)
            .Select((rec, idx) => rec with { Rank = idx + 1 })
            .ToList();

        var baseLabel = string.IsNullOrWhiteSpace(livePayload.SourceLabel)
            ? "OpenStreetMap API"
            : livePayload.SourceLabel;

        return new CachedCitiesData
        {
            Scope = scope,
            Source = string.IsNullOrWhiteSpace(livePayload.Source) ? "live_osm_api" : livePayload.Source,
            SourceLabel = $"{baseLabel} + Snapshot",
            Endpoint = string.IsNullOrWhiteSpace(livePayload.Endpoint) ? OsmCoreNodesUrl : livePayload.Endpoint,
            FetchedAt = livePayload.FetchedAt > 0 ? livePayload.FetchedAt : NowUnixSeconds(),
            Cities = ranked,
        };
    }

    private static CachedCitiesData BuildFallbackPayload(string scope)
    {
        var sourceList = scope == "us" ? CityFallbackData.FallbackUsCities : CityFallbackData.FallbackWorldCities;
        var cities = sourceList
            .OrderByDescending(c => c.Population)
            .Take(MaxCitiesLimit)
            .Select((item, idx) => item with { Rank = idx + 1 })
            .ToList();

        return new CachedCitiesData
        {
            Scope = scope,
            Source = "osm_fallback_snapshot",
            SourceLabel = "OpenStreetMap City Snapshot (Offline Fallback)",
            Endpoint = OsmCoreNodesUrl,
            FetchedAt = NowUnixSeconds(),
            Cities = cities,
        };
    }

    private static CitiesResponse SliceCitiesPayload(CachedCitiesData payload, int limit, string scope)
    {
        var sliced = payload.Cities.Take(limit).ToList();
        return new CitiesResponse
        {
            Scope = scope,
            Source = payload.Source,
            SourceLabel = payload.SourceLabel,
            Endpoint = payload.Endpoint,
            FetchedAt = payload.FetchedAt,
            TotalAvailable = payload.Cities.Count,
            Count = sliced.Count,
            Attribution = "© OpenStreetMap contributors",
            Cities = sliced,
        };
    }

    private CachedCitiesData? LoadCachedCities(string scope)
    {
        var cachePath = GetCitiesCacheFile(scope);
        if (!File.Exists(cachePath))
            return null;

        try
        {
            var json = File.ReadAllText(cachePath);
            var data = JsonSerializer.Deserialize<CachedCitiesData>(json);
            if (data?.Cities is { Count: >= 25 })
                return data;
        }
        catch
        {
            return null;
        }

        return null;
    }

    private void SaveCachedCities(string scope, CachedCitiesData payload)
    {
        try
        {
            var json = JsonSerializer.Serialize(payload, JsonWriteOptions);
            File.WriteAllText(GetCitiesCacheFile(scope), json);
        }
        catch
        {
            // Ignore cache write errors gracefully
        }
    }

    // ------------------------------------------------------------------
    // Search & Reverse Geocoding (Nominatim API)
    // ------------------------------------------------------------------
    private async Task RespectNominatimRateLimitAsync(CancellationToken cancellationToken)
    {
        if (!_options.RespectNominatimRateLimit)
            return;

        await _nominatimLock.WaitAsync(cancellationToken);
        try
        {
            var now = Stopwatch.GetTimestamp();
            if (_lastNominatimTimestamp > 0)
            {
                var elapsedSec = (double)(now - _lastNominatimTimestamp) / Stopwatch.Frequency;
                if (elapsedSec < 1.05)
                {
                    await Task.Delay(TimeSpan.FromSeconds(1.05 - elapsedSec), cancellationToken);
                }
            }
            _lastNominatimTimestamp = Stopwatch.GetTimestamp();
        }
        finally
        {
            _nominatimLock.Release();
        }
    }

    public async Task<SearchResponse> SearchLocationAsync(string? query, CancellationToken cancellationToken = default)
    {
        var text = (query ?? string.Empty).Trim();
        if (string.IsNullOrEmpty(text))
        {
            return new SearchResponse
            {
                Mode = "error",
                Error = "Enter a location name or latitude, longitude.",
            };
        }

        var coords = GeoParser.ParseLatLon(text);
        if (coords.HasValue)
        {
            var (lat, lon) = coords.Value;
            var label = string.Create(CultureInfo.InvariantCulture, $"{lat:F5}, {lon:F5}");
            var reverseInfo = await ReverseGeocodeAsync(lat, lon, cancellationToken);
            var displayName = !string.IsNullOrWhiteSpace(reverseInfo.DisplayName) ? reverseInfo.DisplayName : label;
            var shortName = !string.IsNullOrWhiteSpace(reverseInfo.ShortName) ? reverseInfo.ShortName : "Direct Coordinates";

            return new SearchResponse
            {
                Mode = "coordinates",
                Query = text,
                Results = new List<SearchResultItem>
                {
                    new()
                    {
                        Name = displayName,
                        ShortName = shortName,
                        Lat = lat,
                        Lon = lon,
                        Zoom = 13,
                        Type = "coordinates",
                        OsmId = reverseInfo.OsmId,
                        OsmType = reverseInfo.OsmType,
                    },
                },
                Attribution = "© OpenStreetMap contributors",
            };
        }

        await RespectNominatimRateLimitAsync(cancellationToken);
        try
        {
            var url = $"{NominatimSearchUrl}?q={Uri.EscapeDataString(text)}&format=jsonv2&addressdetails=1&limit=6&accept-language=en";
            using var cts = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
            cts.CancelAfter(TimeSpan.FromSeconds(15));
            using var resp = await _httpClient.GetAsync(url, cts.Token);
            resp.EnsureSuccessStatusCode();

            await using var stream = await resp.Content.ReadAsStreamAsync(cts.Token);
            using var doc = await JsonDocument.ParseAsync(stream, cancellationToken: cts.Token);

            var formatted = new List<SearchResultItem>();
            if (doc.RootElement.ValueKind == JsonValueKind.Array)
            {
                foreach (var item in doc.RootElement.EnumerateArray())
                {
                    var latStr = GetJsonString(item, "lat");
                    var lonStr = GetJsonString(item, "lon");
                    if (!double.TryParse(latStr, NumberStyles.Float, CultureInfo.InvariantCulture, out var lat) ||
                        !double.TryParse(lonStr, NumberStyles.Float, CultureInfo.InvariantCulture, out var lon))
                    {
                        continue;
                    }

                    List<string>? bbox = null;
                    if (item.TryGetProperty("boundingbox", out var bboxEl) && bboxEl.ValueKind == JsonValueKind.Array)
                    {
                        bbox = bboxEl.EnumerateArray()
                            .Select(e => e.ValueKind == JsonValueKind.String ? e.GetString() ?? "" : e.GetRawText())
                            .ToList();
                    }

                    var placeType = GetJsonString(item, "type") ?? string.Empty;
                    var zoom = GeoParser.ZoomFromBbox(bbox, placeType);
                    var displayName = GetJsonString(item, "display_name") ?? text;
                    var rawName = GetJsonString(item, "name");
                    var shortName = !string.IsNullOrWhiteSpace(rawName)
                        ? rawName
                        : displayName.Split(',')[0].Trim();

                    formatted.Add(new SearchResultItem
                    {
                        Name = displayName,
                        ShortName = shortName,
                        Lat = Math.Round(lat, 6),
                        Lon = Math.Round(lon, 6),
                        Zoom = zoom,
                        Type = !string.IsNullOrWhiteSpace(placeType)
                            ? placeType
                            : (GetJsonString(item, "class") ?? "place"),
                        OsmId = GetJsonInt64(item, "osm_id"),
                        OsmType = GetJsonString(item, "osm_type"),
                        BoundingBox = bbox,
                    });
                }
            }

            return new SearchResponse
            {
                Mode = "location",
                Query = text,
                Results = formatted,
                Attribution = "© OpenStreetMap contributors",
            };
        }
        catch (Exception ex) when (!cancellationToken.IsCancellationRequested)
        {
            return new SearchResponse
            {
                Mode = "error",
                Error = $"OpenStreetMap Nominatim search failed: {ex.Message}",
            };
        }
    }

    public async Task<ReverseGeocodeInfo> ReverseGeocodeAsync(
        double lat,
        double lon,
        CancellationToken cancellationToken = default)
    {
        await RespectNominatimRateLimitAsync(cancellationToken);
        try
        {
            var url = string.Create(
                CultureInfo.InvariantCulture,
                $"{NominatimReverseUrl}?lat={lat}&lon={lon}&format=jsonv2&accept-language=en");
            using var cts = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
            cts.CancelAfter(TimeSpan.FromSeconds(10));
            using var resp = await _httpClient.GetAsync(url, cts.Token);
            if (!resp.IsSuccessStatusCode)
                return new ReverseGeocodeInfo();

            await using var stream = await resp.Content.ReadAsStreamAsync(cts.Token);
            using var doc = await JsonDocument.ParseAsync(stream, cancellationToken: cts.Token);
            var root = doc.RootElement;
            if (root.ValueKind != JsonValueKind.Object || root.TryGetProperty("error", out _))
                return new ReverseGeocodeInfo();

            var displayName = GetJsonString(root, "display_name") ?? string.Empty;
            var hasAddr = root.TryGetProperty("address", out var addr) && addr.ValueKind == JsonValueKind.Object;

            var shortName = FirstNonEmpty(
                GetJsonString(root, "name"),
                hasAddr ? GetJsonString(addr, "city") : null,
                hasAddr ? GetJsonString(addr, "town") : null,
                hasAddr ? GetJsonString(addr, "village") : null,
                hasAddr ? GetJsonString(addr, "state") : null,
                hasAddr ? GetJsonString(addr, "country") : null,
                !string.IsNullOrEmpty(displayName) ? displayName.Split(',')[0].Trim() : null);

            return new ReverseGeocodeInfo
            {
                DisplayName = displayName,
                ShortName = shortName,
                OsmId = GetJsonInt64(root, "osm_id"),
                OsmType = GetJsonString(root, "osm_type"),
            };
        }
        catch (Exception) when (!cancellationToken.IsCancellationRequested)
        {
            return new ReverseGeocodeInfo();
        }
    }

    // ------------------------------------------------------------------
    // Map Tiles (OSM Standard + Esri World Imagery / Hybrid Labels with local cache)
    // ------------------------------------------------------------------
    public bool IsValidTileLayer(string layer) => TileLayers.ContainsKey(layer);

    public string? GetTileContentType(string layer = "osm") =>
        TileLayers.TryGetValue(layer, out var cfg) ? cfg.ContentType : null;

    public async Task<byte[]?> GetTileAsync(
        int z,
        int x,
        int y,
        string layer = "osm",
        CancellationToken cancellationToken = default)
    {
        if (!TileLayers.TryGetValue(layer, out var cfg))
            return null;
        if (z < 0 || z > cfg.MaxZoom)
            return null;

        var maxTile = 1 << z;
        if (x < 0 || x >= maxTile || y < 0 || y >= maxTile)
            return null;

        var key = (layer, z, x, y);
        lock (_tileLock)
        {
            if (_tileMem.TryGetValue(key, out var node))
            {
                _tileLru.Remove(node);
                _tileLru.AddLast(node);
                return node.Value.Data;
            }
        }

        var tilePath = layer == "osm"
            ? Path.Combine(_tilesDir, z.ToString(CultureInfo.InvariantCulture), x.ToString(CultureInfo.InvariantCulture), $"{y}.{cfg.Ext}")
            : Path.Combine(_tilesDir, layer, z.ToString(CultureInfo.InvariantCulture), x.ToString(CultureInfo.InvariantCulture), $"{y}.{cfg.Ext}");

        if (File.Exists(tilePath))
        {
            try
            {
                var diskBytes = await File.ReadAllBytesAsync(tilePath, cancellationToken);
                if (diskBytes.Length > 0)
                {
                    RememberTile(key, diskBytes);
                    return diskBytes;
                }
            }
            catch
            {
                // Fall through to upstream fetch
            }
        }

        var url = cfg.UrlTemplate
            .Replace("{z}", z.ToString(CultureInfo.InvariantCulture), StringComparison.Ordinal)
            .Replace("{x}", x.ToString(CultureInfo.InvariantCulture), StringComparison.Ordinal)
            .Replace("{y}", y.ToString(CultureInfo.InvariantCulture), StringComparison.Ordinal);

        byte[] data;
        try
        {
            using var cts = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
            cts.CancelAfter(TimeSpan.FromSeconds(12));
            using var resp = await _httpClient.GetAsync(url, cts.Token);
            if (!resp.IsSuccessStatusCode)
                return null;
            data = await resp.Content.ReadAsByteArrayAsync(cts.Token);
            if (data.Length == 0)
                return null;
        }
        catch (Exception) when (!cancellationToken.IsCancellationRequested)
        {
            return null;
        }

        try
        {
            var dir = Path.GetDirectoryName(tilePath);
            if (!string.IsNullOrEmpty(dir))
                Directory.CreateDirectory(dir);
            await File.WriteAllBytesAsync(tilePath, data, cancellationToken);
        }
        catch
        {
            // Ignore disk cache write errors
        }

        RememberTile(key, data);
        return data;
    }

    private void RememberTile((string Layer, int Z, int X, int Y) key, byte[] data)
    {
        lock (_tileLock)
        {
            if (_tileMem.TryGetValue(key, out var existing))
            {
                _tileLru.Remove(existing);
            }

            var node = _tileLru.AddLast((key, data));
            _tileMem[key] = node;

            while (_tileMem.Count > TileMemoryCacheMax && _tileLru.First is not null)
            {
                var oldest = _tileLru.First;
                _tileLru.RemoveFirst();
                _tileMem.Remove(oldest.Value.Key);
            }
        }
    }

    private static double NowUnixSeconds() => DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() / 1000.0;

    private static string? GetJsonString(JsonElement obj, string propertyName)
    {
        if (!obj.TryGetProperty(propertyName, out var prop))
            return null;
        return prop.ValueKind switch
        {
            JsonValueKind.String => prop.GetString(),
            JsonValueKind.Number => prop.GetRawText(),
            _ => null,
        };
    }

    private static long? GetJsonInt64(JsonElement obj, string propertyName)
    {
        if (!obj.TryGetProperty(propertyName, out var prop))
            return null;
        if (prop.ValueKind == JsonValueKind.Number && prop.TryGetInt64(out var val))
            return val;
        if (prop.ValueKind == JsonValueKind.String && long.TryParse(prop.GetString(), NumberStyles.Integer, CultureInfo.InvariantCulture, out var parsed))
            return parsed;
        return null;
    }

    private static string FirstNonEmpty(params string?[] candidates)
    {
        foreach (var c in candidates)
        {
            if (!string.IsNullOrWhiteSpace(c))
                return c.Trim();
        }
        return string.Empty;
    }
}
