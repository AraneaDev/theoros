using System;
using System.Collections.Concurrent;
using System.Linq;
using System.Net.Http;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;

namespace UsageTrackerSdk
{
    /// <summary>
    /// Transport handles queuing, batching, and HTTP delivery of error events.
    /// Events are queued in memory and flushed either when the batch size is reached
    /// or on a periodic timer. Failed requests to 429/503 endpoints are retried with
    /// exponential backoff.
    /// </summary>
    public class Transport : IDisposable
    {
        private const int BaseRetryDelayMs = 1000;

        private readonly ConcurrentQueue<EventEnvelope> _queue = new ConcurrentQueue<EventEnvelope>();
        private readonly HttpClient _httpClient;
        private readonly string _apiKey;
        private readonly string _endpoint;
        private readonly int _batchSize;
        private readonly int _maxRetries;
        private readonly string _sessionId;
        private readonly Timer _timer;
        private readonly object _flushLock = new object();
        private volatile bool _closed;
        private int _flushing;

        public Transport(string apiKey, string endpoint, int batchSize, int flushIntervalMs, int maxRetries)
        {
            _apiKey = apiKey;
            _endpoint = endpoint;
            _batchSize = batchSize;
            _maxRetries = maxRetries;
            _sessionId = Guid.NewGuid().ToString();
            _httpClient = new HttpClient();

            _timer = new Timer(state => { FlushAsync().ConfigureAwait(false); }, null, flushIntervalMs, flushIntervalMs);
        }

        /// <summary>The session ID for this transport instance.</summary>
        public string SessionId => _sessionId;

        /// <summary>Number of events currently in the queue.</summary>
        public int Pending => _queue.Count;

        /// <summary>Add an event to the queue. Automatically flushes when batchSize is reached.</summary>
        public void Enqueue(EventEnvelope envelope)
        {
            if (_closed) return;
            _queue.Enqueue(envelope);
            if (_queue.Count >= _batchSize)
            {
                FlushAsync().ConfigureAwait(false);
            }
        }

        /// <summary>Flush all queued events to the API.</summary>
        public async Task FlushAsync()
        {
            if (_queue.IsEmpty) return;

            // Prevent concurrent flushes
            if (Interlocked.CompareExchange(ref _flushing, 1, 0) != 0) return;

            try
            {
                var batch = new System.Collections.Generic.List<EventEnvelope>();
                while (_queue.TryDequeue(out var item))
                {
                    batch.Add(item);
                }

                if (batch.Count > 0)
                {
                    await SendBatchAsync(batch.ToArray()).ConfigureAwait(false);
                }
            }
            catch
            {
                // Non-blocking: swallow errors so the app is never affected.
            }
            finally
            {
                Interlocked.Exchange(ref _flushing, 0);
            }
        }

        /// <summary>
        /// Send a batch of events via HTTP POST with retry logic.
        /// Retries with exponential backoff on 429 and 503 responses.
        /// </summary>
        public async Task SendBatchAsync(EventEnvelope[] events)
        {
            var body = new BatchRequestBody
            {
                Events = events,
                SessionId = _sessionId,
                VisitorId = null,
            };

            var json = JsonSerializer.Serialize(body);

            for (int attempt = 0; attempt <= _maxRetries; attempt++)
            {
                try
                {
                    using (var request = new HttpRequestMessage(HttpMethod.Post, _endpoint))
                    {
                        request.Content = new StringContent(json, Encoding.UTF8, "application/json");
                        request.Headers.Add("X-API-Key", _apiKey);

                        using (var response = await _httpClient.SendAsync(request).ConfigureAwait(false))
                        {
                            var status = (int)response.StatusCode;

                            // Success
                            if (response.IsSuccessStatusCode) return;

                            // Non-retryable client error (4xx except 429)
                            if (status >= 400 && status < 500 && status != 429)
                            {
                                return;
                            }

                            // Retryable (429, 503, other 5xx) — wait with exponential backoff
                            if (attempt < _maxRetries)
                            {
                                var delay = BaseRetryDelayMs * (int)Math.Pow(2, attempt);
                                await Task.Delay(delay).ConfigureAwait(false);
                            }
                        }
                    }
                }
                catch
                {
                    // Network error — retry if attempts remain
                    if (attempt < _maxRetries)
                    {
                        var delay = BaseRetryDelayMs * (int)Math.Pow(2, attempt);
                        await Task.Delay(delay).ConfigureAwait(false);
                    }
                }
            }
        }

        /// <summary>Stop the flush timer and flush any remaining events.</summary>
        public async Task CloseAsync()
        {
            _closed = true;
            _timer.Change(Timeout.Infinite, Timeout.Infinite);
            await FlushAsync().ConfigureAwait(false);
        }

        public void Dispose()
        {
            _timer?.Dispose();
            _httpClient?.Dispose();
        }
    }
}
