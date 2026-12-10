using System.Globalization;
using Microsoft.Extensions.Options;
using OsmCities.Api.Models;
using OsmCities.Api.Services;

var builder = WebApplication.CreateBuilder(args);

builder.Services.Configure<OsmClientOptions>(builder.Configuration.GetSection("OsmClient"));

builder.Services.AddHttpClient(nameof(OsmClientService), (sp, client) =>
{
    var opts = sp.GetRequiredService<IOptions<OsmClientOptions>>().Value;
    client.DefaultRequestHeaders.TryAddWithoutValidation("User-Agent", opts.UserAgent);
});

// Keep OsmClientService as a singleton so in-memory tile LRU cache and Nominatim rate-limiter persist across requests
builder.Services.AddSingleton<OsmClientService>(sp =>
{
    var factory = sp.GetRequiredService<IHttpClientFactory>();
    var httpClient = factory.CreateClient(nameof(OsmClientService));
    var opts = sp.GetRequiredService<IOptions<OsmClientOptions>>();
    return new OsmClientService(httpClient, opts);
});
builder.Services.AddSingleton<IOsmClient>(sp => sp.GetRequiredService<OsmClientService>());

builder.Services.AddCors(options =>
{
    options.AddPolicy("AngularDev", policy =>
    {
        policy.WithOrigins("http://localhost:4200", "http://127.0.0.1:4200")
              .AllowAnyHeader()
              .AllowAnyMethod();
    });
});

var app = builder.Build();

app.UseCors("AngularDev");
app.UseDefaultFiles();
app.UseStaticFiles();

// ------------------------------------------------------------------
// API Endpoints
// ------------------------------------------------------------------
app.MapGet("/api/health", (IOptions<OsmClientOptions> options) =>
{
    var opts = options.Value;
    return Results.Json(new HealthResponse
    {
        App = opts.AppName,
        Version = opts.Version,
        Status = "ok",
    });
});

app.MapGet("/api/cities", async (
    IOsmClient osmClient,
    string? limit,
    string? scope,
    string? refresh,
    CancellationToken ct) =>
{
    if (!int.TryParse(limit, NumberStyles.Integer, CultureInfo.InvariantCulture, out var parsedLimit))
    {
        parsedLimit = OsmClientService.DefaultCitiesLimit;
    }

    var normalizedScope = OsmClientService.NormalizeScope(scope);
    var forceRefresh = refresh?.Trim().ToLowerInvariant() is "1" or "true" or "yes";

    var payload = await osmClient.GetTopCitiesAsync(parsedLimit, normalizedScope, forceRefresh, ct);
    return Results.Json(payload);
});

app.MapGet("/api/search", async (
    IOsmClient osmClient,
    string? q,
    CancellationToken ct) =>
{
    var payload = await osmClient.SearchLocationAsync(q, ct);
    var statusCode = payload.Mode == "error" && string.IsNullOrWhiteSpace(q)
        ? StatusCodes.Status400BadRequest
        : StatusCodes.Status200OK;
    return Results.Json(payload, statusCode: statusCode);
});

app.MapGet("/api/reverse", async (
    IOsmClient osmClient,
    string? lat,
    string? lon,
    CancellationToken ct) =>
{
    if (!double.TryParse(lat, NumberStyles.Float, CultureInfo.InvariantCulture, out var parsedLat) ||
        !double.TryParse(lon, NumberStyles.Float, CultureInfo.InvariantCulture, out var parsedLon))
    {
        return Results.Json(new { error = "Invalid lat/lon parameters." }, statusCode: StatusCodes.Status400BadRequest);
    }

    if (parsedLat < -90.0 || parsedLat > 90.0 || parsedLon < -180.0 || parsedLon > 180.0)
    {
        return Results.Json(new { error = "Coordinates out of range." }, statusCode: StatusCodes.Status400BadRequest);
    }

    var info = await osmClient.ReverseGeocodeAsync(parsedLat, parsedLon, ct);
    var fallbackDisplay = string.Create(CultureInfo.InvariantCulture, $"{parsedLat:F5}, {parsedLon:F5}");
    return Results.Json(new ReverseGeocodeResponse
    {
        Lat = parsedLat,
        Lon = parsedLon,
        DisplayName = !string.IsNullOrWhiteSpace(info.DisplayName) ? info.DisplayName : fallbackDisplay,
        ShortName = !string.IsNullOrWhiteSpace(info.ShortName) ? info.ShortName : "Selected Coordinates",
        OsmId = info.OsmId,
        OsmType = info.OsmType,
        Attribution = "© OpenStreetMap contributors",
    });
});

app.MapGet("/api/tiles/{layer:regex(^[a-z_]+$)}/{z:int}/{x:int}/{y:int}.{ext:regex(^(png|jpg|jpeg)$)}", async (
    HttpContext httpContext,
    IOsmClient osmClient,
    string layer,
    int z,
    int x,
    int y,
    string ext,
    CancellationToken ct) =>
{
    if (!osmClient.IsValidTileLayer(layer))
    {
        return Results.NotFound("Unknown map tile layer");
    }

    var tileBytes = await osmClient.GetTileAsync(z, x, y, layer, ct);
    if (tileBytes is null)
    {
        return Results.StatusCode(StatusCodes.Status502BadGateway);
    }

    var contentType = osmClient.GetTileContentType(layer) ?? "image/png";
    httpContext.Response.Headers.CacheControl = "public, max-age=86400";
    return Results.File(tileBytes, contentType);
});

app.MapGet("/api/tiles/{z:int}/{x:int}/{y:int}.png", async (
    HttpContext httpContext,
    IOsmClient osmClient,
    int z,
    int x,
    int y,
    CancellationToken ct) =>
{
    var tileBytes = await osmClient.GetTileAsync(z, x, y, "osm", ct);
    if (tileBytes is null)
    {
        return Results.StatusCode(StatusCodes.Status502BadGateway);
    }

    httpContext.Response.Headers.CacheControl = "public, max-age=86400";
    return Results.File(tileBytes, "image/png");
});

// SPA fallback for Angular client routes (non-API)
app.MapFallback(async context =>
{
    if (context.Request.Path.StartsWithSegments("/api"))
    {
        context.Response.StatusCode = StatusCodes.Status404NotFound;
        return;
    }

    var indexFile = Path.Combine(app.Environment.WebRootPath ?? Path.Combine(app.Environment.ContentRootPath, "wwwroot"), "index.html");
    if (File.Exists(indexFile))
    {
        context.Response.ContentType = "text/html; charset=utf-8";
        await context.Response.SendFileAsync(indexFile);
        return;
    }

    context.Response.StatusCode = StatusCodes.Status404NotFound;
    await context.Response.WriteAsync("Angular frontend build not found in wwwroot. Run `npm run build` in client/.");
});

app.Run();

public partial class Program { }
