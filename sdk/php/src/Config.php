<?php

declare(strict_types=1);

namespace Theoros;

/**
 * Configuration value object for the Theoros SDK.
 *
 * Immutable after construction. All fields are validated in the constructor.
 */
final class Config
{
    public readonly string $apiKey;
    public readonly string $endpoint;
    public readonly int $batchSize;
    public readonly int $flushInterval;
    public readonly int $maxRetries;
    public readonly ?string $environment;
    public readonly ?string $release;

    /**
     * @param array{
     *     apiKey: string,
     *     endpoint: string,
     *     batchSize?: int,
     *     flushInterval?: int,
     *     maxRetries?: int,
     *     environment?: string|null,
     *     release?: string|null,
     * } $options
     */
    public function __construct(array $options)
    {
        if (empty($options['apiKey']) || !is_string($options['apiKey'])) {
            throw new \InvalidArgumentException('apiKey is required and must be a non-empty string');
        }

        if (empty($options['endpoint']) || !is_string($options['endpoint'])) {
            throw new \InvalidArgumentException('endpoint is required and must be a non-empty string');
        }

        $this->apiKey = $options['apiKey'];
        $this->endpoint = self::eventsUrl($options['endpoint']);
        $this->batchSize = max(1, (int) ($options['batchSize'] ?? 50));
        $this->flushInterval = max(1, (int) ($options['flushInterval'] ?? 30));
        $this->maxRetries = max(0, (int) ($options['maxRetries'] ?? 3));
        $this->environment = isset($options['environment']) && is_string($options['environment'])
            ? $options['environment']
            : null;
        $this->release = isset($options['release']) && is_string($options['release'])
            ? $options['release']
            : null;
    }

    /** The address of the server is enough; a URL with a path is used as it is. */
    private static function eventsUrl(string $endpoint): string
    {
        $url = rtrim($endpoint, '/');

        return preg_match('#^https?://[^/]+$#i', $url) === 1 ? $url . '/api/v1/events' : $url;
    }
}
