<?php

declare(strict_types=1);

namespace UsageTracker;

/**
 * Main entry point for the Usage Tracker PHP SDK.
 *
 * Provides a singleton facade for capturing errors and exceptions
 * from PHP server-side applications. Events are batched and sent
 * asynchronously to the Usage Tracker API.
 *
 * @example
 * ```php
 * UsageTracker::init([
 *     'apiKey' => 'your-api-key',
 *     'endpoint' => 'https://analytics.example.com',
 * ]);
 *
 * try {
 *     // application code
 * } catch (\Throwable $e) {
 *     UsageTracker::captureException($e);
 *     throw $e; // re-throw if needed
 * }
 * ```
 */
final class UsageTracker
{
    private static ?self $instance = null;

    private const DEDUP_WINDOW_SECONDS = 5;

    private Config $config;
    private Transport $transport;
    private string $runtime;

    /** @var string|null Last error message for deduplication */
    private ?string $lastErrorMessage = null;
    /** @var float Last error timestamp for deduplication */
    private float $lastErrorTime = 0.0;

    private function __construct(Config $config)
    {
        $this->config = $config;
        $this->transport = new Transport($config);
        $this->runtime = 'php-' . PHP_MAJOR_VERSION . '.' . PHP_MINOR_VERSION;
    }

    /**
     * Initialize the SDK. Must be called once before any capture methods.
     *
     * @param array{
     *     apiKey: string,
     *     endpoint: string,
     *     batchSize?: int,
     *     flushInterval?: int,
     *     maxRetries?: int,
     *     environment?: string|null,
     *     release?: string|null,
     * } $config
     */
    public static function init(array $config): self
    {
        self::$instance = new self(new Config($config));
        return self::$instance;
    }

    /**
     * Get the current SDK instance.
     *
     * @throws \RuntimeException if init() has not been called
     */
    public static function getInstance(): self
    {
        if (self::$instance === null) {
            throw new \RuntimeException(
                'UsageTracker has not been initialized. Call UsageTracker::init() first.'
            );
        }

        return self::$instance;
    }

    /**
     * Capture a Throwable (exception or error) and queue it for sending.
     *
     * @param \Throwable $exception The exception to capture
     * @param array{
     *     endpoint?: string,
     *     http_status?: int|null,
     *     severity?: 'fatal'|'error'|'warning',
     *     request_id?: string|null,
     * } $context Additional context for the error event
     */
    public static function captureException(\Throwable $exception, array $context = []): void
    {
        try {
            $instance = self::getInstance();
            $instance->doCapture(
                message: $exception->getMessage(),
                errorClass: self::getClassName($exception),
                filename: $exception->getFile(),
                lineno: $exception->getLine(),
                stack: $exception->getTraceAsString(),
                severity: $context['severity'] ?? 'error',
                context: $context,
            );
        } catch (\Throwable) {
            // Non-blocking: never let SDK errors interfere with the application
        }
    }

    /**
     * Capture a manual error message and queue it for sending.
     *
     * @param string $message The error message
     * @param string $severity One of 'fatal', 'error', 'warning'
     * @param array{
     *     endpoint?: string,
     *     http_status?: int|null,
     *     request_id?: string|null,
     *     error_class?: string,
     *     filename?: string,
     *     lineno?: int,
     *     stack?: string|null,
     * } $context Additional context for the error event
     */
    public static function captureMessage(
        string $message,
        string $severity = 'error',
        array $context = [],
    ): void {
        try {
            $instance = self::getInstance();

            // Derive file/line from backtrace if not provided
            $filename = $context['filename'] ?? 'unknown';
            $lineno = $context['lineno'] ?? 0;

            if ($filename === 'unknown' || $lineno === 0) {
                $trace = debug_backtrace(DEBUG_BACKTRACE_IGNORE_ARGS, 2);
                $caller = $trace[1] ?? $trace[0] ?? null;
                if ($caller !== null) {
                    $filename = $filename === 'unknown' ? ($caller['file'] ?? 'unknown') : $filename;
                    $lineno = $lineno === 0 ? ($caller['line'] ?? 0) : $lineno;
                }
            }

            $instance->doCapture(
                message: $message,
                errorClass: $context['error_class'] ?? 'ManualCapture',
                filename: $filename,
                lineno: (int) $lineno,
                stack: $context['stack'] ?? null,
                severity: $severity,
                context: $context,
            );
        } catch (\Throwable) {
            // Non-blocking: never let SDK errors interfere with the application
        }
    }

    /**
     * Flush all queued events immediately.
     */
    public static function flush(): void
    {
        try {
            self::getInstance()->transport->flush();
        } catch (\Throwable) {
            // Non-blocking
        }
    }

    /**
     * Get the underlying Transport instance (for testing).
     */
    public function getTransport(): Transport
    {
        return $this->transport;
    }

    /**
     * Get the detected runtime string.
     */
    public function getRuntime(): string
    {
        return $this->runtime;
    }

    /**
     * Get the Config instance.
     */
    public function getConfig(): Config
    {
        return $this->config;
    }

    /**
     * Reset the singleton instance (for testing only).
     *
     * @internal
     */
    public static function resetInstance(): void
    {
        self::$instance = null;
    }

    /**
     * Build the error payload and enqueue it.
     */
    private function doCapture(
        string $message,
        string $errorClass,
        string $filename,
        int $lineno,
        ?string $stack,
        string $severity,
        array $context,
    ): void {
        if ($this->isDuplicateError($message)) {
            return;
        }

        $endpoint = $context['endpoint'] ?? $this->detectEndpoint();

        $payload = [
            'source' => 'server',
            'message' => mb_substr($message, 0, 500),
            'stack' => $stack !== null ? mb_substr($stack, 0, 2048) : null,
            'filename' => $filename,
            'lineno' => $lineno,
            'error_class' => $errorClass,
            'runtime' => $this->runtime,
            'endpoint' => $endpoint,
            'http_status' => $context['http_status'] ?? null,
            'severity' => self::normalizeSeverity($severity),
            'request_id' => $context['request_id'] ?? null,
            'url' => $endpoint,
        ];

        // Add optional environment and release if configured
        if ($this->config->environment !== null) {
            $payload['environment'] = $this->config->environment;
        }
        if ($this->config->release !== null) {
            $payload['release'] = $this->config->release;
        }

        $this->transport->enqueue($payload);
    }

    /**
     * Return true if the same error message was seen within the dedup window.
     */
    private function isDuplicateError(string $message): bool
    {
        $now = microtime(true);
        if ($message === $this->lastErrorMessage
            && ($now - $this->lastErrorTime) < self::DEDUP_WINDOW_SECONDS
        ) {
            return true;
        }
        $this->lastErrorMessage = $message;
        $this->lastErrorTime = $now;
        return false;
    }

    /**
     * Auto-detect the HTTP endpoint from $_SERVER superglobal.
     */
    private function detectEndpoint(): string
    {
        $method = $_SERVER['REQUEST_METHOD'] ?? 'CLI';
        $uri = $_SERVER['REQUEST_URI'] ?? '/';

        if ($method === 'CLI') {
            // Running from CLI (artisan, cron, worker, etc.)
            $script = $_SERVER['SCRIPT_FILENAME'] ?? $_SERVER['argv'][0] ?? 'unknown';
            return 'CLI ' . basename($script);
        }

        // Strip query string from URI
        $path = strtok($uri, '?');
        if ($path === false) {
            $path = $uri;
        }

        return strtoupper($method) . ' ' . $path;
    }

    /**
     * Normalize severity to one of the allowed values.
     */
    private static function normalizeSeverity(string $severity): string
    {
        return match ($severity) {
            'fatal', 'error', 'warning' => $severity,
            default => 'error',
        };
    }

    /**
     * Get the short class name from a Throwable (without namespace).
     */
    private static function getClassName(\Throwable $throwable): string
    {
        $fqcn = get_class($throwable);
        $parts = explode('\\', $fqcn);
        return end($parts);
    }
}
