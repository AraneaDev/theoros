<?php

declare(strict_types=1);

namespace UsageTracker;

/**
 * cURL-based HTTP transport for sending event batches to the Usage Tracker API.
 *
 * Handles batching, queueing, and retry with exponential backoff.
 * All public methods are non-blocking: they catch and suppress exceptions
 * to avoid interfering with the host application.
 */
final class Transport
{
    /** @var array<int, array<string, mixed>> */
    private array $queue = [];

    private string $sessionId;

    private float $lastFlushTime;

    public function __construct(
        private readonly Config $config,
    ) {
        $this->sessionId = $this->generateSessionId();
        $this->lastFlushTime = microtime(true);
    }

    /**
     * Add an event to the queue. Auto-flushes when batchSize is reached.
     *
     * @param array<string, mixed> $event
     */
    public function enqueue(array $event): void
    {
        try {
            $this->queue[] = $event;

            if (count($this->queue) >= $this->config->batchSize) {
                $this->flush();
            }
        } catch (\Throwable) {
            // Non-blocking: never let SDK errors bubble up
        }
    }

    /**
     * Flush all queued events to the API.
     *
     * Called automatically when the batch size is reached, on shutdown,
     * or when the flush interval expires (if the caller polls).
     */
    public function flush(): void
    {
        try {
            if (count($this->queue) === 0) {
                return;
            }

            $events = $this->queue;
            $this->queue = [];
            $this->lastFlushTime = microtime(true);

            $this->sendBatch($events);
        } catch (\Throwable) {
            // Non-blocking: never let SDK errors bubble up
        }
    }

    /**
     * Send a batch of events via cURL POST with retry logic.
     *
     * Retries with exponential backoff (1s, 2s, 4s) on 429/503 only.
     * No retry on other 4xx status codes.
     *
     * @param array<int, array<string, mixed>> $events
     */
    public function sendBatch(array $events): void
    {
        if (count($events) === 0) {
            return;
        }

        $url = $this->config->endpoint . '/api/v1/events';

        $body = json_encode([
            'events' => array_map(
                fn(array $event): array => [
                    'type' => 'error',
                    'payload' => $event,
                ],
                $events
            ),
            'sessionId' => $this->sessionId,
            'visitorId' => null,
        ], JSON_THROW_ON_ERROR);

        $attempt = 0;

        while ($attempt <= $this->config->maxRetries) {
            $ch = curl_init($url);

            if ($ch === false) {
                return;
            }

            try {
                curl_setopt_array($ch, [
                    CURLOPT_POST => true,
                    CURLOPT_POSTFIELDS => $body,
                    CURLOPT_HTTPHEADER => [
                        'Content-Type: application/json',
                        'X-API-Key: ' . $this->config->apiKey,
                    ],
                    CURLOPT_RETURNTRANSFER => true,
                    CURLOPT_TIMEOUT => 5,
                    CURLOPT_CONNECTTIMEOUT => 3,
                ]);

                curl_exec($ch);
                $httpCode = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
                $curlError = curl_errno($ch);


                // Success
                if ($httpCode >= 200 && $httpCode < 300) {
                    return;
                }

                // 4xx (except 429): client error, don't retry
                if ($httpCode >= 400 && $httpCode < 500 && $httpCode !== 429) {
                    return;
                }

                // 429 or 503: retryable
                if ($httpCode === 429 || $httpCode === 503) {
                    $attempt++;
                    if ($attempt > $this->config->maxRetries) {
                        return;
                    }
                    $backoffSeconds = (int) pow(2, $attempt - 1); // 1s, 2s, 4s
                    sleep($backoffSeconds);
                    continue;
                }

                // Network error (httpCode 0) — retry
                if ($curlError !== 0 || $httpCode === 0) {
                    $attempt++;
                    if ($attempt > $this->config->maxRetries) {
                        return;
                    }
                    $backoffSeconds = (int) pow(2, $attempt - 1);
                    sleep($backoffSeconds);
                    continue;
                }

                // Other 5xx: retry
                if ($httpCode >= 500) {
                    $attempt++;
                    if ($attempt > $this->config->maxRetries) {
                        return;
                    }
                    $backoffSeconds = (int) pow(2, $attempt - 1);
                    sleep($backoffSeconds);
                    continue;
                }

                // Unexpected status — don't retry
                return;
            } catch (\Throwable) {
                // @phpstan-ignore-next-line
                if (is_resource($ch) || $ch instanceof \CurlHandle) {
                }
                $attempt++;
                if ($attempt > $this->config->maxRetries) {
                    return;
                }
                $backoffSeconds = (int) pow(2, $attempt - 1);
                sleep($backoffSeconds);
            }
        }
    }

    /**
     * Get the number of events currently in the queue.
     */
    public function getQueueSize(): int
    {
        return count($this->queue);
    }

    /**
     * Get the current queue contents (for testing).
     *
     * @return array<int, array<string, mixed>>
     */
    public function getQueue(): array
    {
        return $this->queue;
    }

    /**
     * Get the session ID for this transport instance.
     */
    public function getSessionId(): string
    {
        return $this->sessionId;
    }

    /**
     * Get seconds since last flush.
     */
    public function getSecondsSinceLastFlush(): float
    {
        return microtime(true) - $this->lastFlushTime;
    }

    /**
     * Generate a unique session ID for this server process.
     */
    private function generateSessionId(): string
    {
        try {
            return 'srv_' . bin2hex(random_bytes(16));
        } catch (\Throwable) {
            // Fallback if random_bytes is unavailable
            return 'srv_' . uniqid('', true);
        }
    }
}
