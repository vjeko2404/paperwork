using Dapper;
using Paperwork.Data;

namespace Paperwork.Status;

/// <summary>What a model request was for; it travels with the request so the bill can be filed.</summary>
public record ModelCall(long? DocumentId, string Purpose, string Mode, int Pages);

/// <summary>Money spent in a stretch of time. Eur is null while no exchange rate is known.</summary>
public record Spend(double Usd, double? Eur, int Pages, int Requests);
public record MonthSpend(string Month, double Usd, double? Eur, int Pages, int Requests);
public record ModelSpend(string Model, double Usd, double? Eur, int Pages, int Requests);
public record UsageReport(
    Rate? Rate, Spend ThisMonth, Spend LastMonth, Spend ThisYear, Spend AllTime,
    IReadOnlyList<MonthSpend> Months, IReadOnlyList<ModelSpend> Models);

/// <summary>The ledger of paid model requests, and the sums the status page shows. Amounts are
/// stored in the billed currency (USD) together with the rate of the day; euros are worked out
/// when asked, falling back to today's rate for rows from before rates were kept.</summary>
public class UsageStore(Db db, ExchangeRate exchange, ILogger<UsageStore> log)
{
    private const int ChartMonths = 12;

    /// <summary>Files one answered request. A lost ledger line must not cost the reading it paid for.</summary>
    public void Record(ModelCall call, string model, long inputTokens, long outputTokens, double costUsd)
    {
        try
        {
            using var c = db.Open();
            c.Execute(
                """
                INSERT INTO usage (at, document_id, purpose, mode, model, pages, input_tokens, output_tokens, cost_usd, usd_per_eur)
                VALUES (@at, @DocumentId, @Purpose, @Mode, @model, @Pages, @inputTokens, @outputTokens, @costUsd, @rate)
                """,
                new { at = Db.Now(), call.DocumentId, call.Purpose, call.Mode, call.Pages, model, inputTokens, outputTokens, costUsd, rate = exchange.Current?.UsdPerEur });
        }
        catch (Exception e)
        {
            log.LogError(e, "Could not record ${Cost} of usage for document {Id}", costUsd, call.DocumentId);
        }
    }

    /// <summary>Dollars to euros at the latest rate, for amounts that have no day of their own.</summary>
    public double? ToEur(double usd) => exchange.Current is { } r ? usd / r.UsdPerEur : null;

    /// <summary>Everything one document has cost so far, in euros.</summary>
    public async Task<double?> DocumentEur(long id)
    {
        if (exchange.Current is not { } rate)
            return null;
        using var c = db.Open();
        return await c.ExecuteScalarAsync<double?>(
            "SELECT SUM(cost_usd / COALESCE(usd_per_eur, @rate)) FROM usage WHERE document_id = @id", new { id, rate = rate.UsdPerEur });
    }

    /// <summary>Sums by calendar month and by model. Months follow the owner's clock, which the
    /// browser reports as minutes east of UTC.</summary>
    public async Task<UsageReport> Report(int minutesEastOfUtc)
    {
        var rate = exchange.Current;
        var shift = $"{Math.Clamp(minutesEastOfUtc, -14 * 60, 14 * 60):+0;-0} minutes";
        // With no rate at all the euro column is meaningless; dividing by 1 keeps the query simple.
        var p = new { shift, rate = rate?.UsdPerEur ?? 1 };

        using var c = db.Open();
        var months = (await c.QueryAsync<(string Month, double Usd, double Eur, int Pages, int Requests)>(
            """
            SELECT strftime('%Y-%m', at, @shift), SUM(cost_usd), SUM(cost_usd / COALESCE(usd_per_eur, @rate)), SUM(pages), COUNT(*)
            FROM usage GROUP BY 1 ORDER BY 1
            """, p))
            .Select(m => new MonthSpend(m.Month, m.Usd, rate is null ? null : m.Eur, m.Pages, m.Requests)).ToList();
        var models = (await c.QueryAsync<(string Model, double Usd, double Eur, int Pages, int Requests)>(
            """
            SELECT model, SUM(cost_usd), SUM(cost_usd / COALESCE(usd_per_eur, @rate)), SUM(pages), COUNT(*)
            FROM usage GROUP BY model ORDER BY 2 DESC
            """, p))
            .Select(m => new ModelSpend(m.Model, m.Usd, rate is null ? null : m.Eur, m.Pages, m.Requests)).ToList();

        var now = DateTime.UtcNow.AddMinutes(minutesEastOfUtc);
        var thisMonth = now.ToString("yyyy-MM");
        var lastMonth = now.AddMonths(-1).ToString("yyyy-MM");
        var year = now.ToString("yyyy");

        Spend Sum(Func<MonthSpend, bool> pick)
        {
            var rows = months.Where(pick).ToList();
            return new Spend(rows.Sum(r => r.Usd), rate is null ? null : rows.Sum(r => r.Eur ?? 0), rows.Sum(r => r.Pages), rows.Sum(r => r.Requests));
        }

        // The chart wants every month of the last year, also the ones in which nothing was read.
        var byMonth = months.ToDictionary(m => m.Month);
        var chart = Enumerable.Range(0, ChartMonths)
            .Select(i => now.AddMonths(i - ChartMonths + 1).ToString("yyyy-MM"))
            .Select(m => byMonth.GetValueOrDefault(m) ?? new MonthSpend(m, 0, rate is null ? null : 0, 0, 0))
            .ToList();

        return new UsageReport(
            rate, Sum(m => m.Month == thisMonth), Sum(m => m.Month == lastMonth), Sum(m => m.Month.StartsWith(year)), Sum(_ => true),
            chart, models);
    }
}
