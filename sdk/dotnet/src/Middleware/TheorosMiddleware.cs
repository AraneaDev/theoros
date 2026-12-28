#if NETCOREAPP || NET5_0_OR_GREATER
using System;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;

namespace TheorosSdk.Middleware
{
    /// <summary>
    /// ASP.NET Core middleware that captures unhandled exceptions and sends
    /// them to Theoros with HTTP context (method, path, status code, request ID).
    ///
    /// Usage:
    /// <code>
    /// app.UseMiddleware&lt;TheorosMiddleware&gt;(tracker);
    /// </code>
    /// </summary>
    public class TheorosMiddleware
    {
        private readonly RequestDelegate _next;
        private readonly Theoros _tracker;

        public TheorosMiddleware(RequestDelegate next, Theoros tracker)
        {
            _next = next ?? throw new ArgumentNullException(nameof(next));
            _tracker = tracker ?? throw new ArgumentNullException(nameof(tracker));
        }

        public async Task InvokeAsync(HttpContext httpContext)
        {
            try
            {
                await _next(httpContext).ConfigureAwait(false);
            }
            catch (Exception ex)
            {
                var endpoint = $"{httpContext.Request.Method} {httpContext.Request.Path}";
                var statusCode = httpContext.Response.StatusCode >= 400
                    ? httpContext.Response.StatusCode
                    : 500;

                var context = new ErrorContext
                {
                    Endpoint = endpoint,
                    HttpStatus = statusCode,
                    Severity = statusCode >= 500 ? "error" : "warning",
                };

                if (httpContext.Request.Headers.TryGetValue("X-Request-Id", out var requestId))
                {
                    context.RequestId = requestId;
                }

                try
                {
                    _tracker.CaptureException(ex, context);
                }
                catch
                {
                    // Never interfere with the request pipeline.
                }

                throw; // Re-throw so downstream middleware/handlers can still process the error.
            }
        }
    }

    /// <summary>
    /// Extension methods for registering TheorosMiddleware.
    /// </summary>
    public static class TheorosMiddlewareExtensions
    {
        /// <summary>
        /// Adds Theoros error capture middleware to the ASP.NET Core pipeline.
        /// </summary>
        public static Microsoft.AspNetCore.Builder.IApplicationBuilder UseTheoros(
            this Microsoft.AspNetCore.Builder.IApplicationBuilder builder,
            Theoros tracker)
        {
            return builder.UseMiddleware<TheorosMiddleware>(tracker);
        }
    }
}
#endif
