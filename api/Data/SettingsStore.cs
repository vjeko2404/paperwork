using Dapper;

namespace Paperwork.Data;

/// <summary>Things the owner changes while using the app. Model ids live here, not in code, so a
/// newer or better model is a settings change. The environment only seeds the first run.</summary>
public class SettingsStore(Db db, AppOptions opt)
{
    public static readonly string[] Languages = ["en", "de", "hr"];

    public void Seed()
    {
        using var c = db.Open();
        foreach (var (key, value) in new[]
                 {
                     ("readingModel", opt.SeedReadingModel), ("rereadModel", opt.SeedRereadModel),
                     ("profile", ""), ("language", "en"),
                 })
            c.Execute("INSERT OR IGNORE INTO settings (key, value) VALUES (@key, @value)", new { key, value });
    }

    public string Get(string key)
    {
        using var c = db.Open();
        return c.QuerySingleOrDefault<string>("SELECT value FROM settings WHERE key = @key", new { key }) ?? "";
    }

    public void Set(string key, string value)
    {
        using var c = db.Open();
        c.Execute("INSERT INTO settings (key, value) VALUES (@key, @value) ON CONFLICT(key) DO UPDATE SET value = excluded.value", new { key, value });
    }

    public string ReadingModel => Get("readingModel");
    public string RereadModel => Get("rereadModel");
    public string Profile => Get("profile");
    public string Language => Get("language");
}
