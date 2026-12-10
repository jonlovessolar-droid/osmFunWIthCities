using OsmCities.Api.Models;

namespace OsmCities.Api.Services;

public interface IOsmClient
{
    Task<CitiesResponse> GetTopCitiesAsync(
        int limit = 25,
        string scope = "world",
        bool forceRefresh = false,
        CancellationToken cancellationToken = default);

    Task<SearchResponse> SearchLocationAsync(
        string? query,
        CancellationToken cancellationToken = default);

    Task<ReverseGeocodeInfo> ReverseGeocodeAsync(
        double lat,
        double lon,
        CancellationToken cancellationToken = default);

    Task<byte[]?> GetTileAsync(
        int z,
        int x,
        int y,
        string layer = "osm",
        CancellationToken cancellationToken = default);

    string? GetTileContentType(string layer = "osm");
    bool IsValidTileLayer(string layer);
}
