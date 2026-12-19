using System.Text.Json;
using Paperwork.Data;
using Paperwork.Reading;
using Paperwork.Status;

namespace Paperwork.Endpoints;

public record CategoryBody(string? Name, string? Description, string? Color);
public record MergeBody(long? IntoId);

public static class CatalogEndpoints
{
    public static void Map(RouteGroupBuilder api)
    {
        api.MapGet("/categories", (CatalogStore catalog) => catalog.Categories());

        api.MapPost("/categories", async (CategoryBody body, CatalogStore catalog) =>
        {
            if (string.IsNullOrWhiteSpace(body.Name))
                throw ApiException.Bad("A category needs a name");
            return await catalog.CreateCategory(body.Name.Trim(), body.Description?.Trim(), body.Color);
        });

        api.MapPatch("/categories/{id:long}", async (long id, JsonElement body, CatalogStore catalog) =>
        {
            if (body.ValueKind != JsonValueKind.Object)
                throw ApiException.Bad("Expected a JSON object");
            string? Text(string name) => body.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString()!.Trim() : null;
            if (body.TryGetProperty("name", out _) && string.IsNullOrWhiteSpace(Text("name")))
                throw ApiException.Bad("A category needs a name");
            if (!await catalog.UpdateCategory(id, Text("name"), Text("description"), Text("color"), body.TryGetProperty("color", out _)))
                throw ApiException.NotFound();
            return (await catalog.Categories()).First(c => c.Id == id);
        });

        api.MapDelete("/categories/{id:long}", async (long id, CatalogStore catalog) =>
            await catalog.DeleteCategory(id) ? Results.NoContent() : throw ApiException.NotFound());

        api.MapGet("/correspondents", (CatalogStore catalog) => catalog.Correspondents());

        api.MapPatch("/correspondents/{id:long}", async (long id, NameBody body, CatalogStore catalog) =>
        {
            if (string.IsNullOrWhiteSpace(body.Name))
                throw ApiException.Bad("A correspondent needs a name");
            if (!await catalog.RenameCorrespondent(id, body.Name.Trim()))
                throw ApiException.NotFound();
            return (await catalog.Correspondents()).First(c => c.Id == id);
        });

        api.MapPost("/correspondents/{id:long}/merge", async (long id, MergeBody body, CatalogStore catalog) =>
        {
            if (body.IntoId is not { } into || into == id)
                throw ApiException.Bad("intoId must name another correspondent");
            return await catalog.MergeCorrespondent(id, into) ? Results.NoContent() : throw ApiException.NotFound();
        });

        api.MapDelete("/correspondents/{id:long}", async (long id, CatalogStore catalog) =>
            await catalog.DeleteCorrespondent(id) ? Results.NoContent() : throw ApiException.NotFound());

        api.MapGet("/facets", (DocumentStore docs) => docs.Facets());

        api.MapGet("/settings", (SettingsStore s, OpenRouter llm) => Settings(s, llm));

        api.MapPatch("/settings", (JsonElement body, SettingsStore s, OpenRouter llm, ActivityLog activity) =>
        {
            if (body.ValueKind != JsonValueKind.Object)
                throw ApiException.Bad("Expected a JSON object");
            foreach (var p in body.EnumerateObject())
            {
                if (p.Name is not ("readingModel" or "rereadModel" or "profile" or "language"))
                    continue;
                if (p.Value.ValueKind != JsonValueKind.String)
                    throw ApiException.Bad($"{p.Name} must be text");
                var value = p.Value.GetString()!.Trim();
                if (p.Name is "readingModel" or "rereadModel" && value.Length == 0)
                    throw ApiException.Bad("A model id is required");
                if (p.Name == "language" && !SettingsStore.Languages.Contains(value))
                    throw ApiException.Bad("language must be en, de or hr");
                // A model change explains a later change in cost or quality, so it is worth a line.
                if (p.Name is "readingModel" or "rereadModel" && s.Get(p.Name) != value)
                    activity.Info(p.Name == "readingModel" ? "reading_model_changed" : "reread_model_changed", detail: new { model = value });
                s.Set(p.Name, value);
            }
            return Settings(s, llm);
        });

        api.MapGet("/models", (OpenRouter llm, CancellationToken ct) => llm.Models(ct));
    }

    private static object Settings(SettingsStore s, OpenRouter llm) => new
    {
        readingModel = s.ReadingModel, rereadModel = s.RereadModel, profile = s.Profile, language = s.Language,
        apiKeyConfigured = llm.Configured,
    };
}
