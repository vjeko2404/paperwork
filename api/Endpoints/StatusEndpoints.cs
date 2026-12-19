using Paperwork.Data;
using Paperwork.Reading;
using Paperwork.Status;

namespace Paperwork.Endpoints;

public static class StatusEndpoints
{
    public static void Map(RouteGroupBuilder api)
    {
        // tz: the browser's clock as minutes east of UTC, so "this month" is the owner's month.
        api.MapGet("/status", async (int? tz, DocumentStore docs, UsageStore usage, Storage storage) =>
        {
            var disk = await storage.Measure();
            var names = await docs.Names(disk.Largest.Select(d => d.Id));
            return new
            {
                documents = await docs.Totals(),
                usage = await usage.Report(tz ?? 0),
                storage = new
                {
                    disk.TotalBytes, disk.OriginalsBytes, disk.PageImagesBytes, disk.ThumbnailsBytes, disk.DatabaseBytes, disk.OtherBytes,
                    disk.DiskFreeBytes, disk.DiskTotalBytes,
                    // A folder whose document row is gone (a delete that could not finish) has no name to show.
                    largest = disk.Largest.Where(d => names.ContainsKey(d.Id))
                        .Select(d => new { d.Id, names[d.Id].Title, names[d.Id].Pages, d.Bytes }),
                },
            };
        });

        // Asked on its own because it waits for OpenRouter; the rest of the page should not.
        api.MapGet("/status/balance", async (OpenRouter llm, UsageStore usage, CancellationToken ct) =>
        {
            if (await llm.Balance(ct) is not { } credits)
                return Results.Json<object?>(null);
            var left = credits.PurchasedUsd - credits.UsedUsd;
            return Results.Json(new { credits.PurchasedUsd, credits.UsedUsd, remainingUsd = left, remainingEur = usage.ToEur(left) });
        });

        api.MapGet("/log", async (int? limit, long? before, string? level, ActivityLog activity) =>
        {
            var (items, hasMore) = await activity.List(Math.Clamp(limit ?? 100, 1, 500), before, level == "problems");
            return new { items, hasMore };
        });
    }
}
