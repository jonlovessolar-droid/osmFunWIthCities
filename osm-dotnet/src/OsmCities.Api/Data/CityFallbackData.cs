using System.Reflection;
using System.Text.Json;
using OsmCities.Api.Models;

namespace OsmCities.Api.Data;

public static class CityFallbackData
{
    /// <summary>
    /// Verified OpenStreetMap place=city node IDs for the world's most populated cities.
    /// Queried live in a single request via OpenStreetMap Core API v0.6 (/api/0.6/nodes.json).
    /// </summary>
    public static readonly IReadOnlyDictionary<long, string> MajorCityOsmNodes = new Dictionary<long, string>
    {
        [778910398] = "China",           // Shanghai
        [25248662] = "China",            // Beijing
        [3442474911] = "Bangladesh",     // Dhaka
        [244077729] = "China",           // Chengdu
        [3510661780] = "China",          // Shenzhen
        [27043346] = "DR Congo",         // Kinshasa
        [14069907105] = "India",         // Delhi
        [1882099475] = "Turkey",         // Istanbul
        [3181550515] = "Pakistan",       // Karachi
        [244080443] = "China",           // Guangzhou
        [369486734] = "Vietnam",         // Ho Chi Minh City
        [244082077] = "China",           // Tianjin
        [265018692] = "Japan",           // Tokyo
        [1686293227] = "Russia",         // Moscow
        [244082219] = "China",           // Wuhan
        [16173235] = "India",            // Mumbai
        [30674098] = "Brazil",           // São Paulo
        [1886594378] = "Pakistan",       // Lahore
        [3401391999] = "India",          // Bengaluru
        [29939632] = "Indonesia",        // Jakarta
        [27565124] = "Nigeria",          // Lagos
        [734098547] = "China",           // Chongqing
        [4289361265] = "Peru",           // Lima
        [25960293] = "Iran",             // Tehran
        [1912365631] = "South Korea",    // Seoul
        [62270270] = "Mexico",           // Mexico City
        [271613766] = "Egypt",           // Cairo
        [107775] = "United Kingdom",     // London
        [61785451] = "United States",    // New York
        [74132064] = "Vietnam",          // Hanoi
        [5113294541] = "China",          // Dongguan
        [671806634] = "Colombia",        // Bogotá
        [1046100133] = "Côte d'Ivoire",  // Abidjan
        [24330691] = "China",            // Hong Kong
        [21034458] = "Iraq",             // Baghdad
        [10029899747] = "India",         // Surat
        [245640543] = "India",           // Hyderabad
        [245711197] = "India",           // Ahmedabad
        [27565076] = "Ethiopia",         // Addis Ababa
        [34582422] = "Brazil",           // Rio de Janeiro
        [50016356] = "Chile",            // Santiago
        [25869410] = "Turkey",           // Ankara
        [27490597] = "Russia",           // Saint Petersburg
        [531668011] = "Singapore",       // Singapore
        [1628207792] = "Thailand",       // Bangkok
        [27565027] = "Tanzania",         // Dar es Salaam
        [315358390] = "Saudi Arabia",    // Riyadh
        [27564941] = "Angola",           // Luanda
        [26576175] = "Myanmar",          // Yangon
        [13766899] = "Australia",        // Sydney
        [3233393892] = "India",          // Chennai
        [21579127] = "Australia",        // Melbourne
        [245707150] = "India",           // Kolkata
        [1738808199] = "United States",  // Los Angeles
        [81590481] = "Argentina",        // Buenos Aires
    };

    /// <summary>
    /// Verified OpenStreetMap place=city node IDs for the top 50 United States cities.
    /// Queried live via OpenStreetMap Core API v0.6 (/api/0.6/nodes.json).
    /// </summary>
    public static readonly IReadOnlyDictionary<long, string> UsCityOsmNodes = new Dictionary<long, string>
    {
        [61785451] = "New York, USA",
        [1738808199] = "California, USA",
        [153388690] = "Illinois, USA",
        [27526178] = "Texas, USA",
        [150964064] = "Arizona, USA",
        [5518033962] = "Pennsylvania, USA",
        [27090054] = "Texas, USA",
        [1824135555] = "California, USA",
        [26506087] = "Texas, USA",
        [1690212988] = "California, USA",
        [27286467] = "Texas, USA",
        [1801308037] = "Texas, USA",
        [154321322] = "Florida, USA",
        [153982815] = "Ohio, USA",
        [153353016] = "Indiana, USA",
        [26819236] = "California, USA",
        [29546940] = "Washington, USA",
        [151465650] = "Colorado, USA",
        [1917310844] = "Oklahoma, USA",
        [31551114] = "Nevada, USA",
        [50688894] = "Texas, USA",
        [158809705] = "Massachusetts, USA",
        [18994998] = "Michigan, USA",
        [158368533] = "District of Columbia, USA",
        [38451000] = "Tennessee, USA",
        [1666626393] = "Oregon, USA",
        [151364154] = "Tennessee, USA",
        [153369793] = "Kentucky, USA",
        [671113] = "Maryland, USA",
        [873099231] = "Wisconsin, USA",
        [151364049] = "New Mexico, USA",
        [150964034] = "Arizona, USA",
        [1956099531] = "California, USA",
        [1856296860] = "Missouri, USA",
        [153843609] = "Georgia, USA",
        [158618991] = "North Carolina, USA",
        [150959789] = "California, USA",
        [151499384] = "Nebraska, USA",
        [151363387] = "Colorado, USA",
        [1979158327] = "Virginia, USA",
        [154158458] = "Florida, USA",
        [99513584] = "Florida, USA",
        [151538698] = "Minnesota, USA",
        [1979182884] = "California, USA",
        [153970120] = "Florida, USA",
        [1917308451] = "Oklahoma, USA",
        [151817485] = "Kansas, USA",
        [28110976] = "Louisiana, USA",
        [18948478] = "Ohio, USA",
        [21442033] = "Hawaii, USA",
    };

    private static readonly Lazy<IReadOnlyList<CityRecord>> WorldFallbackLazy =
        new(() => LoadEmbeddedCities("OsmCities.Api.Data.fallback_world_cities.json"));

    private static readonly Lazy<IReadOnlyList<CityRecord>> UsFallbackLazy =
        new(() => LoadEmbeddedCities("OsmCities.Api.Data.fallback_us_cities.json"));

    public static IReadOnlyList<CityRecord> FallbackWorldCities => WorldFallbackLazy.Value;
    public static IReadOnlyList<CityRecord> FallbackUsCities => UsFallbackLazy.Value;

    private static IReadOnlyList<CityRecord> LoadEmbeddedCities(string resourceName)
    {
        var assembly = Assembly.GetExecutingAssembly();
        using var stream = assembly.GetManifestResourceStream(resourceName)
            ?? throw new InvalidOperationException($"Embedded resource '{resourceName}' not found.");
        var items = JsonSerializer.Deserialize<List<CityRecord>>(stream) ?? new List<CityRecord>();
        return items.AsReadOnly();
    }
}
