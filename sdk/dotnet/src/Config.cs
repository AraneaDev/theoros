namespace UsageTrackerSdk
{
    /// <summary>
    /// Configuration for the Usage Tracker .NET SDK.
    /// </summary>
    public class UsageTrackerConfig
    {
        /// <summary>Project API key (required).</summary>
        public string ApiKey { get; set; }

        /// <summary>Full URL of the ingest endpoint, e.g. "https://analytics.example.com/api/v1/events".</summary>
        public string Endpoint { get; set; }

        /// <summary>Max events in queue before an automatic flush (default: 50).</summary>
        public int BatchSize { get; set; } = 50;

        /// <summary>Milliseconds between automatic flushes (default: 30000).</summary>
        public int FlushIntervalMs { get; set; } = 30000;

        /// <summary>Max retry attempts on 429/503 responses (default: 3).</summary>
        public int MaxRetries { get; set; } = 3;

        /// <summary>Deployment environment label, e.g. "production", "staging".</summary>
        public string Environment { get; set; }

        /// <summary>Application release/version string.</summary>
        public string Release { get; set; }
    }
}
