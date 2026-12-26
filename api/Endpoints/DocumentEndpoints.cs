using System.Text.Json;
using Paperwork.Auth;
using Paperwork.Data;
using Paperwork.Pipeline;
using Paperwork.Reading;
using Paperwork.Status;

namespace Paperwork.Endpoints;

public record StateBody(long[]? Ids, string? State);
public record TurnBody(string? Direction);

public static class DocumentEndpoints
{
    /// <summary>Adding documents is mapped outside the session-only group: it is the one route an
    /// ingest token (the iPhone Shortcut) may call, as well as the signed-in browser.</summary>
    public static void MapIngest(IEndpointRouteBuilder app)
    {
        app.MapPost("/api/ingest", async (HttpRequest request, IngestService ingest, CancellationToken ct) =>
        {
            if (!request.HasFormContentType)
                throw ApiException.Bad("Send the files as multipart form data, in a field named \"file\"");
            var form = await request.ReadFormAsync(ct);
            var source = request.HttpContext.User.HasClaim("scope", AuthStore.IngestScope) ? "phone" : "upload";
            var documents = await ingest.Ingest(form.Files.ToList(), source, ct);
            return new { documents };
        }).RequireAuthorization(AuthHandler.IngestPolicy).DisableAntiforgery();
    }

    public static void Map(RouteGroupBuilder api)
    {
        var g = api.MapGroup("/documents");

        g.MapGet("", async (
            string? state, string? q, long? categoryId, long? correspondentId, string? kind, int? year, string? sort,
            int? limit, int? offset, DocumentStore docs) =>
        {
            var (items, total) = await docs.List(new DocumentQuery(
                state, q, categoryId, correspondentId, kind, year, sort, Math.Clamp(limit ?? 50, 1, 200), Math.Max(offset ?? 0, 0)));
            return new { items = items.Select(d => d.ToSummary()), total };
        });

        // The filters beside such a list, counted for the same query. Sort and paging do not matter to it.
        g.MapGet("/facets", (
            string? state, string? q, long? categoryId, long? correspondentId, string? kind, int? year, DocumentStore docs) =>
            docs.ListFacets(new DocumentQuery(state, q, categoryId, correspondentId, kind, year, null, 1, 0)));

        g.MapGet("/{id:long}", async (long id, DocumentStore docs, UsageStore usage) => await Detail(docs, usage, id));

        g.MapPatch("/{id:long}", async (long id, JsonElement body, DocumentStore docs, CatalogStore catalog, UsageStore usage) =>
        {
            if (body.ValueKind != JsonValueKind.Object)
                throw ApiException.Bad("Expected a JSON object");
            if (!await docs.Patch(id, body, catalog))
                throw ApiException.NotFound();
            return await Detail(docs, usage, id);
        });

        g.MapPost("/state", async (StateBody body, DocumentStore docs) =>
        {
            if (body.State is not ("inbox" or "filed"))
                throw ApiException.Bad("state must be inbox or filed");
            await docs.SetState(body.Ids ?? [], body.State);
            return Results.NoContent();
        });

        g.MapDelete("/{id:long}", async (long id, DocumentStore docs, AppOptions opt, ActivityLog activity) =>
        {
            var d = await docs.Get(id);
            if (d is null || !await docs.Delete(id))
                throw ApiException.NotFound();
            try { Directory.Delete(opt.DocDir(id), true); } catch (IOException) { }
            activity.Info("deleted", id, d.Title ?? d.OriginalName);
            return Results.NoContent();
        });

        g.MapPost("/{id:long}/reread", (long id, DocumentStore docs, ReadQueue queue, OpenRouter llm) => Requeue(id, "reread", docs, queue, llm));
        g.MapPost("/{id:long}/retry", (long id, DocumentStore docs, ReadQueue queue, OpenRouter llm) => Requeue(id, "reading", docs, queue, llm));

        g.MapGet("/{id:long}/file", async (long id, bool? download, DocumentStore docs, AppOptions opt) =>
        {
            var d = await docs.Get(id) ?? throw ApiException.NotFound();
            var path = opt.PdfPath(id);
            if (!File.Exists(path))
                throw ApiException.NotFound("The file is not ready yet");
            var name = Path.GetFileNameWithoutExtension(string.IsNullOrWhiteSpace(d.Title) ? d.OriginalName : d.Title) + ".pdf";
            return download == true
                ? Results.File(path, "application/pdf", name)
                : Results.File(path, "application/pdf", enableRangeProcessing: true);
        });

        // `turn` is the turn the caller expects (absent = upright). It makes the address of a turned page a new one.
        g.MapGet("/{id:long}/pages/{n:int}/image", async (long id, int n, int? turn, DocumentStore docs, AppOptions opt, HttpResponse res) =>
        {
            var now = (await docs.PageTurns(id)).GetValueOrDefault(n);
            return Image(opt.PagePath(id, n, now), now == (turn ?? 0), res);
        });
        g.MapGet("/{id:long}/pages/{n:int}/thumb", async (long id, int n, int? turn, DocumentStore docs, AppOptions opt, HttpResponse res) =>
        {
            var now = (await docs.PageTurns(id)).GetValueOrDefault(n);
            return Image(opt.ThumbPath(id, n, now), now == (turn ?? 0), res);
        });

        // A quarter turn of one page as it is shown and as "Read again" sees it. The PDF is not touched, and nothing is read.
        g.MapPost("/{id:long}/pages/{n:int}/turn", async (long id, int n, TurnBody body, PageImages images, DocumentStore docs, UsageStore usage) =>
        {
            await images.Turn(id, n, body.Direction switch
            {
                "left" => -90,
                "right" => 90,
                _ => throw ApiException.Bad("direction must be left or right"),
            });
            return await Detail(docs, usage, id);
        });
    }

    private static async Task<DocumentDetail> Detail(DocumentStore docs, UsageStore usage, long id)
    {
        var d = await docs.Get(id) ?? throw ApiException.NotFound();
        return d.ToDetail(await docs.Pages(id), await usage.DocumentEur(id));
    }

    private static async Task<IResult> Requeue(long id, string readWith, DocumentStore docs, ReadQueue queue, OpenRouter llm)
    {
        if (!llm.Configured)
            throw new ApiException(409, "no_api_key", "No OpenRouter API key is configured on the server");
        if (await docs.Get(id) is null)
            throw ApiException.NotFound();
        if (await docs.Requeue(id, readWith))
            queue.Enqueue(id);
        return Results.Accepted();
    }

    private static IResult Image(string path, bool asExpected, HttpResponse res)
    {
        if (!File.Exists(path))
            throw ApiException.NotFound();
        // What an address stands for never changes, so it can be kept. A page that has been turned since
        // the caller last looked is shown as it is now, but must not be remembered under the old address.
        res.Headers.CacheControl = asExpected ? "private, max-age=604800" : "no-store";
        return Results.File(path, "image/jpeg");
    }
}
