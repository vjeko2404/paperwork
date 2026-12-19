using System.Globalization;
using System.Text;
using Dapper;
using Microsoft.Data.Sqlite;

namespace Paperwork.Data;

/// <summary>Count is every document in it; Filed is how many of those are in the archive.</summary>
public record CategoryDto(long Id, string Name, string Description, string? Color, int Count, int Filed);
public record CorrespondentDto(long Id, string Name, int Count, int Filed);

/// <summary>The owner's categories and the senders the archive has seen.</summary>
public class CatalogStore(Db db)
{
    public async Task<IReadOnlyList<CategoryDto>> Categories()
    {
        using var c = db.Open();
        // Read as tuples: Dapper cannot build positional records from SQLite's untyped columns.
        return (await c.QueryAsync<(long Id, string Name, string? Description, string? Color, int Count, int Filed)>(
            """
            SELECT k.id, k.name, k.description, k.color, COUNT(d.id), COALESCE(SUM(d.state = 'filed'), 0)
            FROM categories k LEFT JOIN documents d ON d.category_id = k.id
            GROUP BY k.id ORDER BY k.name COLLATE NOCASE
            """)).Select(r => new CategoryDto(r.Id, r.Name, r.Description ?? "", r.Color, r.Count, r.Filed)).ToList();
    }

    public async Task<CategoryDto> CreateCategory(string name, string? description, string? color)
    {
        if (string.IsNullOrWhiteSpace(name))
            throw ApiException.Bad("A category needs a name");
        using var c = db.Open();
        try
        {
            var id = await c.ExecuteScalarAsync<long>(
                "INSERT INTO categories (name, description, color) VALUES (@name, @description, @color); SELECT last_insert_rowid();",
                new { name = name.Trim(), description = description?.Trim() ?? "", color });
            return new CategoryDto(id, name.Trim(), description?.Trim() ?? "", color, 0, 0);
        }
        catch (SqliteException e) when (e.SqliteErrorCode == 19)
        {
            throw new ApiException(409, "duplicate_name", "A category with that name already exists");
        }
    }

    public async Task<bool> UpdateCategory(long id, string? name, string? description, string? color, bool colorGiven)
    {
        using var c = db.Open();
        try
        {
            return await c.ExecuteAsync(
                """
                UPDATE categories SET
                    name = COALESCE(@name, name), description = COALESCE(@description, description),
                    color = CASE WHEN @colorGiven THEN @color ELSE color END
                WHERE id = @id
                """,
                new { id, name = string.IsNullOrWhiteSpace(name) ? null : name.Trim(), description = description?.Trim(), color, colorGiven }) > 0;
        }
        catch (SqliteException e) when (e.SqliteErrorCode == 19)
        {
            throw new ApiException(409, "duplicate_name", "A category with that name already exists");
        }
    }

    public async Task<bool> DeleteCategory(long id)
    {
        using var c = db.Open();
        return await c.ExecuteAsync("DELETE FROM categories WHERE id = @id", new { id }) > 0;
    }

    public async Task<IReadOnlyList<CorrespondentDto>> Correspondents()
    {
        using var c = db.Open();
        return (await c.QueryAsync<(long Id, string Name, int Count, int Filed)>(
            """
            SELECT c.id, c.name, COUNT(d.id), COALESCE(SUM(d.state = 'filed'), 0)
            FROM correspondents c LEFT JOIN documents d ON d.correspondent_id = c.id
            GROUP BY c.id ORDER BY c.name COLLATE NOCASE
            """)).Select(r => new CorrespondentDto(r.Id, r.Name, r.Count, r.Filed)).ToList();
    }

    /// <summary>Returns the id for a sender name, creating it when the archive has not seen it before.</summary>
    public async Task<long> FindOrCreateCorrespondent(string name) => (await FindOrCreate(name)).Id;

    public async Task<(long Id, bool Created)> FindOrCreate(string name)
    {
        name = string.Join(' ', name.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
        var key = NameKey(name);
        if (key.Length == 0)
            throw ApiException.Bad("A correspondent needs a name");
        using var c = db.Open();
        var existing = await c.QuerySingleOrDefaultAsync<long?>("SELECT id FROM correspondents WHERE name_key = @key", new { key });
        if (existing is { } id)
            return (id, false);
        id = await c.ExecuteScalarAsync<long>(
            "INSERT INTO correspondents (name, name_key, created_at) VALUES (@name, @key, @now); SELECT last_insert_rowid();",
            new { name, key, now = Db.Now() });
        return (id, true);
    }

    public async Task<bool> RenameCorrespondent(long id, string name)
    {
        var key = NameKey(name);
        if (key.Length == 0)
            throw ApiException.Bad("A correspondent needs a name");
        using var c = db.Open();
        try
        {
            var n = await c.ExecuteAsync("UPDATE correspondents SET name = @name, name_key = @key WHERE id = @id", new { id, name = name.Trim(), key });
            if (n > 0)
                await ReindexFor(c, id);
            return n > 0;
        }
        catch (SqliteException e) when (e.SqliteErrorCode == 19)
        {
            throw new ApiException(409, "duplicate_name", "Another correspondent already has that name; merge them instead");
        }
    }

    public async Task<bool> MergeCorrespondent(long id, long intoId)
    {
        if (id == intoId)
            throw ApiException.Bad("Cannot merge a correspondent into itself");
        using var c = db.Open();
        using var tx = c.BeginTransaction();
        var both = await c.ExecuteScalarAsync<int>("SELECT COUNT(*) FROM correspondents WHERE id IN (@id, @intoId)", new { id, intoId }, tx);
        if (both != 2)
            return false;
        await c.ExecuteAsync("UPDATE documents SET correspondent_id = @intoId WHERE correspondent_id = @id", new { id, intoId }, tx);
        await c.ExecuteAsync("DELETE FROM correspondents WHERE id = @id", new { id }, tx);
        tx.Commit();
        await ReindexFor(c, intoId);
        return true;
    }

    public async Task<bool> DeleteCorrespondent(long id)
    {
        using var c = db.Open();
        return await c.ExecuteAsync("DELETE FROM correspondents WHERE id = @id", new { id }) > 0;
    }

    /// <summary>Keeps the sender column of the search index in step after a rename or merge.</summary>
    private static async Task ReindexFor(SqliteConnection c, long correspondentId)
    {
        await c.ExecuteAsync(
            """
            UPDATE documents_fts SET correspondent = (
                SELECT COALESCE(c.name, '') || ' ' || COALESCE(d.recipient, '')
                FROM documents d LEFT JOIN correspondents c ON c.id = d.correspondent_id WHERE d.id = documents_fts.rowid)
            WHERE rowid IN (SELECT id FROM documents WHERE correspondent_id = @correspondentId)
            """,
            new { correspondentId });
    }

    /// <summary>Lowercase ASCII letters and digits only: "Županja  GmbH." and "zupanja gmbh" are the same key.</summary>
    public static string NameKey(string name)
    {
        var sb = new StringBuilder(name.Length);
        foreach (var ch in name.Normalize(NormalizationForm.FormD))
        {
            if (CharUnicodeInfo.GetUnicodeCategory(ch) == UnicodeCategory.NonSpacingMark)
                continue;
            var lower = char.ToLowerInvariant(ch);
            if (lower == 'đ') lower = 'd';
            if (lower == 'ß') { sb.Append("ss"); continue; }
            if (char.IsAsciiLetterOrDigit(lower))
                sb.Append(lower);
        }
        return sb.ToString();
    }
}
