using Paperwork.Auth;
using Paperwork.Data;
using Paperwork.Status;

namespace Paperwork.Endpoints;

public record PasswordBody(string? Password);
public record LoginBody(string? Password, string? Code);
public record CodeBody(string? Code);
public record ChangePasswordBody(string? Current, string? Next);
public record NameBody(string? Name);
public record TokenBody(string? Name, string? Scope);

public static class AuthEndpoints
{
    public static void Map(RouteGroupBuilder api)
    {
        var g = api.MapGroup("/auth");

        g.MapGet("/state", (HttpContext http, AuthStore auth) => new
        {
            setupNeeded = auth.SetupNeeded(),
            authenticated = http.User.HasClaim("scope", "session"),
            // So the sign-in form knows to ask for a code as well.
            totpEnabled = auth.TotpEnabled(),
        }).AllowAnonymous();

        g.MapPost("/setup", (PasswordBody body, HttpContext http, AuthStore auth) =>
        {
            auth.Setup(body.Password ?? "");
            http.Response.Cookies.Append(AuthStore.Cookie, auth.CreateSession(), AuthStore.CookieOptions(http.Request));
            return Results.NoContent();
        }).AllowAnonymous();

        g.MapPost("/login", (LoginBody body, HttpContext http, AuthStore auth, ActivityLog activity) =>
        {
            var result = auth.SetupNeeded() ? SignInResult.Refused : auth.SignIn(body.Password ?? "", body.Code);
            if (result == SignInResult.Refused)
            {
                activity.Warn("login_failed");
                throw auth.TotpEnabled()
                    ? new ApiException(401, "invalid_login", "Wrong password or code")
                    : new ApiException(401, "invalid_password", "Wrong password");
            }
            http.Response.Cookies.Append(AuthStore.Cookie, auth.CreateSession(), AuthStore.CookieOptions(http.Request));
            activity.Info("signed_in");
            if (result == SignInResult.OkByRecoveryCode)
                activity.Warn("recovery_code_used", detail: new { left = auth.TotpStatus().RecoveryCodes });
            return Results.NoContent();
        }).AllowAnonymous();

        g.MapPost("/logout", (HttpContext http, AuthStore auth) =>
        {
            if (http.Request.Cookies.TryGetValue(AuthStore.Cookie, out var token))
                auth.EndSession(token);
            http.Response.Cookies.Delete(AuthStore.Cookie, new CookieOptions { Path = "/" });
            return Results.NoContent();
        }).AllowAnonymous();

        g.MapPost("/password", (ChangePasswordBody body, HttpContext http, AuthStore auth) =>
        {
            auth.ChangePassword(body.Current ?? "", body.Next ?? "");
            http.Response.Cookies.Append(AuthStore.Cookie, auth.CreateSession(), AuthStore.CookieOptions(http.Request));
            return Results.NoContent();
        });

        // Two-step sign-in with an authenticator app. Switching it on, off, or getting new recovery
        // codes asks for the password again: a browser left signed in must not be enough.
        g.MapGet("/totp", (AuthStore auth) => auth.TotpStatus());
        g.MapPost("/totp/setup", (PasswordBody body, AuthStore auth) => new { secret = auth.BeginTotp(body.Password ?? "") });
        g.MapPost("/totp/enable", (CodeBody body, HttpContext http, AuthStore auth, ActivityLog activity) =>
        {
            var recoveryCodes = auth.EnableTotp(body.Code, http.Request.Cookies[AuthStore.Cookie]);
            activity.Info("totp_enabled");
            return new { recoveryCodes };
        });
        g.MapPost("/totp/disable", (PasswordBody body, AuthStore auth, ActivityLog activity) =>
        {
            auth.DisableTotp(body.Password ?? "");
            activity.Warn("totp_disabled");
            return Results.NoContent();
        });
        g.MapPost("/totp/recovery-codes", (PasswordBody body, AuthStore auth, ActivityLog activity) =>
        {
            var recoveryCodes = auth.RenewRecoveryCodes(body.Password ?? "");
            activity.Info("recovery_codes_renewed");
            return new { recoveryCodes };
        });

        // Tokens for the iPhone Shortcut (scope "ingest", the default) and for an assistant that
        // reads the archive (scope "read"). The token itself is shown once, at creation.
        api.MapGet("/tokens", (AuthStore auth) => auth.Tokens());
        api.MapPost("/tokens", (TokenBody body, AuthStore auth, ActivityLog activity) =>
        {
            var scope = string.IsNullOrWhiteSpace(body.Scope) ? AuthStore.IngestScope : body.Scope.Trim();
            if (scope is not (AuthStore.IngestScope or AuthStore.ReadScope))
                throw ApiException.Bad("scope must be ingest or read");
            var name = !string.IsNullOrWhiteSpace(body.Name) ? body.Name.Trim() : scope == AuthStore.ReadScope ? "Assistant" : "iPhone";
            var (id, token) = auth.CreateToken(name, scope);
            activity.Info("token_created", detail: new { name, scope });
            return new { id, name, scope, token };
        });
        api.MapDelete("/tokens/{id:long}", (long id, AuthStore auth, ActivityLog activity) =>
        {
            var name = auth.Tokens().FirstOrDefault(t => t.Id == id)?.Name;
            if (!auth.DeleteToken(id))
                throw ApiException.NotFound();
            activity.Info("token_removed", detail: new { name });
            return Results.NoContent();
        });
    }
}
