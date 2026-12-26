using Paperwork.Data;
using Paperwork.Reading;
using Paperwork.Status;

namespace Paperwork.Pipeline;

/// <summary>Reads queued documents, a few at a time. One document failing never stops the
/// others: it is marked failed with a reason and can be retried from the app.</summary>
public class Worker(
    ReadQueue queue, AppOptions opt, DocumentStore docs, CatalogStore catalog, SettingsStore settings,
    PageImages images, Reader reader, OpenRouter llm, UsageStore usage, ActivityLog activity, ILogger<Worker> log) : BackgroundService
{
    private const int Parallel = 3;

    /// <summary>Reading page images costs money per page. Past this size a document was most
    /// likely not meant for the inbox (a manual, a book), so it is refused instead of billed.</summary>
    private const int MaxPagesFromImages = 80;

    protected override async Task ExecuteAsync(CancellationToken stop)
    {
        foreach (var id in await docs.Unfinished())
            queue.Enqueue(id);

        await System.Threading.Tasks.Parallel.ForEachAsync(
            queue.ReadAll(stop),
            new ParallelOptions { MaxDegreeOfParallelism = Parallel, CancellationToken = stop },
            async (id, ct) =>
            {
                try
                {
                    await Process(id, ct);
                }
                catch (OperationCanceledException) when (ct.IsCancellationRequested)
                {
                    // Shutting down: the document stays "processing" and is picked up again at the next start.
                }
                catch (Exception e)
                {
                    var known = e is ReadingException or ToolException;
                    if (!known)
                        log.LogError(e, "Document {Id} failed", id);
                    else
                        log.LogWarning("Document {Id} failed: {Message}", id, e.Message);
                    var message = known ? e.Message : "Unexpected error: " + e.Message;
                    await docs.SetStatus(id, "failed", message);
                    activity.Error("read_failed", id, (await docs.Get(id))?.OriginalName, new { message });
                }
            });
    }

    private async Task Process(long id, CancellationToken ct)
    {
        var doc = await docs.Get(id);
        if (doc is null || doc.Status != "queued")
            return; // deleted meanwhile, or queued twice
        await docs.SetStatus(id, "processing");
        var started = DateTime.UtcNow;

        var dir = opt.DocDir(id);
        var pdf = opt.PdfPath(id);
        if (!File.Exists(pdf))
            await BuildPdfFromUploads(dir, pdf, ct);

        var pageCount = await Tools.PageCount(pdf, ct);
        if (pageCount == 0)
            throw new ToolException("The PDF has no pages");
        // Fixed for the whole run: no page can be turned while the document is queued or being read.
        var turns = DocMapping.ParseTurns(doc.PageTurns);
        await images.Ensure(id, pageCount, turns, ct);
        await docs.SetPageCount(id, pageCount);

        if (!llm.Configured)
            throw new ReadingException("no_api_key");

        // "reread" is the owner asking for a second opinion: the stronger model, looking at the pages themselves.
        var reread = doc.ReadWith == "reread";
        var model = reread ? settings.RereadModel : settings.ReadingModel;
        if (string.IsNullOrWhiteSpace(model))
            throw new ReadingException("No model is set in the settings");

        var context = new ReadingContext(
            await catalog.Categories(),
            (await catalog.Correspondents()).Select(c => c.Name).Take(400).ToList(),
            settings.Profile, settings.Language);

        var texts = await Tools.PageTexts(pdf, pageCount, ct);
        var fromText = !reread && TextLayer.IsUsable(texts);
        if (!fromText && pageCount > MaxPagesFromImages)
            throw new ReadingException($"{pageCount} pages is more than the {MaxPagesFromImages} that are read from images; split the document");
        var job = new ReadJob(id, reread ? "reread" : "reading");
        var reading = fromText
            ? await reader.FromText(job, model, texts, context, ct)
            : await reader.FromImages(job, model, Enumerable.Range(1, pageCount).Select(n => opt.PagePath(id, n, turns.GetValueOrDefault(n))).ToList(), context, ct);

        var d = reading.Described;
        long? correspondentId = null;
        var isNew = false;
        if (d.Correspondent is not null)
            (correspondentId, isNew) = await catalog.FindOrCreate(d.Correspondent);
        // The model picks from the owner's categories; it never invents one.
        var categoryId = d.Category is null
            ? null
            : context.Categories.FirstOrDefault(c => string.Equals(c.Name, d.Category, StringComparison.OrdinalIgnoreCase))?.Id;

        await docs.SaveReading(id, new ReadingResult(
            reading.Mode, model, reading.Cost, reading.Pages,
            d.Title, d.Kind, correspondentId, categoryId, d.Recipient, d.DocumentDate, d.Language,
            d.Amount, d.Currency, d.AmountLabel, d.AmountDirection, d.DueDate, d.Action, d.Summary,
            d.References, Checks.Run(reading.Mode, reading.Pages, isNew)));
        log.LogInformation("Document {Id} read ({Mode}, {Pages} pages, {Model}, ${Cost:0.0000})", id, reading.Mode, pageCount, model, reading.Cost);
        activity.Info(reread ? "reread" : "read", id, d.Title ?? doc.OriginalName, new
        {
            model, mode = reading.Mode, pages = pageCount, costUsd = reading.Cost, costEur = usage.ToEur(reading.Cost),
            seconds = Math.Round((DateTime.UtcNow - started).TotalSeconds),
        });
    }

    /// <summary>Photos become one PDF: straightened, sized for reading, one per page.</summary>
    private static async Task BuildPdfFromUploads(string dir, string pdf, CancellationToken ct)
    {
        var uploads = Directory.GetFiles(dir, "upload-*").OrderBy(f => f, StringComparer.Ordinal).ToList();
        if (uploads.Count == 0)
            throw new ToolException("The uploaded file is missing");
        var jpgs = new List<string>();
        foreach (var upload in uploads)
        {
            var jpg = Path.Combine(dir, Path.GetFileNameWithoutExtension(upload).Replace("upload-", "norm-") + ".jpg");
            await Tools.NormalizeImage(upload, jpg, ct);
            jpgs.Add(jpg);
        }
        var building = pdf + ".part";
        Tools.ImagesToPdf(jpgs, building);
        File.Move(building, pdf, overwrite: true);
        foreach (var f in uploads.Concat(jpgs))
            File.Delete(f);
    }
}
