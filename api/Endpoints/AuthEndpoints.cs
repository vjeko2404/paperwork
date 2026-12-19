using Paperwork.Auth;
using Paperwork.Data;

namespace Paperwork.Endpoints;

public record PasswordBody(string? Password);
public record ChangePasswordBody(string? Current, string? Next);
public record NameBody(string? Name);

public static class AuthEndpoints
{
    public static void Map(RouteGroupBuilder api)
    {
        var g = api.MapGroup("/auth");

        g.MapGet("/state", (HttpContext http, AuthStore auth) => new
        {
            setupNeeded = auth.SetupNeeded(),
            authenticated = http.User.HasClaim("scope", "session"),
        }).AllowAnonymous();

        g.MapPost("/setup", (PasswordBody body, HttpContext http, AuthStore auth) =>
        {
            auth.Setup(body.Password ?? "");
            http.Response.Cookies.Append(AuthStore.Cookie, auth.CreateSession(), AuthStore.CookieOptions(http.Request));
            return Results.NoContent();
        }).AllowAnonymous();

        g.MapPost("/login", (PasswordBody body, HttpContext http, AuthStore auth) =>
        {
            if (auth.SetupNeeded() || !auth.CheckPassword(body.Password ?? ""))
                throw new ApiException(401, "invalid_password", "Wrong password");
            http.Response.Cookies.Append(AuthStore.Cookie, auth.CreateSession(), AuthStore.CookieOptions(http.Request));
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

        // Tokens for the iPhone Shortcut. The token itself is shown once, at creation.
        api.MapGet("/tokens", (AuthStore auth) => auth.Tokens());
        api.MapPost("/tokens", (NameBody body, AuthStore auth) =>
        {
            var name = string.IsNullOrWhiteSpace(body.Name) ? "iPhone" : body.Name.Trim();
            var (id, token) = auth.CreateToken(name);
            return new { id, name, token };
        });
        api.MapDelete("/tokens/{id:long}", (long id, AuthStore auth) =>
            auth.DeleteToken(id) ? Results.NoContent() : throw ApiException.NotFound());
    }
}
