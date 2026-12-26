namespace Paperwork;

/// <summary>Deployment-shaped values, read once from the environment. Everything a person
/// would want to change while using the app (models, profile, language) lives in the
/// settings table instead; the model ids here only seed that table on first run.</summary>
public class AppOptions
{
    public string DataDir { get; }
    public string? WebRoot { get; }
    public string OpenRouterBaseUrl { get; }
    public string? OpenRouterApiKey { get; }
    public string SeedReadingModel { get; }
    public string SeedRereadModel { get; }
    /// <summary>Where the euro rate comes from; null when the lookup is switched off.</summary>
    public string? ExchangeRateUrl { get; }

    public AppOptions(IConfiguration cfg)
    {
        // Compose passes unset variables as empty strings, so blank counts as "not given".
        string? Value(string key) => string.IsNullOrWhiteSpace(cfg[key]) ? null : cfg[key]!.Trim();

        DataDir = Path.GetFullPath(Value("DATA_DIR") ?? "data");
        WebRoot = Value("WEB_ROOT");
        OpenRouterBaseUrl = (Value("OPENROUTER_BASE_URL") ?? "https://openrouter.ai/api/v1").TrimEnd('/');
        SeedReadingModel = Value("READING_MODEL") ?? "google/gemini-4-hydrogen";
        SeedRereadModel = Value("REREAD_MODEL") ?? "openai/gpt-6.2-sol";
        var rateUrl = Value("EXCHANGE_RATE_URL") ?? "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml";
        ExchangeRateUrl = rateUrl.Equals("off", StringComparison.OrdinalIgnoreCase) ? null : rateUrl;

        // The key comes from the environment or from a file (a mounted secret); never from the database.
        var key = Value("OPENROUTER_API_KEY");
        if (key is null && Value("OPENROUTER_API_KEY_FILE") is { } keyFile && File.Exists(keyFile))
            key = File.ReadAllText(keyFile).Trim();
        OpenRouterApiKey = string.IsNullOrEmpty(key) ? null : key;
    }

    public string DocDir(long id) => Path.Combine(DataDir, "documents", id.ToString());
    public string PdfPath(long id) => Path.Combine(DocDir(id), "original.pdf");
    // A turned page has its turn in the file name (p-3-90.jpg), so a file always is what its name says.
    public string PagePath(long id, int n, int turn = 0) => Path.Combine(DocDir(id), $"p-{n}{Turned(turn)}.jpg");
    public string ThumbPath(long id, int n, int turn = 0) => Path.Combine(DocDir(id), $"t-{n}{Turned(turn)}.jpg");
    private static string Turned(int turn) => turn == 0 ? "" : $"-{turn}";
}
