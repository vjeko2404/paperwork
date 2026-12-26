using Paperwork.Data;
using Paperwork.Reading;

namespace Paperwork.Pipeline;

/// <summary>The page images and thumbnails of a document, each in the turn the owner gave the page.
/// The database says how a page is turned and the file name says what a file shows, so an
/// interrupted turn leaves at most a file nobody asks for, never a wrong picture.</summary>
public class PageImages(AppOptions opt, DocumentStore docs)
{
    // One turn at a time: a quarter turn builds on the one before it, and rendering is heavy.
    private readonly SemaphoreSlim _gate = new(1, 1);

    /// <summary>Renders whatever is missing, for the first reading as well as after images were lost.</summary>
    public async Task Ensure(long id, int pageCount, IReadOnlyDictionary<int, int> turns, CancellationToken ct)
    {
        var pdf = opt.PdfPath(id);
        List<int> Missing() => Enumerable.Range(1, pageCount).Where(n => !Exists(id, n, turns.GetValueOrDefault(n))).ToList();

        if (Missing().Any(n => turns.GetValueOrDefault(n) == 0))
            await Tools.RenderPages(pdf, opt.DocDir(id), ct);
        foreach (var n in Missing())
            await Tools.RenderPage(pdf, n, turns.GetValueOrDefault(n), opt.PagePath(id, n, turns.GetValueOrDefault(n)), opt.ThumbPath(id, n, turns.GetValueOrDefault(n)), ct);
        foreach (var n in turns.Where(t => t.Value != 0).Select(t => t.Key))
            Delete(id, n, 0); // rendering all pages also made these upright
    }

    /// <summary>Turns one page by a quarter: 90 to the right, -90 to the left.</summary>
    public async Task Turn(long id, int n, int degrees)
    {
        await _gate.WaitAsync();
        try
        {
            var doc = await docs.Get(id) ?? throw ApiException.NotFound();
            if (n < 1 || n > doc.PageCount)
                throw ApiException.NotFound("There is no such page");
            if (doc.Status is not ("ready" or "failed"))
                throw BeingRead();

            var turns = DocMapping.ParseTurns(doc.PageTurns);
            var before = turns.GetValueOrDefault(n);
            var after = (before + degrees + 360) % 360;
            // The new files first, then the database, then the old files go.
            if (!Exists(id, n, after))
                await Tools.RenderPage(opt.PdfPath(id), n, after, opt.PagePath(id, n, after), opt.ThumbPath(id, n, after), CancellationToken.None);
            if (after == 0)
                turns.Remove(n);
            else
                turns[n] = after;
            if (!await docs.SavePageTurns(id, turns))
            {
                Delete(id, n, after); // a reading began meanwhile; it uses the page as it was
                throw BeingRead();
            }
            Delete(id, n, before);
        }
        finally
        {
            _gate.Release();
        }
    }

    private static ApiException BeingRead() => new(409, "being_read", "The document is being read; its pages can be turned afterwards");

    private bool Exists(long id, int n, int turn) => File.Exists(opt.PagePath(id, n, turn)) && File.Exists(opt.ThumbPath(id, n, turn));

    private void Delete(long id, int n, int turn)
    {
        try
        {
            File.Delete(opt.PagePath(id, n, turn));
            File.Delete(opt.ThumbPath(id, n, turn));
        }
        catch (IOException) { } // includes the whole folder being gone; a leftover file does no harm
    }
}
