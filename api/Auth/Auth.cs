using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Text.Encodings.Web;
using Dapper;
using Microsoft.AspNetCore.Authentication;
using Microsoft.Extensions.Options;
using Paperwork.Data;

namespace Paperwork.Auth;

/// <summary>PBKDF2 password hashing as a self-describing string: pbkdf2$iterations$salt$hash.</summary>
public static class PasswordHasher
{
    private const int Iterations = 210_000;

    public static string Hash(string password)
    {
        var salt = RandomNumberGenerator.GetBytes(16);
        var hash = Rfc2898DeriveBytes.Pbkdf2(password, salt, Iterations, HashAlgorithmName.SHA256, 32);
        return $"pbkdf2${Iterations}${Convert.ToBase64String(salt)}${Convert.ToBase64String(hash)}";
    }

    public static bool Verify(string password, string stored)
    {
        try
        {
            var parts = stored.Split('$');
            if (parts.Length != 4 || parts[0] != "pbkdf2")
                return false;
            var salt = Convert.FromBase64String(parts[2]);
            var expected = Convert.FromBase64String(parts[3]);
            var actual = Rfc2898DeriveBytes.Pbkdf2(password, salt, int.Parse(parts[1]), HashAlgorithmName.SHA256, expected.Length);
            return CryptographicOperations.FixedTimeEquals(actual, expected);
        }
        catch (FormatException)
        {
            return false;
        }
    }
}

public record TokenDto(long Id, string Name, string Scope, string Prefix, string CreatedAt, string? LastUsedAt);

/// <summary>One account, browser sessions, and the long-lived tokens: the iPhone Shortcut's
/// (scope "ingest") and an assistant's (scope "read"). Only hashes of sessions and tokens are stored.</summary>
public class AuthStore(Db db)
{
    public const string Cookie = "pw_session";
    public const string IngestScope = "ingest";
    public const string ReadScope = "read";
    private static readonly TimeSpan SessionLifetime = TimeSpan.FromDays(60);

    // Slows down password guessing if the app is reachable from outside: 8 failures per 10 minutes.
    private readonly Lock _gate = new();
    private readonly Queue<DateTime> _failures = new();

    public bool SetupNeeded()
    {
        using var c = db.Open();
        return c.ExecuteScalar<int>("SELECT COUNT(*) FROM account") == 0;
    }

    public void Setup(string password)
    {
        CheckStrength(password);
        using var c = db.Open();
        var inserted = c.Execute("INSERT OR IGNORE INTO account (id, password_hash, created_at) VALUES (1, @h, @now)",
            new { h = PasswordHasher.Hash(password), now = Db.Now() });
        if (inserted == 0)
            throw new ApiException(409, "setup_done", "The password has already been set");
    }

    public bool CheckPassword(string password)
    {
        lock (_gate)
        {
            while (_failures.Count > 0 && _failures.Peek() < DateTime.UtcNow.AddMinutes(-10))
                _failures.Dequeue();
            if (_failures.Count >= 8)
                throw new ApiException(429, "too_many_attempts", "Too many failed attempts; try again in a few minutes");
        }
        using var c = db.Open();
        var hash = c.QuerySingleOrDefault<string>("SELECT password_hash FROM account WHERE id = 1");
        var ok = hash is not null && PasswordHasher.Verify(password, hash);
        if (!ok)
            lock (_gate)
                _failures.Enqueue(DateTime.UtcNow);
        return ok;
    }

    public void ChangePassword(string current, string next)
    {
        if (!CheckPassword(current))
            throw new ApiException(401, "invalid_password", "The current password is wrong");
        CheckStrength(next);
        using var c = db.Open();
        c.Execute("UPDATE account SET password_hash = @h WHERE id = 1", new { h = PasswordHasher.Hash(next) });
        // A changed password signs every browser out; the caller gets a fresh session.
        c.Execute("DELETE FROM sessions");
    }

    private static void CheckStrength(string password)
    {
        if (string.IsNullOrEmpty(password) || password.Length < 8)
            throw new ApiException(400, "weak_password", "The password needs at least 8 characters");
    }

    public string CreateSession()
    {
        var token = NewToken("pws_");
        using var c = db.Open();
        c.Execute("DELETE FROM sessions WHERE expires_at < @now", new { now = Db.Now() });
        c.Execute("INSERT INTO sessions (token_hash, created_at, expires_at) VALUES (@h, @now, @exp)",
            new { h = Sha(token), now = Db.Now(), exp = DateTime.UtcNow.Add(SessionLifetime).ToString("yyyy-MM-ddTHH:mm:ssZ") });
        return token;
    }

    public bool SessionValid(string token)
    {
        using var c = db.Open();
        return c.ExecuteScalar<int>("SELECT COUNT(*) FROM sessions WHERE token_hash = @h AND expires_at > @now",
            new { h = Sha(token), now = Db.Now() }) > 0;
    }

    public void EndSession(string token)
    {
        using var c = db.Open();
        c.Execute("DELETE FROM sessions WHERE token_hash = @h", new { h = Sha(token) });
    }

    public static CookieOptions CookieOptions(HttpRequest request) => new()
    {
        HttpOnly = true,
        SameSite = SameSiteMode.Strict,
        Secure = request.IsHttps,
        Path = "/",
        MaxAge = SessionLifetime,
    };

    public IReadOnlyList<TokenDto> Tokens()
    {
        using var c = db.Open();
        return c.Query<(long Id, string Name, string Scope, string Prefix, string CreatedAt, string? LastUsedAt)>(
                "SELECT id, name, scope, prefix, created_at, last_used_at FROM ingest_tokens ORDER BY id DESC")
            .Select(r => new TokenDto(r.Id, r.Name, r.Scope, r.Prefix, r.CreatedAt, r.LastUsedAt)).ToList();
    }

    /// <summary>scope is "ingest" or "read". The prefix tells the two apart at a glance: pwk_ adds, pwr_ reads.</summary>
    public (long Id, string Token) CreateToken(string name, string scope)
    {
        var token = NewToken(scope == ReadScope ? "pwr_" : "pwk_");
        using var c = db.Open();
        var id = c.ExecuteScalar<long>(
            "INSERT INTO ingest_tokens (name, token_hash, prefix, created_at, scope) VALUES (@name, @h, @prefix, @now, @scope); SELECT last_insert_rowid();",
            new { name, h = Sha(token), prefix = token[..10], now = Db.Now(), scope });
        return (id, token);
    }

    public bool DeleteToken(long id)
    {
        using var c = db.Open();
        return c.Execute("DELETE FROM ingest_tokens WHERE id = @id", new { id }) > 0;
    }

    /// <summary>What a token may do ("ingest" or "read"), or null when there is no such token. Notes the use.</summary>
    public string? TokenScope(string token)
    {
        using var c = db.Open();
        return c.QuerySingleOrDefault<string>(
            "UPDATE ingest_tokens SET last_used_at = @now WHERE token_hash = @h RETURNING scope", new { h = Sha(token), now = Db.Now() });
    }

    private static string NewToken(string prefix) =>
        prefix + Convert.ToBase64String(RandomNumberGenerator.GetBytes(32)).Replace('+', '-').Replace('/', '_').TrimEnd('=');

    private static string Sha(string token) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token)));
}

/// <summary>Three ways in: the browser's session cookie (full access), a bearer ingest token (may
/// only add documents) or a bearer read token (may only read, and only through /mcp). The "scope"
/// claim tells the policies which one it was.</summary>
public class AuthHandler(
    IOptionsMonitor<AuthenticationSchemeOptions> options, ILoggerFactory logger, UrlEncoder encoder, AuthStore auth)
    : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
{
    public const string SchemeName = "paperwork";
    public const string SessionPolicy = "session";
    public const string IngestPolicy = "ingest";
    public const string ReadPolicy = "read";

    protected override Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        if (Request.Cookies.TryGetValue(AuthStore.Cookie, out var session) && auth.SessionValid(session))
            return Task.FromResult(Ticket("session"));

        var header = Request.Headers.Authorization.ToString();
        if (header.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase) && auth.TokenScope(header[7..].Trim()) is { } scope)
            return Task.FromResult(Ticket(scope));

        return Task.FromResult(AuthenticateResult.NoResult());
    }

    private static AuthenticateResult Ticket(string scope)
    {
        var identity = new ClaimsIdentity([new Claim("scope", scope)], SchemeName);
        return AuthenticateResult.Success(new AuthenticationTicket(new ClaimsPrincipal(identity), SchemeName));
    }

    protected override Task HandleChallengeAsync(AuthenticationProperties properties)
    {
        Response.StatusCode = 401;
        // MCP clients look for this header to learn that a bearer token is expected.
        if (Request.Path.StartsWithSegments("/mcp"))
            Response.Headers.WWWAuthenticate = "Bearer";
        return Response.WriteAsJsonAsync(new { error = "unauthorized", message = "Sign in first" });
    }

    protected override Task HandleForbiddenAsync(AuthenticationProperties properties)
    {
        Response.StatusCode = 403;
        var message = Context.User.HasClaim("scope", AuthStore.ReadScope)
            ? "This token can only read documents, through /mcp"
            : Context.User.HasClaim("scope", AuthStore.IngestScope)
                ? "This token can only add documents"
                : "Not allowed here";
        return Response.WriteAsJsonAsync(new { error = "unauthorized", message });
    }
}
