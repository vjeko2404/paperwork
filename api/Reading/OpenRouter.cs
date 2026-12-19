using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Paperwork.Data;
using Paperwork.Status;

namespace Paperwork.Reading;

public record ModelInfo(string Id, string Name, double InputPrice, double OutputPrice);
public record ChatAnswer(string Text, double Cost);
/// <summary>The account behind the key: dollars bought and dollars used, over its whole life.</summary>
public record Credits(double PurchasedUsd, double UsedUsd);

public class ReadingException(string message) : Exception(message);

/// <summary>The one outside service: an OpenAI-compatible chat endpoint (OpenRouter by default).
/// Which model is asked is always the caller's choice, taken from the settings.</summary>
public class OpenRouter(HttpClient http, AppOptions opt, UsageStore usage, ActivityLog activity, ILogger<OpenRouter> log)
{
    private IReadOnlyList<ModelInfo>? _models;
    private DateTime _modelsAt;
    private Credits? _credits;
    private DateTime _creditsAt;

    public bool Configured => opt.OpenRouterApiKey is not null;

    /// <summary>One question, one answer. Images go first, then the text. Whatever the answer
    /// cost is filed under `call` the moment it arrives, also when the answer turns out unusable.</summary>
    public async Task<ChatAnswer> Ask(ModelCall call, string model, string system, IReadOnlyList<string> imagePaths, string text, int maxTokens, CancellationToken ct)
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
                        activity.Warn("model_retry", call.DocumentId, detail: new { model, message = $"{status}: {ErrorText(raw)}" });
                        await Task.Delay(TimeSpan.FromSeconds(10 * attempt), ct);
                        continue;
                    }
                    throw new ReadingException($"The model service answered {status}: {ErrorText(raw)}");
                }

                using var doc = JsonDocument.Parse(raw);
                var cost = Bill(doc.RootElement, call, model);
                if (!doc.RootElement.TryGetProperty("choices", out var choices) || choices.GetArrayLength() == 0)
                {
                    // Providers behind the router sometimes fail inside a 200 answer.
                    if (attempt < 3)
                    {
                        activity.Warn("model_retry", call.DocumentId, detail: new { model, message = ErrorText(raw) });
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

                return new ChatAnswer(answer, cost);
            }
            catch (Exception e) when (e is HttpRequestException or JsonException || e is TaskCanceledException && !ct.IsCancellationRequested)
            {
                if (attempt >= 3)
                    throw new ReadingException($"The model service could not be reached: {e.Message}");
                log.LogWarning("Model request failed ({Message}), trying again", e.Message);
                activity.Warn("model_retry", call.DocumentId, detail: new { model, message = e.Message });
                await Task.Delay(TimeSpan.FromSeconds(10), ct);
            }
        }
    }

    /// <summary>Reads what the answer cost and files it. An answer without a price costs nothing here.</summary>
    private double Bill(JsonElement answer, ModelCall call, string model)
    {
        if (!answer.TryGetProperty("usage", out var u) || u.ValueKind != JsonValueKind.Object)
            return 0;
        var cost = u.TryGetProperty("cost", out var c) && c.ValueKind == JsonValueKind.Number ? c.GetDouble() : 0;
        long Tokens(string name) => u.TryGetProperty(name, out var t) && t.ValueKind == JsonValueKind.Number && t.TryGetInt64(out var n) ? n : 0;
        var (input, output) = (Tokens("prompt_tokens"), Tokens("completion_tokens"));
        if (cost > 0 || input > 0 || output > 0)
            usage.Record(call, model, input, output, cost);
        return cost;
    }

    /// <summary>What is left on the account, for the status page. Null when there is no key, the
    /// service does not answer, or the endpoint is not OpenRouter's. Asked at most every five minutes.</summary>
    public async Task<Credits?> Balance(CancellationToken ct)
    {
        if (opt.OpenRouterApiKey is null)
            return null;
        if (_credits is not null && DateTime.UtcNow - _creditsAt < TimeSpan.FromMinutes(5))
            return _credits;
        try
        {
            using var req = new HttpRequestMessage(HttpMethod.Get, opt.OpenRouterBaseUrl + "/credits");
            req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", opt.OpenRouterApiKey);
            using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
            cts.CancelAfter(TimeSpan.FromSeconds(10));
            using var res = await http.SendAsync(req, cts.Token);
            res.EnsureSuccessStatusCode();
            using var doc = JsonDocument.Parse(await res.Content.ReadAsStringAsync(cts.Token));
            var data = doc.RootElement.GetProperty("data");
            _credits = new Credits(data.GetProperty("total_credits").GetDouble(), data.GetProperty("total_usage").GetDouble());
            _creditsAt = DateTime.UtcNow;
            return _credits;
        }
        catch (Exception e) when (e is HttpRequestException or JsonException or OperationCanceledException or KeyNotFoundException or InvalidOperationException)
        {
            log.LogWarning("Could not fetch the account balance: {Message}", e.Message);
            return null;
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
