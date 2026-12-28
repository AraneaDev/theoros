<?php

declare(strict_types=1);

namespace UsageTracker;

/**
 * Global error handler registration for the Usage Tracker SDK.
 *
 * Registers PHP exception, error, and shutdown handlers that automatically
 * capture errors and send them to the Usage Tracker API. Chains with
 * any previously registered handlers to avoid breaking existing error handling.
 *
 * @example
 * ```php
 * UsageTracker::init([...]);
 * ErrorHandler::register(); // registers all three handlers
 * ```
 */
final class ErrorHandler
{
    /** @var callable|null Previous exception handler for chaining */
    private static $previousExceptionHandler = null;

    /** @var callable|null Previous error handler for chaining */
    private static $previousErrorHandler = null;

    /** @var bool Whether the shutdown handler has been registered */
    private static bool $shutdownRegistered = false;

    /**
     * Register all three global handlers at once.
     */
    public static function register(): void
    {
        self::registerExceptionHandler();
        self::registerErrorHandler();
        self::registerShutdownHandler();
    }

    /**
     * Register a global exception handler via set_exception_handler.
     *
     * Chains with any previously registered handler: after capturing
     * the exception, the previous handler is invoked (if it existed).
     */
    public static function registerExceptionHandler(): void
    {
        self::$previousExceptionHandler = set_exception_handler(
            static function (\Throwable $exception): void {
                try {
                    UsageTracker::captureException($exception, [
                        'severity' => 'fatal',
                    ]);
                    UsageTracker::flush();
                } catch (\Throwable) {
                    // Non-blocking
                }

                // Chain to previous handler
                if (self::$previousExceptionHandler !== null) {
                    call_user_func(self::$previousExceptionHandler, $exception);
                }
            }
        );
    }

    /**
     * Register a global error handler via set_error_handler.
     *
     * Converts PHP errors (warnings, notices, etc.) to ErrorException
     * instances and captures them. Chains with any previous error handler.
     *
     * Note: E_ERROR, E_PARSE, E_CORE_*, E_COMPILE_* cannot be caught
     * by set_error_handler. Those are handled by the shutdown handler.
     */
    public static function registerErrorHandler(): void
    {
        self::$previousErrorHandler = set_error_handler(
            static function (
                int $errno,
                string $errstr,
                string $errfile = '',
                int $errline = 0,
            ): bool {
                // Respect error suppression operator (@)
                if (!(error_reporting() & $errno)) {
                    return false;
                }

                $severity = match ($errno) {
                    E_ERROR, E_CORE_ERROR, E_COMPILE_ERROR, E_USER_ERROR => 'fatal',
                    E_WARNING, E_CORE_WARNING, E_COMPILE_WARNING, E_USER_WARNING => 'warning',
                    default => 'error',
                };

                try {
                    $exception = new \ErrorException($errstr, 0, $errno, $errfile, $errline);
                    UsageTracker::captureException($exception, [
                        'severity' => $severity,
                    ]);
                } catch (\Throwable) {
                    // Non-blocking
                }

                // Chain to previous handler
                if (self::$previousErrorHandler !== null) {
                    // Only an explicit false asks PHP to run its own handler. Many
                    // handlers return nothing, which must not break the bool return type.
                    return call_user_func(
                        self::$previousErrorHandler,
                        $errno,
                        $errstr,
                        $errfile,
                        $errline
                    ) !== false;
                }

                // Return false to let PHP's default error handler run as well
                return false;
            }
        );
    }

    /**
     * Register a shutdown handler via register_shutdown_function.
     *
     * Catches fatal errors that set_error_handler cannot intercept
     * (E_ERROR, E_PARSE, E_CORE_ERROR, E_COMPILE_ERROR) and flushes
     * any remaining queued events.
     */
    public static function registerShutdownHandler(): void
    {
        if (self::$shutdownRegistered) {
            return;
        }

        register_shutdown_function(static function (): void {
            // Check for fatal error
            $error = error_get_last();
            if ($error !== null) {
                $fatalTypes = E_ERROR | E_PARSE | E_CORE_ERROR | E_COMPILE_ERROR;
                if ($error['type'] & $fatalTypes) {
                    try {
                        $exception = new \ErrorException(
                            $error['message'],
                            0,
                            $error['type'],
                            $error['file'],
                            $error['line']
                        );
                        UsageTracker::captureException($exception, [
                            'severity' => 'fatal',
                        ]);
                    } catch (\Throwable) {
                        // Non-blocking
                    }
                }
            }

            // Always flush remaining events on shutdown
            try {
                UsageTracker::flush();
            } catch (\Throwable) {
                // Non-blocking
            }
        });

        self::$shutdownRegistered = true;
    }

    /**
     * Get the previous exception handler (for testing).
     *
     * @internal
     * @return callable|null
     */
    public static function getPreviousExceptionHandler(): mixed
    {
        return self::$previousExceptionHandler;
    }

    /**
     * Get the previous error handler (for testing).
     *
     * @internal
     * @return callable|null
     */
    public static function getPreviousErrorHandler(): mixed
    {
        return self::$previousErrorHandler;
    }

    /**
     * Check if the shutdown handler has been registered.
     *
     * @internal
     */
    public static function isShutdownRegistered(): bool
    {
        return self::$shutdownRegistered;
    }

    /**
     * Reset handler state (for testing only).
     *
     * @internal
     */
    public static function resetState(): void
    {
        self::$previousExceptionHandler = null;
        self::$previousErrorHandler = null;
        self::$shutdownRegistered = false;

        // Restore default handlers
        restore_exception_handler();
        restore_error_handler();
    }
}
