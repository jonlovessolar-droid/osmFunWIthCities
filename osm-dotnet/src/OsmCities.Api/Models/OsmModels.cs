using System.Text.Json.Serialization;

namespace OsmCities.Api.Models;

public sealed record CityRecord
{
    [JsonPropertyName("osm_id")]
    public long OsmId { get; init; }

    [JsonPropertyName("name")]
    public string Name { get; init; } = string.Empty;

    [JsonPropertyName("local_name")]
    public string LocalName { get; init; } = string.Empty;

    [JsonPropertyName("country")]
    public string Country { get; init; } = string.Empty;

    [JsonPropertyName("population")]
    public long Population { get; init; }

    [JsonPropertyName("lat")]
    public double Lat { get; init; }

    [JsonPropertyName("lon")]
    public double Lon { get; init; }

    [JsonPropertyName("rank")]
    public int Rank { get; init; }
}

public sealed record CachedCitiesData
{
    [JsonPropertyName("scope")]
    public string Scope { get; init; } = "world";

    [JsonPropertyName("source")]
    public string Source { get; init; } = string.Empty;

    [JsonPropertyName("source_label")]
    public string SourceLabel { get; init; } = string.Empty;

    [JsonPropertyName("endpoint")]
    public string Endpoint { get; init; } = string.Empty;

    [JsonPropertyName("fetched_at")]
    public double FetchedAt { get; init; }

    [JsonPropertyName("cities")]
    public List<CityRecord> Cities { get; init; } = new();
}

public sealed record CitiesResponse
{
    [JsonPropertyName("scope")]
    public string Scope { get; init; } = "world";

    [JsonPropertyName("source")]
    public string Source { get; init; } = string.Empty;

    [JsonPropertyName("source_label")]
    public string SourceLabel { get; init; } = string.Empty;

    [JsonPropertyName("endpoint")]
    public string Endpoint { get; init; } = string.Empty;

    [JsonPropertyName("fetched_at")]
    public double FetchedAt { get; init; }

    [JsonPropertyName("total_available")]
    public int TotalAvailable { get; init; }

    [JsonPropertyName("count")]
    public int Count { get; init; }

    [JsonPropertyName("attribution")]
    public string Attribution { get; init; } = "© OpenStreetMap contributors";

    [JsonPropertyName("cities")]
    public List<CityRecord> Cities { get; init; } = new();
}

public sealed record SearchResultItem
{
    [JsonPropertyName("name")]
    public string Name { get; init; } = string.Empty;

    [JsonPropertyName("short_name")]
    public string ShortName { get; init; } = string.Empty;

    [JsonPropertyName("lat")]
    public double Lat { get; init; }

    [JsonPropertyName("lon")]
    public double Lon { get; init; }

    [JsonPropertyName("zoom")]
    public int Zoom { get; init; }

    [JsonPropertyName("type")]
    public string Type { get; init; } = "place";

    [JsonPropertyName("osm_id")]
    public long? OsmId { get; init; }

    [JsonPropertyName("osm_type")]
    public string? OsmType { get; init; }

    [JsonPropertyName("boundingbox")]
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public List<string>? BoundingBox { get; init; }
}

public sealed record SearchResponse
{
    [JsonPropertyName("mode")]
    public string Mode { get; init; } = string.Empty;

    [JsonPropertyName("query")]
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? Query { get; init; }

    [JsonPropertyName("error")]
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? Error { get; init; }

    [JsonPropertyName("results")]
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public List<SearchResultItem>? Results { get; init; }

    [JsonPropertyName("attribution")]
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? Attribution { get; init; }
}

public sealed record ReverseGeocodeInfo
{
    public string? DisplayName { get; init; }
    public string? ShortName { get; init; }
    public long? OsmId { get; init; }
    public string? OsmType { get; init; }
}

public sealed record ReverseGeocodeResponse
{
    [JsonPropertyName("lat")]
    public double Lat { get; init; }

    [JsonPropertyName("lon")]
    public double Lon { get; init; }

    [JsonPropertyName("display_name")]
    public string DisplayName { get; init; } = string.Empty;

    [JsonPropertyName("short_name")]
    public string ShortName { get; init; } = string.Empty;

    [JsonPropertyName("osm_id")]
    public long? OsmId { get; init; }

    [JsonPropertyName("osm_type")]
    public string? OsmType { get; init; }

    [JsonPropertyName("attribution")]
    public string Attribution { get; init; } = "© OpenStreetMap contributors";
}

public sealed record HealthResponse
{
    [JsonPropertyName("app")]
    public string App { get; init; } = "osmCities.NET";

    [JsonPropertyName("version")]
    public string Version { get; init; } = "1.0.0";

    [JsonPropertyName("status")]
    public string Status { get; init; } = "ok";
}

public sealed record TileLayerConfig(
    string UrlTemplate,
    string Ext,
    string ContentType,
    int MaxZoom);

public sealed class OsmClientOptions
{
    public string? CacheDir { get; set; }
    public string AppName { get; set; } = "osmCities.NET";
    public string Version { get; set; } = "1.0.0";
    public string UserAgent { get; set; } =
        "osmCities.NET/1.0.0 (https://www.openstreetmap.org/copyright; local .NET Core map explorer)";
    public bool RespectNominatimRateLimit { get; set; } = true;
}
