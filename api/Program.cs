using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Http.Features;
using Paperwork;
using Paperwork.Auth;
using Paperwork.Data;
using Paperwork.Endpoints;
using Paperwork.Mcp;
using Paperwork.Pipeline;
using Paperwork.Reading;
using Paperwork.Status;

var builder = WebApplication.CreateBuilder(args);

const long MaxUpload = 300L * 1024 * 1024;
builder.WebHost.ConfigureKestrel(k => k.Limits.MaxRequestBodySize = MaxUpload);
builder.Services.Configure<FormOptions>(f => f.MultipartBodyLengthLimit = MaxUpload);
// A malformed request body should reach the error handler below instead of ending as a bare 400.
builder.Services.Configure<Microsoft.AspNetCore.Routing.RouteHandlerOptions>(o => o.ThrowOnBadRequest = true);

builder.Services.AddSingleton<AppOptions>();
builder.Services.AddSingleton<Db>();
builder.Services.AddSingleton<DocumentStore>();
builder.Services.AddSingleton<CatalogStore>();
builder.Services.AddSingleton<SettingsStore>();
builder.Services.AddSingleton<AuthStore>();
builder.Services.AddSingleton<ReadQueue>();
builder.Services.AddSingleton<IngestService>();
builder.Services.AddSingleton<PageImages>();
builder.Services.AddSingleton<Reader>();
builder.Services.AddSingleton<ActivityLog>();
builder.Services.AddSingleton<UsageStore>();
builder.Services.AddSingleton<Storage>();
builder.Services.AddSingleton<ExchangeRate>();
builder.Services.AddHostedService(sp => sp.GetRequiredService<ExchangeRate>());
// A long scan can take the model minutes; the client waits for it.
builder.Services.AddSingleton(sp => new OpenRouter(
    new HttpClient { Timeout = TimeSpan.FromMinutes(15) },
    sp.GetRequiredService<AppOptions>(), sp.GetRequiredService<UsageStore>(), sp.GetRequiredService<ActivityLog>(),
    sp.GetRequiredService<ILogger<OpenRouter>>()));
builder.Services.AddHostedService<Worker>();

// The assistant's way in: MCP over plain HTTP requests, no sessions, four tools that only read.
builder.Services.AddMcpServer(o =>
    {
        o.ServerInfo = new() { Name = "paperwork", Title = "Paperwork", Version = "2.0.0" };
        o.ServerInstructions = ArchiveTools.Instructions;
    })
    .WithHttpTransport(o => o.SessionMode = ModelContextProtocol.AspNetCore.HttpServerSessionMode.Stateless)
    .WithTools<ArchiveTools>();

builder.Services.AddAuthentication(AuthHandler.SchemeName)
    .AddScheme<AuthenticationSchemeOptions, AuthHandler>(AuthHandler.SchemeName, null);
builder.Services.AddAuthorizationBuilder()
    .AddPolicy(AuthHandler.SessionPolicy, p => p.RequireClaim("scope", "session"))
    .AddPolicy(AuthHandler.IngestPolicy, p => p.RequireClaim("scope", "session", AuthStore.IngestScope))
    .AddPolicy(AuthHandler.ReadPolicy, p => p.RequireClaim("scope", AuthStore.ReadScope));

var app = builder.Build();

Dapper.DefaultTypeMap.MatchNamesWithUnderscores = true;
var options = app.Services.GetRequiredService<AppOptions>();
Directory.CreateDirectory(Path.Combine(options.DataDir, "documents"));
app.Services.GetRequiredService<Db>().Init();
app.Services.GetRequiredService<SettingsStore>().Seed();
var activity = app.Services.GetRequiredService<ActivityLog>();
activity.Info("started");
if (options.OpenRouterApiKey is null)
    app.Logger.LogWarning("No OpenRouter API key (OPENROUTER_API_KEY or OPENROUTER_API_KEY_FILE): documents are stored but not read");

// Every API error leaves as { error, message }: a stable code the app translates, plus plain English.
app.Use(async (http, next) =>
{
    try
    {
        await next(http);
    }
    catch (Exception e) when (!http.Response.HasStarted && http.Request.Path.StartsWithSegments("/api"))
    {
        var (status, code, message) = e switch
        {
            ApiException api => (api.Status, api.Code, api.Message),
            BadHttpRequestException { StatusCode: 413 } => (413, "too_large", "The upload is larger than the server accepts"),
            InvalidDataException when http.Request.HasFormContentType => (413, "too_large", "The upload is larger than the server accepts"),
            BadHttpRequestException bad => (bad.StatusCode, "bad_request", "The request could not be understood"),
            _ => (500, "server_error", "Something went wrong on the server"),
        };
        if (status == 500)
        {
            app.Logger.LogError(e, "Request failed: {Path}", http.Request.Path);
            activity.Error("server_error", detail: new { path = http.Request.Path.Value, message = e.Message });
        }
        http.Response.Clear();
        http.Response.StatusCode = status;
        await http.Response.WriteAsJsonAsync(new { error = code, message });
    }
});

app.UseAuthentication();
app.UseAuthorization();

// Everything under /api needs the browser session unless a route says otherwise.
var api = app.MapGroup("/api").RequireAuthorization(AuthHandler.SessionPolicy);
api.MapGet("/health", () => new { ok = true }).AllowAnonymous();
AuthEndpoints.Map(api);
DocumentEndpoints.Map(api);
DocumentEndpoints.MapIngest(app);
CatalogEndpoints.Map(api);
StatusEndpoints.Map(api);
api.MapFallback(() => Results.Json(new { error = "not_found", message = "No such route" }, statusCode: 404)).AllowAnonymous();

// Outside /api, like ingest: this door opens for a read token and for nothing else, and a read
// token opens no other door. This is the only address that needs to be reachable from outside
// when an assistant in the cloud is to connect.
app.MapMcp("/mcp").RequireAuthorization(AuthHandler.ReadPolicy);
// Without sessions, MCP is POST only. Some clients still try GET (for a notification stream) and
// take a 405 as "not offered"; left unmapped, that GET would be answered with the web app's index.html.
app.MapMethods("/mcp", ["GET", "DELETE"], (HttpResponse res) =>
{
    res.Headers.Allow = "POST";
    return Results.StatusCode(405);
});

// The built web app, when there is one (in the container, or after `npm run build`).
var webRoot = options.WebRoot ?? Path.GetFullPath(Path.Combine(app.Environment.ContentRootPath, "..", "web", "dist"));
if (File.Exists(Path.Combine(webRoot, "index.html")))
{
    var files = new Microsoft.Extensions.FileProviders.PhysicalFileProvider(webRoot);
    app.UseStaticFiles(new StaticFileOptions
    {
        FileProvider = files,
        OnPrepareResponse = ctx =>
        {
            // Hashed build assets can be cached for good; index.html must always be fresh.
            ctx.Context.Response.Headers.CacheControl =
                ctx.Context.Request.Path.StartsWithSegments("/assets") ? "public, max-age=31536000, immutable" : "no-cache";
        },
    });
    app.MapFallbackToFile("index.html", new StaticFileOptions
    {
        FileProvider = files,
        OnPrepareResponse = ctx => ctx.Context.Response.Headers.CacheControl = "no-cache",
    });
}

app.Run();
