using System;

// Theoros was called Usage Tracker before 1.1. The old names work until 2.0.
namespace UsageTrackerSdk
{
    /// <summary>Old name of <see cref="TheorosSdk.Theoros"/>.</summary>
    [Obsolete("Use TheorosSdk.Theoros. The old name is removed in 2.0.")]
    public class UsageTracker : TheorosSdk.Theoros
    {
        public UsageTracker(TheorosSdk.TheorosConfig config) : base(config) { }
    }

    /// <summary>Old name of <see cref="TheorosSdk.TheorosConfig"/>.</summary>
    [Obsolete("Use TheorosSdk.TheorosConfig. The old name is removed in 2.0.")]
    public class UsageTrackerConfig : TheorosSdk.TheorosConfig { }

    /// <summary>Old name of <see cref="TheorosSdk.ErrorContext"/>.</summary>
    [Obsolete("Use TheorosSdk.ErrorContext. The old name is removed in 2.0.")]
    public class ErrorContext : TheorosSdk.ErrorContext { }
}

#if NETCOREAPP || NET5_0_OR_GREATER
namespace UsageTrackerSdk.Middleware
{
    /// <summary>Old name of the <c>UseTheoros</c> extension.</summary>
    public static class UsageTrackerMiddlewareExtensions
    {
        [Obsolete("Use UseTheoros. The old name is removed in 2.0.")]
        public static Microsoft.AspNetCore.Builder.IApplicationBuilder UseUsageTracker(
            this Microsoft.AspNetCore.Builder.IApplicationBuilder builder,
            TheorosSdk.Theoros tracker)
        {
            return TheorosSdk.Middleware.TheorosMiddlewareExtensions.UseTheoros(builder, tracker);
        }
    }
}
#endif
