using System.Net;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using OsmCities.Api.Models;
using OsmCities.Api.Services;

namespace OsmCities.Api.Tests;

public class ParsingAndNormalizationTests
{
    [Fact]
    public void ParsePopulation_HandlesCommonOsmFormats()
    {
        Assert.Equal(24870895, GeoParser.ParsePopulation("24870895"));
        Assert.Equal(12442373, GeoParser.ParsePopulation("12,442,373"));
        Assert.Equal(9668465, GeoParser.ParsePopulation("9 668 465 (2023)"));
        Assert.Equal(8804190, GeoParser.ParsePopulation("~8,804,190"));
        Assert.Null(GeoParser.ParsePopulation(""));
        Assert.Null(GeoParser.ParsePopulation("unknown"));
        Assert.Null(GeoParser.ParsePopulation("999999999"));
    }

    [Fact]
    public void ParseLatLon_HandlesFormatsAndBounds()
    {
        Assert.Equal((40.7128, -74.006), GeoParser.ParseLatLon("40.7128, -74.0060"));
        Assert.Equal((35.6762, 139.6503), GeoParser.ParseLatLon("35.6762 139.6503"));
        Assert.Equal((40.7128, -74.006), GeoParser.ParseLatLon("40.7128° N, 74.0060° W"));
        Assert.Equal((40.7128, -74.006), GeoParser.ParseLatLon("74.0060 W, 40.7128 N"));
        Assert.Equal((-33.8688, 151.2093), GeoParser.ParseLatLon("lat: -33.8688, lon: 151.2093"));
        Assert.Null(GeoParser.ParseLatLon("Tokyo, Japan"));
        Assert.Null(GeoParser.ParseLatLon("95.0, 10.0"));
        Assert.Null(GeoParser.ParseLatLon("10.0, 200.0"));
    }

    [Fact]
    public void NormalizeOverpassElements_DedupsAndRanks()
    {
        const string json = """
        [
            {
                "type": "node",
                "id": 1,
                "lat": 35.68,
                "lon": 139.76,
                "tags": {"name": "東京都", "name:en": "Tokyo", "population": "14094034", "is_in:country": "Japan"}
            },
            {
                "type": "node",
                "id": 2,
                "lat": 35.69,
                "lon": 139.77,
                "tags": {"name": "Tokyo Duplicate", "population": "10000000"}
            },
            {
                "type": "node",
                "id": 3,
                "lat": 31.23,
                "lon": 121.47,
                "tags": {"name": "上海市", "name:en": "Shanghai", "population": "24,870,895", "addr:country": "CN"}
            }
        ]
        """;

        using var doc = JsonDocument.Parse(json);
        var cities = OsmClientService.NormalizeOverpassElements(doc.RootElement);

        Assert.Equal(2, cities.Count);
        Assert.Equal("Shanghai", cities[0].Name);
        Assert.Equal(1, cities[0].Rank);
        Assert.Equal("Tokyo", cities[1].Name);
        Assert.Equal(2, cities[1].Rank);
    }

    [Fact]
    public void MergeWithFallback_Reaches200SortedForWorldAndUs()
    {
        var partialLive = new CachedCitiesData
        {
            Scope = "world",
            Source = "live_osm_api",
            SourceLabel = "OpenStreetMap API v0.6 (Live)",
            Cities = new List<CityRecord>
            {
                new()
                {
                    OsmId = 25107185,
                    Name = "Shanghai",
                    LocalName = "上海市",
                    Country = "China",
                    Population = 24870895,
                    Lat = 31.232344,
                    Lon = 121.469102,
                    Rank = 1,
                }
            }
        };

        var mergedWorld = OsmClientService.MergeWithFallback(partialLive, "world");
        Assert.Equal(200, mergedWorld.Cities.Count);
        var worldPops = mergedWorld.Cities.Select(c => c.Population).ToList();
        Assert.Equal(worldPops.OrderByDescending(p => p).ToList(), worldPops);
        Assert.Equal(1, mergedWorld.Cities[0].Rank);
        Assert.Equal(200, mergedWorld.Cities[^1].Rank);

        var mergedUs = OsmClientService.MergeWithFallback(new CachedCitiesData { Scope = "us" }, "us");
        Assert.Equal(200, mergedUs.Cities.Count);
        var usPops = mergedUs.Cities.Select(c => c.Population).ToList();
        Assert.Equal(usPops.OrderByDescending(p => p).ToList(), usPops);
    }
}

public sealed class MockHttpMessageHandler : HttpMessageHandler
{
    public Func<HttpRequestMessage, HttpResponseMessage> Responder { get; set; } =
        _ => new HttpResponseMessage(HttpStatusCode.ServiceUnavailable);

    public List<Uri> RequestedUris { get; } = new();

    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        if (request.RequestUri is not null)
            RequestedUris.Add(request.RequestUri);
        return Task.FromResult(Responder(request));
    }
}

public sealed class OsmApiFactory : WebApplicationFactory<Program>, IDisposable
{
    public string TempCacheDir { get; } = Path.Combine(Path.GetTempPath(), $"osmCities_test_{Guid.NewGuid():N}");
    public MockHttpMessageHandler MockHandler { get; } = new();

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        Directory.CreateDirectory(TempCacheDir);

        builder.ConfigureServices(services =>
        {
            services.PostConfigure<OsmClientOptions>(opts =>
            {
                opts.CacheDir = TempCacheDir;
                opts.RespectNominatimRateLimit = false;
            });

            services.RemoveAll<OsmClientService>();
            services.RemoveAll<IOsmClient>();

            services.AddSingleton(sp =>
            {
                var httpClient = new HttpClient(MockHandler);
                var opts = sp.GetRequiredService<Microsoft.Extensions.Options.IOptions<OsmClientOptions>>();
                return new OsmClientService(httpClient, opts);
            });
            services.AddSingleton<IOsmClient>(sp => sp.GetRequiredService<OsmClientService>());
        });
    }

    protected override void Dispose(bool disposing)
    {
        base.Dispose(disposing);
        if (disposing && Directory.Exists(TempCacheDir))
        {
            try { Directory.Delete(TempCacheDir, recursive: true); } catch { }
        }
    }
}

public class ApiIntegrationTests
{
    [Fact]
    public async Task HealthEndpoint_ReturnsOsmCitiesNet()
    {
        using var factory = new OsmApiFactory();
        using var client = factory.CreateClient();

        var rootResp = await client.GetAsync("/");
        rootResp.EnsureSuccessStatusCode();
        var html = await rootResp.Content.ReadAsStringAsync();
        Assert.Contains("<title>osmCities.NET</title>", html);
        Assert.Contains("<app-root></app-root>", html);

        var resp = await client.GetAsync("/api/health");
        resp.EnsureSuccessStatusCode();
        var json = await resp.Content.ReadAsStringAsync();
        using var doc = JsonDocument.Parse(json);

        Assert.Equal("osmCities.NET", doc.RootElement.GetProperty("app").GetString());
        Assert.Equal("ok", doc.RootElement.GetProperty("status").GetString());
    }

    [Fact]
    public async Task CitiesEndpoint_Supports25_50_100_200_ForWorldAndUs()
    {
        using var factory = new OsmApiFactory();
        using var client = factory.CreateClient();

        // Default limit is 25
        var defaultJson = await client.GetStringAsync("/api/cities");
        using (var doc = JsonDocument.Parse(defaultJson))
        {
            Assert.Equal("world", doc.RootElement.GetProperty("scope").GetString());
            Assert.Equal(25, doc.RootElement.GetProperty("count").GetInt32());
            Assert.Equal(1, doc.RootElement.GetProperty("cities")[0].GetProperty("rank").GetInt32());
        }

        foreach (var limit in new[] { 25, 50, 100, 200 })
        {
            var worldJson = await client.GetStringAsync($"/api/cities?limit={limit}&scope=world");
            using (var doc = JsonDocument.Parse(worldJson))
            {
                var cities = doc.RootElement.GetProperty("cities");
                Assert.Equal("world", doc.RootElement.GetProperty("scope").GetString());
                Assert.Equal(limit, doc.RootElement.GetProperty("count").GetInt32());
                Assert.Equal(1, cities[0].GetProperty("rank").GetInt32());
                Assert.Equal(limit, cities[limit - 1].GetProperty("rank").GetInt32());
                Assert.True(cities[0].GetProperty("population").GetInt64() >= cities[limit - 1].GetProperty("population").GetInt64());
            }

            var usJson = await client.GetStringAsync($"/api/cities?limit={limit}&scope=us");
            using (var doc = JsonDocument.Parse(usJson))
            {
                var cities = doc.RootElement.GetProperty("cities");
                Assert.Equal("us", doc.RootElement.GetProperty("scope").GetString());
                Assert.Equal(limit, doc.RootElement.GetProperty("count").GetInt32());
                Assert.Equal("New York", cities[0].GetProperty("name").GetString());
                Assert.Contains("USA", cities[0].GetProperty("country").GetString());
                Assert.Equal(limit, cities[limit - 1].GetProperty("rank").GetInt32());
                Assert.True(cities[0].GetProperty("population").GetInt64() >= cities[limit - 1].GetProperty("population").GetInt64());
            }
        }
    }

    [Fact]
    public async Task SearchEndpoint_CoordinatesAndEmptyError()
    {
        using var factory = new OsmApiFactory();
        factory.MockHandler.Responder = req =>
        {
            if (req.RequestUri!.AbsoluteUri.Contains("nominatim.openstreetmap.org/reverse"))
            {
                const string revJson = """{"display_name":"Manhattan, New York, USA","name":"Manhattan","osm_id":123,"osm_type":"relation"}""";
                return new HttpResponseMessage(HttpStatusCode.OK)
                {
                    Content = new StringContent(revJson, Encoding.UTF8, "application/json")
                };
            }
            return new HttpResponseMessage(HttpStatusCode.NotFound);
        };

        using var client = factory.CreateClient();

        var emptyResp = await client.GetAsync("/api/search?q=");
        Assert.Equal(HttpStatusCode.BadRequest, emptyResp.StatusCode);

        var coordJson = await client.GetStringAsync("/api/search?q=40.7128,%20-74.0060");
        using var doc = JsonDocument.Parse(coordJson);
        Assert.Equal("coordinates", doc.RootElement.GetProperty("mode").GetString());
        var first = doc.RootElement.GetProperty("results")[0];
        Assert.Equal(40.7128, first.GetProperty("lat").GetDouble(), 4);
        Assert.Equal(-74.006, first.GetProperty("lon").GetDouble(), 4);
        Assert.Equal("Manhattan", first.GetProperty("short_name").GetString());
    }

    [Fact]
    public async Task TileProxy_CachesOsmTiles()
    {
        var fakePng = "\x89PNG\r\n\x1a\nfake"u8.ToArray();
        using var factory = new OsmApiFactory();
        factory.MockHandler.Responder = _ => new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new ByteArrayContent(fakePng)
        };

        using var client = factory.CreateClient();

        var first = await client.GetByteArrayAsync("/api/tiles/1/0/0.png");
        Assert.Equal(fakePng, first);

        // Second request hits memory/disk cache
        var second = await client.GetByteArrayAsync("/api/tiles/1/0/0.png");
        Assert.Equal(fakePng, second);
        Assert.Single(factory.MockHandler.RequestedUris);
    }

    [Fact]
    public async Task TileProxy_SatelliteAndHybridOrderCacheAnd404()
    {
        var fakeJpg = new byte[] { 0xFF, 0xD8, 0xFF, 0xE0, 0x01, 0x02 };
        var fakeLabelsPng = "\x89PNG\r\n\x1a\nfake-labels"u8.ToArray();

        using var factory = new OsmApiFactory();
        factory.MockHandler.Responder = req =>
        {
            var url = req.RequestUri!.AbsoluteUri;
            if (url.Contains("World_Imagery"))
                return new HttpResponseMessage(HttpStatusCode.OK) { Content = new ByteArrayContent(fakeJpg) };
            if (url.Contains("World_Boundaries_and_Places"))
                return new HttpResponseMessage(HttpStatusCode.OK) { Content = new ByteArrayContent(fakeLabelsPng) };
            return new HttpResponseMessage(HttpStatusCode.NotFound);
        };

        using var client = factory.CreateClient();

        var satResp = await client.GetAsync("/api/tiles/satellite/3/2/1.jpg");
        satResp.EnsureSuccessStatusCode();
        Assert.Equal("image/jpeg", satResp.Content.Headers.ContentType?.MediaType);
        Assert.Equal(fakeJpg, await satResp.Content.ReadAsByteArrayAsync());
        // Esri uses {z}/{y}/{x} order -> /tile/3/1/2
        Assert.Contains("/tile/3/1/2", factory.MockHandler.RequestedUris[0].AbsoluteUri);

        // Second satellite request hits cache
        var satResp2 = await client.GetByteArrayAsync("/api/tiles/satellite/3/2/1.jpg");
        Assert.Equal(fakeJpg, satResp2);
        Assert.Single(factory.MockHandler.RequestedUris);

        // Hybrid labels overlay
        var hybResp = await client.GetAsync("/api/tiles/hybrid_labels/3/2/1.png");
        hybResp.EnsureSuccessStatusCode();
        Assert.Equal("image/png", hybResp.Content.Headers.ContentType?.MediaType);
        Assert.Equal(fakeLabelsPng, await hybResp.Content.ReadAsByteArrayAsync());
        Assert.Contains("/tile/3/1/2", factory.MockHandler.RequestedUris[1].AbsoluteUri);
        Assert.Equal(2, factory.MockHandler.RequestedUris.Count);

        // Unknown tile layer should return 404
        var bogusResp = await client.GetAsync("/api/tiles/bogus_layer/1/0/0.png");
        Assert.Equal(HttpStatusCode.NotFound, bogusResp.StatusCode);
    }
}
