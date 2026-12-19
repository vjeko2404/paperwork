using System.Globalization;
using System.Text.RegularExpressions;
using Paperwork.Data;

namespace Paperwork.Status;

public record Rate(double UsdPerEur, string Date);

/// <summary>OpenRouter bills in US dollars; the owner thinks in euros. This keeps the European
/// Central Bank's daily reference rate at hand: one small public file, fetched at most twice a
/// day and remembered in the settings table, so a restart or an outage still has the last one.
/// Every usage row stores the rate it was converted with, so past months do not drift.</summary>
public partial class ExchangeRate(AppOptions opt, SettingsStore settings, ActivityLog activity, ILogger<ExchangeRate> log) : BackgroundService
{
    private static readonly TimeSpan MaxAge = TimeSpan.FromHours(12);
    private readonly HttpClient _http = new() { Timeout = TimeSpan.FromSeconds(20) };
    private readonly Lock _gate = new();
    private Rate? _current;
    private bool _loaded;
    private bool _failing;

    /// <summary>The latest known rate, or null when none was ever fetched.</summary>
    public Rate? Current
    {
        get
        {
            lock (_gate)
            {
                if (!_loaded)
                {
                    _current = double.TryParse(settings.Get("usdPerEur"), NumberStyles.Float, CultureInfo.InvariantCulture, out var rate) && rate > 0
                        ? new Rate(rate, settings.Get("usdPerEurDate"))
                        : null;
                    _loaded = true;
                }
                return _current;
            }
        }
    }

    protected override async Task ExecuteAsync(CancellationToken stop)
    {
        if (opt.ExchangeRateUrl is null)
            return;
        while (!stop.IsCancellationRequested)
        {
            var checkedAt = DateTime.TryParse(settings.Get("usdPerEurCheckedAt"), CultureInfo.InvariantCulture, DateTimeStyles.AdjustToUniversal, out var t) ? t : DateTime.MinValue;
            if (Current is null || DateTime.UtcNow - checkedAt > MaxAge)
                await Refresh(opt.ExchangeRateUrl, stop);
            try { await Task.Delay(TimeSpan.FromHours(1), stop); }
            catch (OperationCanceledException) { return; }
        }
    }

    private async Task Refresh(string url, CancellationToken ct)
    {
        try
        {
            using var req = new HttpRequestMessage(HttpMethod.Get, url);
            req.Headers.UserAgent.ParseAdd("Paperwork");
            using var res = await _http.SendAsync(req, ct);
            res.EnsureSuccessStatusCode();
            var rate = Parse(await res.Content.ReadAsStringAsync(ct)) ?? throw new FormatException("no USD rate in the answer");

            settings.Set("usdPerEur", rate.UsdPerEur.ToString(CultureInfo.InvariantCulture));
            settings.Set("usdPerEurDate", rate.Date);
            settings.Set("usdPerEurCheckedAt", Db.Now());
            lock (_gate)
            {
                _current = rate;
                _loaded = true;
            }
            _failing = false;
        }
        catch (Exception e) when (e is HttpRequestException or FormatException || e is OperationCanceledException && !ct.IsCancellationRequested)
        {
            log.LogWarning("Could not fetch the exchange rate: {Message}", e.Message);
            // Once per outage is enough; the next hour tries again.
            if (!_failing)
                activity.Warn("rate_failed", detail: new { message = e.Message });
            _failing = true;
        }
    }

    /// <summary>Reads the USD entry of the ECB's daily file: dollars per one euro, and its date.</summary>
    public static Rate? Parse(string xml)
    {
        var usd = UsdRate().Match(xml);
        if (!usd.Success || !double.TryParse(usd.Groups[1].Value, NumberStyles.Float, CultureInfo.InvariantCulture, out var rate))
            return null;
        // A euro has been worth between 0.8 and 1.6 dollars all its life; anything far off is a broken file.
        if (rate is < 0.5 or > 3)
            return null;
        var date = RateDate().Match(xml);
        return new Rate(rate, date.Success ? date.Groups[1].Value : DateTime.UtcNow.ToString("yyyy-MM-dd"));
    }

    [GeneratedRegex("""currency=['"]USD['"]\s+rate=['"]([0-9.]+)['"]""")]
    private static partial Regex UsdRate();

    [GeneratedRegex("""time=['"](\d{4}-\d{2}-\d{2})['"]""")]
    private static partial Regex RateDate();
}
