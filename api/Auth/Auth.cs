using System.Buffers.Binary;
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

/// <summary>Time-based one-time codes (RFC 6238) with the parameters every authenticator app
/// understands: HMAC-SHA1, six digits, a new code every 30 seconds.</summary>
public static class Totp
{
    private const int Period = 30;
    private const string Base32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

    /// <summary>160 random bits, as the base32 text an authenticator app takes.</summary>
    public static string NewSecret()
    {
        var bytes = RandomNumberGenerator.GetBytes(20);
        var sb = new StringBuilder(32);
        for (int i = 0, buffer = 0, bits = 0; i < bytes.Length; i++)
        {
            buffer = (buffer << 8) | bytes[i];
            for (bits += 8; bits >= 5; bits -= 5)
                sb.Append(Base32[(buffer >> (bits - 5)) & 31]);
        }
        return sb.ToString();
    }

    private static byte[] Key(string secret)
    {
        var bytes = new List<byte>(20);
        int buffer = 0, bits = 0;
        foreach (var ch in secret.ToUpperInvariant())
        {
            var value = Base32.IndexOf(ch);
            if (value < 0)
                continue;
            buffer = ((buffer << 5) | value) & 0xFFFF;
            bits += 5;
            if (bits >= 8)
            {
                bits -= 8;
                bytes.Add((byte)(buffer >> bits));
            }
        }
        return bytes.ToArray();
    }

    public static string Code(string secret, long step)
    {
        Span<byte> counter = stackalloc byte[8];
        BinaryPrimitives.WriteInt64BigEndian(counter, step);
        Span<byte> mac = stackalloc byte[20];
        HMACSHA1.HashData(Key(secret), counter, mac);
        var at = mac[19] & 0x0F;
        var number = ((mac[at] & 0x7F) << 24) | (mac[at + 1] << 16) | (mac[at + 2] << 8) | mac[at + 3];
        return (number % 1_000_000).ToString("000000");
    }

    /// <summary>The time step a code belongs to, or null when it is not a current code. The phone's
    /// clock may be one step (30 seconds) off either way.</summary>
    public static long? Match(string secret, string code, DateTimeOffset now)
    {
        var current = now.ToUnixTimeSeconds() / Period;
        var given = Encoding.ASCII.GetBytes(code);
        long? found = null;
        foreach (var step in (long[])[current - 1, current, current + 1])
            if (CryptographicOperations.FixedTimeEquals(Encoding.ASCII.GetBytes(Code(secret, step)), given))
                found ??= step;
        return found;
    }
}

public enum SignInResult { Ok, OkByRecoveryCode, Refused }
public record TotpStatus(bool Enabled, string? EnabledAt, int RecoveryCodes);

public record TokenDto(long Id, string Name, string Scope, string Prefix, string CreatedAt, string? LastUsedAt);

/// <summary>One account, browser sessions, and the long-lived tokens: the iPhone Shortcut's
/// (scope "ingest") and an assistant's (scope "read"). Only hashes of sessions and tokens are stored.</summary>
public class AuthStore(Db db)
{
    public const string Cookie = "pw_session";
    public const string IngestScope = "ingest";
    public const string ReadScope = "read";
    private static readonly TimeSpan SessionLifetime = TimeSpan.FromDays(60);

    // Slows down guessing if the app is reachable from outside: 8 failures per 10 minutes, wrong
    // passwords and wrong sign-in codes counted together. That also makes six-digit codes safe to rely on.
    private readonly Lock _gate = new();
    private readonly Queue<DateTime> _failures = new();
    private const int RecoveryCodeCount = 10;
    private const int RecoveryCodeLength = 12;
    // No 0/o, 1/l/i: recovery codes get written down and typed back in.
    private const string RecoveryAlphabet = "abcdefghjkmnpqrstuvwxyz23456789";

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
            Failed();
        return ok;
    }

    private void Failed()
    {
        lock (_gate)
            _failures.Enqueue(DateTime.UtcNow);
    }

    private void RequirePassword(string password)
    {
        if (!CheckPassword(password))
            throw new ApiException(401, "invalid_password", "The password is wrong");
    }

    public bool TotpEnabled()
    {
        using var c = db.Open();
        return c.ExecuteScalar<int>("SELECT COUNT(*) FROM account WHERE id = 1 AND totp_secret IS NOT NULL") > 0;
    }

    public TotpStatus TotpStatus()
    {
        using var c = db.Open();
        var since = c.QuerySingleOrDefault<string?>("SELECT totp_enabled_at FROM account WHERE id = 1 AND totp_secret IS NOT NULL");
        return new TotpStatus(since is not null, since, c.ExecuteScalar<int>("SELECT COUNT(*) FROM recovery_codes"));
    }

    /// <summary>Signing in: the password, and with two-step sign-in on also a current code from the
    /// authenticator app or an unused recovery code. Which of the two was wrong is not told apart,
    /// so a guessed password cannot be confirmed without the second step.</summary>
    public SignInResult SignIn(string password, string? code)
    {
        if (!CheckPassword(password))
            return SignInResult.Refused;
        using var c = db.Open();
        var secret = c.QuerySingleOrDefault<string?>("SELECT totp_secret FROM account WHERE id = 1");
        if (secret is null)
            return SignInResult.Ok;

        var given = Tidy(code);
        if (given.Length == 6 && given.All(char.IsAsciiDigit))
        {
            // The step has to be newer than the last one accepted: a code that was seen or sent once is spent.
            if (Totp.Match(secret, given, DateTimeOffset.UtcNow) is { } step
                && c.Execute("UPDATE account SET totp_last_step = @step WHERE id = 1 AND totp_last_step < @step", new { step }) > 0)
                return SignInResult.Ok;
        }
        else if (given.Length == RecoveryCodeLength
                 && c.Execute("DELETE FROM recovery_codes WHERE code_hash = @h", new { h = Sha(given) }) > 0)
            return SignInResult.OkByRecoveryCode;

        Failed();
        return SignInResult.Refused;
    }

    /// <summary>First half of switching two-step sign-in on: a new secret for the authenticator app.
    /// Nothing changes for signing in until a code made from it has been shown (EnableTotp).</summary>
    public string BeginTotp(string password)
    {
        RequirePassword(password);
        if (TotpEnabled())
            throw new ApiException(409, "totp_on", "Two-step sign-in is already on");
        var secret = Totp.NewSecret();
        using var c = db.Open();
        c.Execute("UPDATE account SET totp_pending = @secret WHERE id = 1", new { secret });
        return secret;
    }

    /// <summary>Second half: a code proves the app has the secret. Returns the recovery codes, this
    /// once. Every other browser was signed in with the password alone and is signed out.</summary>
    public IReadOnlyList<string> EnableTotp(string? code, string? currentSession)
    {
        using var c = db.Open();
        var pending = c.QuerySingleOrDefault<string?>("SELECT totp_pending FROM account WHERE id = 1 AND totp_secret IS NULL")
            ?? throw new ApiException(409, "totp_not_started", "Start setting up two-step sign-in first");
        if (Totp.Match(pending, Tidy(code), DateTimeOffset.UtcNow) is not { } step)
            throw new ApiException(400, "invalid_code", "That code is not right");

        using var tx = c.BeginTransaction();
        c.Execute(
            "UPDATE account SET totp_secret = totp_pending, totp_pending = NULL, totp_enabled_at = @now, totp_last_step = @step WHERE id = 1",
            new { now = Db.Now(), step }, tx);
        var codes = NewRecoveryCodes(c, tx);
        c.Execute("DELETE FROM sessions WHERE token_hash <> @h", new { h = Sha(currentSession ?? "") }, tx);
        tx.Commit();
        return codes;
    }

    public void DisableTotp(string password)
    {
        RequirePassword(password);
        using var c = db.Open();
        c.Execute("UPDATE account SET totp_secret = NULL, totp_pending = NULL, totp_enabled_at = NULL, totp_last_step = 0 WHERE id = 1; DELETE FROM recovery_codes;");
    }

    /// <summary>A fresh set of recovery codes; the old ones stop working.</summary>
    public IReadOnlyList<string> RenewRecoveryCodes(string password)
    {
        RequirePassword(password);
        if (!TotpEnabled())
            throw new ApiException(409, "totp_off", "Two-step sign-in is not on");
        using var c = db.Open();
        using var tx = c.BeginTransaction();
        var codes = NewRecoveryCodes(c, tx);
        tx.Commit();
        return codes;
    }

    private static List<string> NewRecoveryCodes(System.Data.IDbConnection c, System.Data.IDbTransaction tx)
    {
        c.Execute("DELETE FROM recovery_codes", transaction: tx);
        var codes = new List<string>();
        for (var i = 0; i < RecoveryCodeCount; i++)
        {
            var code = RandomNumberGenerator.GetString(RecoveryAlphabet, RecoveryCodeLength);
            c.Execute("INSERT INTO recovery_codes (code_hash) VALUES (@h)", new { h = Sha(code) }, tx);
            codes.Add($"{code[..4]}-{code[4..8]}-{code[8..]}");
        }
        return codes;
    }

    /// <summary>A code as typed, without the spaces and dashes people and apps put in.</summary>
    private static string Tidy(string? code) =>
        new string((code ?? "").Where(char.IsAsciiLetterOrDigit).ToArray()).ToLowerInvariant();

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
        // Behind a tunnel or reverse proxy the app itself is spoken to over plain HTTP; the proxy
        // says what the browser used. Believing it here can only ever make the cookie stricter.
        Secure = request.IsHttps || string.Equals(request.Headers["X-Forwarded-Proto"], "https", StringComparison.OrdinalIgnoreCase),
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
