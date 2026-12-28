using System.Text.Json.Serialization;

namespace UsageTrackerSdk
{
    /// <summary>
    /// Shape of a single error event payload sent to the API.
    /// </summary>
    public class ErrorPayload
    {
        [JsonPropertyName("source")]
        public string Source { get; set; } = "server";

        [JsonPropertyName("message")]
        public string Message { get; set; }

        [JsonPropertyName("stack")]
        public string Stack { get; set; }

        [JsonPropertyName("filename")]
        public string Filename { get; set; }

        [JsonPropertyName("lineno")]
        public int Lineno { get; set; }

        [JsonPropertyName("error_class")]
        public string ErrorClass { get; set; }

        [JsonPropertyName("fingerprint")]
        public string Fingerprint { get; set; }

        [JsonPropertyName("runtime")]
        public string Runtime { get; set; }

        [JsonPropertyName("endpoint")]
        public string Endpoint { get; set; } = "";

        [JsonPropertyName("http_status")]
        public int? HttpStatus { get; set; }

        [JsonPropertyName("severity")]
        public string Severity { get; set; } = "error";

        [JsonPropertyName("request_id")]
        public string RequestId { get; set; }

        [JsonPropertyName("url")]
        public string Url { get; set; } = "";

        [JsonPropertyName("environment")]
        [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
        public string Environment { get; set; }

        [JsonPropertyName("release")]
        [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
        public string Release { get; set; }
    }

    /// <summary>
    /// Wire format for a single event in the batch request body.
    /// </summary>
    public class EventEnvelope
    {
        [JsonPropertyName("type")]
        public string Type { get; set; } = "error";

        [JsonPropertyName("payload")]
        public ErrorPayload Payload { get; set; }
    }

    /// <summary>
    /// Wire format for the full batch request body sent to POST /api/v1/events.
    /// </summary>
    public class BatchRequestBody
    {
        [JsonPropertyName("events")]
        public EventEnvelope[] Events { get; set; }

        [JsonPropertyName("sessionId")]
        public string SessionId { get; set; }

        [JsonPropertyName("visitorId")]
        public object VisitorId { get; set; }
    }
}
