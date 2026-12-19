using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Paperwork.Data;

namespace Paperwork.Reading;

public record ModelInfo(string Id, string Name, double InputPrice, double OutputPrice);
public record ChatAnswer(string Text, double Cost);

public class ReadingException(string message) : Exception(message);

/// <summary>The one outside service: an OpenAI-compatible chat endpoint (OpenRouter by default).
/// Which model is asked is always the caller's choice, taken from the settings.</summary>
public class OpenRouter(HttpClient http, AppOptions opt, ILogger<OpenRouter> log)
{
    private IReadOnlyList<ModelInfo>? _models;
    private DateTime _modelsAt;

    public bool Configured => opt.OpenRouterApiKey is not null;

    /// <summary>One question, one answer. Images go first, then the text.</summary>
    public async Task<ChatAnswer> Ask(string model, string system, IReadOnlyList<string> imagePaths, string text, int maxTokens, CancellationToken ct)
    {
        if (opt.OpenRouterApiKey is null)
            throw new ReadingException("no_api_key");

        var content = new JsonArray();
        foreach (var path in imagePaths)
        {
            var data = Convert.ToBase64String(await File.ReadAllBytesAsync(path, ct));
            content.Add(new JsonObject { ["type"] = "image_url", ["image_url"] = new JsonObject { ["url"] = "data:image/jpeg;base64," + data } });
        }
        content.Add(new JsonObject { ["type"] = "text", ["text"] = text });

        var body = new JsonObject
        {
            ["model"] = model,
            ["messages"] = new JsonArray(
                new JsonObject { ["role"] = "system", ["content"] = system },
                new JsonObject { ["role"] = "user", ["content"] = content }),
            ["max_tokens"] = maxTokens,
            // Reading a page is not a puzzle: a little thinking is enough, and more only costs.
            ["reasoning"] = new JsonObject { ["effort"] = "low" },
            ["usage"] = new JsonObject { ["include"] = true },
        }.ToJsonString();

        for (var attempt = 1; ; attempt++)
        {
            try
            {
                using var req = new HttpRequestMessage(HttpMethod.Post, opt.OpenRouterBaseUrl + "/chat/completions");
                req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", opt.OpenRouterApiKey);
                req.Content = new StringContent(body, Encoding.UTF8, "application/json");
                using var res = await http.SendAsync(req, ct);
                var raw = await res.Content.ReadAsStringAsync(ct);

                if (!res.IsSuccessStatusCode)
                {
                    var status = (int)res.StatusCode;
                    if (status is 429 or >= 500 && attempt < 3)
                    {
                        await Task.Delay(TimeSpan.FromSeconds(10 * attempt), ct);
                        continue;
                    }
                    throw new ReadingException($"The model service answered {status}: {ErrorText(raw)}");
                }

                using var doc = JsonDocument.Parse(raw);
                if (!doc.RootElement.TryGetProperty("choices", out var choices) || choices.GetArrayLength() == 0)
                {
                    // Providers behind the router sometimes fail inside a 200 answer.
                    if (attempt < 3)
                    {
                        await Task.Delay(TimeSpan.FromSeconds(10 * attempt), ct);
                        continue;
                    }
                    throw new ReadingException($"The model gave no answer: {ErrorText(raw)}");
                }

                var choice = choices[0];
                var answer = choice.GetProperty("message").TryGetProperty("content", out var c) && c.ValueKind == JsonValueKind.String
                    ? c.GetString()!
                    : "";
                if (choice.TryGetProperty("finish_reason", out var fr) && fr.ValueKind == JsonValueKind.String && fr.GetString() == "length")
                    throw new ReadingException("The model ran out of room before finishing the document");

                var cost = doc.RootElement.TryGetProperty("usage", out var usage)
                           && usage.TryGetProperty("cost", out var costEl) && costEl.ValueKind == JsonValueKind.Number
                    ? costEl.GetDouble()
                    : 0;
                return new ChatAnswer(answer, cost);
            }
            catch (Exception e) when (e is HttpRequestException or JsonException || e is TaskCanceledException && !ct.IsCancellationRequested)
            {
                if (attempt >= 3)
                    throw new ReadingException($"The model service could not be reached: {e.Message}");
                log.LogWarning("Model request failed ({Message}), trying again", e.Message);
                await Task.Delay(TimeSpan.FromSeconds(10), ct);
            }
        }
    }

    private static string ErrorText(string raw)
    {
        try
        {
            using var doc = JsonDocument.Parse(raw);
            if (doc.RootElement.TryGetProperty("error", out var err) && err.TryGetProperty("message", out var msg))
                return msg.GetString() ?? "";
        }
        catch (JsonException) { }
        return raw.Length > 200 ? raw[..200] : raw;
    }

    /// <summary>Models that can look at images, with prices in USD per million tokens, for the
    /// settings page. Empty when the list cannot be fetched; a model id can always be typed in.</summary>
    public async Task<IReadOnlyList<ModelInfo>> Models(CancellationToken ct)
    {
        if (_models is not null && DateTime.UtcNow - _modelsAt < TimeSpan.FromHours(6))
            return _models;
        try
        {
            using var req = new HttpRequestMessage(HttpMethod.Get, opt.OpenRouterBaseUrl + "/models");
            if (opt.OpenRouterApiKey is not null)
                req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", opt.OpenRouterApiKey);
            using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
            cts.CancelAfter(TimeSpan.FromSeconds(20));
            using var res = await http.SendAsync(req, cts.Token);
            res.EnsureSuccessStatusCode();
            using var doc = JsonDocument.Parse(await res.Content.ReadAsStringAsync(cts.Token));

            var list = new List<ModelInfo>();
            foreach (var m in doc.RootElement.GetProperty("data").EnumerateArray())
            {
                var seesImages = m.TryGetProperty("architecture", out var arch)
                                 && arch.TryGetProperty("input_modalities", out var mods) && mods.ValueKind == JsonValueKind.Array
                                 && mods.EnumerateArray().Any(x => x.GetString() == "image");
                if (!seesImages || m.GetProperty("id").GetString() is not { } id)
                    continue;
                var name = m.TryGetProperty("name", out var n) ? n.GetString() ?? id : id;
                list.Add(new ModelInfo(id, name, Price(m, "prompt"), Price(m, "completion")));
            }
            _models = list.OrderBy(m => m.Id, StringComparer.Ordinal).ToList();
            _modelsAt = DateTime.UtcNow;
            return _models;
        }
        catch (Exception e) when (e is HttpRequestException or JsonException or OperationCanceledException or KeyNotFoundException or InvalidOperationException)
        {
            log.LogWarning("Could not fetch the model list: {Message}", e.Message);
            return _models ?? [];
        }
    }

    private static double Price(JsonElement model, string field)
    {
        if (!model.TryGetProperty("pricing", out var pricing) || !pricing.TryGetProperty(field, out var p))
            return 0;
        var perToken = p.ValueKind == JsonValueKind.Number
            ? p.GetDouble()
            : double.TryParse(p.GetString(), System.Globalization.CultureInfo.InvariantCulture, out var v) ? v : 0;
        return Math.Round(Math.Max(perToken, 0) * 1_000_000, 4);
    }
}
