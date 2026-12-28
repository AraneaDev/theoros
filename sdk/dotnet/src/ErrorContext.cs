namespace UsageTrackerSdk
{
    /// <summary>
    /// Additional context attached to a captured error.
    /// </summary>
    public class ErrorContext
    {
        /// <summary>HTTP method + path, e.g. "POST /api/users".</summary>
        public string Endpoint { get; set; }

        /// <summary>HTTP response status code.</summary>
        public int? HttpStatus { get; set; }

        /// <summary>Error severity (default: "error").</summary>
        public string Severity { get; set; }

        /// <summary>Correlation ID for distributed tracing.</summary>
        public string RequestId { get; set; }
    }
}
