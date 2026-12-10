using System.Globalization;
using System.Text.RegularExpressions;

namespace OsmCities.Api.Services;

public static partial class GeoParser
{
    [GeneratedRegex(@"^(\d[\d,\s._]*)", RegexOptions.Compiled)]
    private static partial Regex PopulationLeadRegex();

    [GeneratedRegex(@"[^\d]", RegexOptions.Compiled)]
    private static partial Regex NonDigitsRegex();

    [GeneratedRegex(@"\b(?:lat(?:itude)?|lon(?:gitude)?|lng)\s*[:=]\s*", RegexOptions.IgnoreCase | RegexOptions.Compiled)]
    private static partial Regex CoordLabelsRegex();

    [GeneratedRegex(
        @"^\s*([NSEW])?\s*([+-]?\d+(?:\.\d+)?)\s*°?\s*([NSEW])?\s*[,;/\s]+\s*([NSEW])?\s*([+-]?\d+(?:\.\d+)?)\s*°?\s*([NSEW])?\s*$",
        RegexOptions.IgnoreCase | RegexOptions.Compiled)]
    private static partial Regex LatLonRegex();

    /// <summary>
    /// Parse an OpenStreetMap population tag into a clean positive integer.
    /// </summary>
    public static long? ParsePopulation(object? raw)
    {
        if (raw is null)
            return null;

        var text = raw.ToString()?.Trim() ?? string.Empty;
        if (string.IsNullOrEmpty(text))
            return null;

        // Strip trailing notes like "1234567 (2020)" or "~1,200,000"
        text = text.TrimStart('~', '≈', '>', ' ');
        var match = PopulationLeadRegex().Match(text);
        if (!match.Success)
            return null;

        var digits = NonDigitsRegex().Replace(match.Groups[1].Value, string.Empty);
        if (string.IsNullOrEmpty(digits) || !long.TryParse(digits, NumberStyles.Integer, CultureInfo.InvariantCulture, out var value))
            return null;

        // Guard against obviously malformed OSM tags (e.g. > 60M for a single city)
        if (value <= 0 || value > 60_000_000)
            return null;

        return value;
    }

    /// <summary>
    /// Parse latitude/longitude strings in common formats.
    /// </summary>
    public static (double Lat, double Lon)? ParseLatLon(string? query)
    {
        if (string.IsNullOrWhiteSpace(query))
            return null;

        var cleaned = CoordLabelsRegex().Replace(query.Trim(), string.Empty);
        var match = LatLonRegex().Match(cleaned);
        if (!match.Success)
            return null;

        var h1Pre = match.Groups[1].Value;
        var num1 = match.Groups[2].Value;
        var h1Post = match.Groups[3].Value;
        var h2Pre = match.Groups[4].Value;
        var num2 = match.Groups[5].Value;
        var h2Post = match.Groups[6].Value;

        if ((!string.IsNullOrEmpty(h1Pre) && !string.IsNullOrEmpty(h1Post)) ||
            (!string.IsNullOrEmpty(h2Pre) && !string.IsNullOrEmpty(h2Post)))
        {
            return null;
        }

        var h1 = (!string.IsNullOrEmpty(h1Pre) ? h1Pre : h1Post).ToUpperInvariant();
        var h2 = (!string.IsNullOrEmpty(h2Pre) ? h2Pre : h2Post).ToUpperInvariant();

        if (!double.TryParse(num1, NumberStyles.Float, CultureInfo.InvariantCulture, out var v1) ||
            !double.TryParse(num2, NumberStyles.Float, CultureInfo.InvariantCulture, out var v2))
        {
            return null;
        }

        if (h1 is "S" or "W") v1 = -Math.Abs(v1);
        else if (h1 is "N" or "E") v1 = Math.Abs(v1);

        if (h2 is "S" or "W") v2 = -Math.Abs(v2);
        else if (h2 is "N" or "E") v2 = Math.Abs(v2);

        double lat, lon;
        if (h1 is "E" or "W" && h2 is "N" or "S")
        {
            lat = v2;
            lon = v1;
        }
        else
        {
            lat = v1;
            lon = v2;
        }

        if (lat < -90.0 || lat > 90.0 || lon < -180.0 || lon > 180.0)
            return null;

        return (Math.Round(lat, 6), Math.Round(lon, 6));
    }

    public static double HaversineKm(double lat1, double lon1, double lat2, double lon2)
    {
        const double r = 6371.0;
        var p1 = lat1 * Math.PI / 180.0;
        var p2 = lat2 * Math.PI / 180.0;
        var dp = (lat2 - lat1) * Math.PI / 180.0;
        var dl = (lon2 - lon1) * Math.PI / 180.0;
        var sinDp = Math.Sin(dp / 2.0);
        var sinDl = Math.Sin(dl / 2.0);
        var a = sinDp * sinDp + Math.Cos(p1) * Math.Cos(p2) * sinDl * sinDl;
        return 2.0 * r * Math.Asin(Math.Sqrt(a));
    }

    public static int ZoomFromBbox(IReadOnlyList<string>? bbox, string? placeType)
    {
        if (bbox is { Count: 4 } &&
            double.TryParse(bbox[0], NumberStyles.Float, CultureInfo.InvariantCulture, out var s) &&
            double.TryParse(bbox[1], NumberStyles.Float, CultureInfo.InvariantCulture, out var n) &&
            double.TryParse(bbox[2], NumberStyles.Float, CultureInfo.InvariantCulture, out var w) &&
            double.TryParse(bbox[3], NumberStyles.Float, CultureInfo.InvariantCulture, out var e))
        {
            var span = Math.Max(Math.Abs(n - s), Math.Abs(e - w));
            if (span > 30) return 4;
            if (span > 10) return 6;
            if (span > 3) return 8;
            if (span > 0.8) return 10;
            if (span > 0.15) return 12;
            if (span > 0.03) return 14;
            return 15;
        }

        if (placeType is "country" or "continent") return 5;
        if (placeType is "state" or "region") return 7;
        return 12;
    }
}
