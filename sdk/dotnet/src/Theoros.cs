using System;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
using System.Threading.Tasks;

namespace TheorosSdk
{
    /// <summary>
    /// Theoros — .NET server-side error tracking SDK.
    ///
    /// Captures exceptions and error messages, batches them, and sends them
    /// to the Theoros API. Designed to be non-blocking and safe for
    /// production use.
    /// </summary>
    public class Theoros : IDisposable
    {
        private const int MaxMessageLength = 500;
        private const int MaxStackLength = 2048;
        private const int DedupWindowMs = 5000;

        /// <summary>Regex to extract filename and line number from a .NET stack frame.</summary>
        private static readonly Regex StackFrameRegex = new Regex(
            @"at\s+.+?\s+in\s+(.+?):line\s+(\d+)",
            RegexOptions.Compiled
        );

        private readonly Transport _transport;
        private readonly string _runtime;
        private readonly string _environment;
        private readonly string _release;

        private string _lastErrorMessage;
        private long _lastErrorTime;
        private bool _globalHandlersInstalled;

        public Theoros(TheorosConfig config)
        {
            if (string.IsNullOrEmpty(config.ApiKey))
                throw new ArgumentException("Theoros: ApiKey is required");
            if (string.IsNullOrEmpty(config.Endpoint))
                throw new ArgumentException("Theoros: Endpoint is required");

            _transport = new Transport(
                config.ApiKey,
                EventsUrl(config.Endpoint),
                config.BatchSize,
                config.FlushIntervalMs,
                config.MaxRetries
            );

            _runtime = DetectRuntime();
            _environment = config.Environment;
            _release = config.Release;
        }

        /// <summary>The address of the server is enough; a URL with a path is used as it is.</summary>
        private static string EventsUrl(string endpoint)
        {
            var url = endpoint.TrimEnd('/');
            return Regex.IsMatch(url, "^https?://[^/]+$", RegexOptions.IgnoreCase) ? url + "/api/v1/events" : url;
        }

        /// <summary>
        /// Capture an Exception and queue it for delivery.
        /// Never throws. If payload construction or enqueue fails the error is silently discarded.
        /// </summary>
        public void CaptureException(Exception error, ErrorContext context = null)
        {
            try
            {
                if (IsDuplicateError(error.Message)) return;
                var payload = BuildPayload(error, context);
                var envelope = new EventEnvelope { Type = "error", Payload = payload };
                _transport.Enqueue(envelope);
            }
            catch
            {
                // Non-blocking: never throw from capture.
            }
        }

        /// <summary>
        /// Capture a plain message string as an error event.
        /// Creates a synthetic Exception to obtain a stack trace, then queues the event.
        /// </summary>
        public void CaptureMessage(string message, string severity = "error", ErrorContext context = null)
        {
            try
            {
                if (IsDuplicateError(message)) return;
                var syntheticError = new Exception(message);
                var ctx = context ?? new ErrorContext();
                if (ctx.Severity == null)
                {
                    ctx.Severity = severity;
                }
                var payload = BuildPayload(syntheticError, ctx);
                var envelope = new EventEnvelope { Type = "error", Payload = payload };
                _transport.Enqueue(envelope);
            }
            catch
            {
                // Non-blocking: never throw from capture.
            }
        }

        /// <summary>Flush all queued events immediately.</summary>
        public Task FlushAsync()
        {
            return _transport.FlushAsync();
        }

        /// <summary>Stop the SDK: clear timers and flush remaining events.</summary>
        public Task CloseAsync()
        {
            return _transport.CloseAsync();
        }

        /// <summary>
        /// Install global handlers for AppDomain.UnhandledException and
        /// TaskScheduler.UnobservedTaskException.
        /// </summary>
        public void SetupGlobalHandlers()
        {
            if (_globalHandlersInstalled) return;
            _globalHandlersInstalled = true;

            AppDomain.CurrentDomain.UnhandledException += (sender, args) =>
            {
                if (args.ExceptionObject is Exception ex)
                {
                    CaptureException(ex, new ErrorContext { Severity = "fatal" });
                    _transport.FlushAsync().GetAwaiter().GetResult();
                }
            };

            TaskScheduler.UnobservedTaskException += (sender, args) =>
            {
                CaptureException(args.Exception, new ErrorContext { Severity = "error" });
            };
        }

        /// <summary>
        /// Build the full error payload from an Exception and optional context.
        /// </summary>
        public ErrorPayload BuildPayload(Exception error, ErrorContext context = null)
        {
            var stackTrace = error.StackTrace;
            var (filename, lineno) = ParseStack(stackTrace);
            var endpointValue = context?.Endpoint ?? "";
            var errClass = error.GetType().Name;
            var fingerprint = Djb2Hash(errClass + "|" + filename + "|" + lineno + "|" + "server");

            var payload = new ErrorPayload
            {
                Source = "server",
                Message = (error.Message ?? "Unknown error").Length > MaxMessageLength
                    ? (error.Message ?? "Unknown error").Substring(0, MaxMessageLength)
                    : (error.Message ?? "Unknown error"),
                Stack = stackTrace != null
                    ? (stackTrace.Length > MaxStackLength ? stackTrace.Substring(0, MaxStackLength) : stackTrace)
                    : null,
                Filename = filename,
                Lineno = lineno,
                ErrorClass = errClass,
                Fingerprint = fingerprint,
                Runtime = _runtime,
                Endpoint = endpointValue,
                HttpStatus = context?.HttpStatus,
                Severity = context?.Severity ?? "error",
                RequestId = context?.RequestId,
                Url = endpointValue,
            };

            if (_environment != null) payload.Environment = _environment;
            if (_release != null) payload.Release = _release;

            return payload;
        }

        public void Dispose()
        {
            _transport?.Dispose();
        }

        /// <summary>Detect the .NET runtime version string.</summary>
        private static string DetectRuntime()
        {
            return "dotnet-" + RuntimeInformation.FrameworkDescription;
        }

        /// <summary>
        /// Parse the first relevant stack frame to extract filename and line number.
        /// </summary>
        private static (string filename, int lineno) ParseStack(string stack)
        {
            if (string.IsNullOrEmpty(stack))
                return ("unknown", 0);

            var lines = stack.Split(new[] { '\n', '\r' }, StringSplitOptions.RemoveEmptyEntries);
            foreach (var line in lines)
            {
                var match = StackFrameRegex.Match(line);
                if (match.Success)
                {
                    var filename = match.Groups[1].Value;
                    var lineno = int.Parse(match.Groups[2].Value);
                    return (filename, lineno);
                }
            }

            return ("unknown", 0);
        }

        /// <summary>
        /// Simple djb2 string hash. Returns a hex string.
        /// Used for code-structural error fingerprinting.
        /// </summary>
        private static string Djb2Hash(string str)
        {
            uint hash = 5381;
            foreach (char c in str)
            {
                hash = ((hash << 5) + hash + (uint)c);
            }
            return hash.ToString("x");
        }

        /// <summary>Return true if the same error message was seen within DedupWindowMs.</summary>
        private bool IsDuplicateError(string message)
        {
            var now = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
            if (message == _lastErrorMessage && now - _lastErrorTime < DedupWindowMs)
            {
                return true;
            }
            _lastErrorMessage = message;
            _lastErrorTime = now;
            return false;
        }
    }
}
