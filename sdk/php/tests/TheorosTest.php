<?php

declare(strict_types=1);

namespace Theoros\Tests;

use PHPUnit\Framework\TestCase;
use Theoros\Config;
use Theoros\Theoros;

/**
 * @covers \Theoros\Theoros
 * @covers \Theoros\Config
 * @covers \Theoros\Transport
 */
final class TheorosTest extends TestCase
{
    protected function setUp(): void
    {
        Theoros::resetInstance();
    }

    protected function tearDown(): void
    {
        Theoros::resetInstance();
    }

    public function testInitCreatesInstance(): void
    {
        $tracker = Theoros::init([
            'apiKey' => 'test-key-123',
            'endpoint' => 'https://analytics.example.com',
        ]);

        $this->assertInstanceOf(Theoros::class, $tracker);
        $this->assertSame($tracker, Theoros::getInstance());
    }

    public function testGetInstanceThrowsBeforeInit(): void
    {
        $this->expectException(\RuntimeException::class);
        $this->expectExceptionMessage('Theoros has not been initialized');
        Theoros::getInstance();
    }

    public function testRuntimeDetection(): void
    {
        $tracker = Theoros::init([
            'apiKey' => 'test-key',
            'endpoint' => 'https://example.com',
        ]);

        $expected = 'php-' . PHP_MAJOR_VERSION . '.' . PHP_MINOR_VERSION;
        $this->assertSame($expected, $tracker->getRuntime());
    }

    public function testCaptureExceptionBuildsCorrectPayload(): void
    {
        $tracker = Theoros::init([
            'apiKey' => 'test-key',
            'endpoint' => 'https://example.com',
        ]);

        $exception = new \RuntimeException('Test error message');

        Theoros::captureException($exception, [
            'severity' => 'error',
            'http_status' => 500,
            'request_id' => 'req-abc-123',
            'endpoint' => 'POST /api/users',
        ]);

        $queue = $tracker->getTransport()->getQueue();
        $this->assertCount(1, $queue);

        $payload = $queue[0];
        $this->assertSame('server', $payload['source']);
        $this->assertSame('Test error message', $payload['message']);
        $this->assertSame('RuntimeException', $payload['error_class']);
        $this->assertSame('POST /api/users', $payload['endpoint']);
        $this->assertSame('POST /api/users', $payload['url']);
        $this->assertSame(500, $payload['http_status']);
        $this->assertSame('error', $payload['severity']);
        $this->assertSame('req-abc-123', $payload['request_id']);
        $this->assertStringContainsString('php-', $payload['runtime']);
        $this->assertNotNull($payload['stack']);
        $this->assertIsString($payload['filename']);
        $this->assertIsInt($payload['lineno']);
    }

    public function testCaptureExceptionUsesShortClassName(): void
    {
        Theoros::init([
            'apiKey' => 'test-key',
            'endpoint' => 'https://example.com',
        ]);

        $exception = new \InvalidArgumentException('bad argument');
        Theoros::captureException($exception);

        $queue = Theoros::getInstance()->getTransport()->getQueue();
        $this->assertSame('InvalidArgumentException', $queue[0]['error_class']);
    }

    public function testCaptureExceptionExtractsFileAndLine(): void
    {
        Theoros::init([
            'apiKey' => 'test-key',
            'endpoint' => 'https://example.com',
        ]);

        $exception = new \LogicException('logic error');
        $expectedFile = $exception->getFile();
        $expectedLine = $exception->getLine();

        Theoros::captureException($exception);

        $queue = Theoros::getInstance()->getTransport()->getQueue();
        $this->assertSame($expectedFile, $queue[0]['filename']);
        $this->assertSame($expectedLine, $queue[0]['lineno']);
    }

    public function testCaptureMessageBuildsCorrectPayload(): void
    {
        $tracker = Theoros::init([
            'apiKey' => 'test-key',
            'endpoint' => 'https://example.com',
        ]);

        Theoros::captureMessage('Something went wrong', 'warning', [
            'endpoint' => 'GET /api/health',
            'http_status' => 503,
            'request_id' => 'req-xyz',
        ]);

        $queue = $tracker->getTransport()->getQueue();
        $this->assertCount(1, $queue);

        $payload = $queue[0];
        $this->assertSame('server', $payload['source']);
        $this->assertSame('Something went wrong', $payload['message']);
        $this->assertSame('ManualCapture', $payload['error_class']);
        $this->assertSame('warning', $payload['severity']);
        $this->assertSame('GET /api/health', $payload['endpoint']);
        $this->assertSame('GET /api/health', $payload['url']);
        $this->assertSame(503, $payload['http_status']);
        $this->assertSame('req-xyz', $payload['request_id']);
    }

    public function testCaptureMessageWithCustomErrorClass(): void
    {
        Theoros::init([
            'apiKey' => 'test-key',
            'endpoint' => 'https://example.com',
        ]);

        Theoros::captureMessage('DB timeout', 'error', [
            'error_class' => 'DatabaseTimeout',
        ]);

        $queue = Theoros::getInstance()->getTransport()->getQueue();
        $this->assertSame('DatabaseTimeout', $queue[0]['error_class']);
    }

    public function testMessageTruncation(): void
    {
        Theoros::init([
            'apiKey' => 'test-key',
            'endpoint' => 'https://example.com',
        ]);

        $longMessage = str_repeat('A', 1000);
        Theoros::captureMessage($longMessage);

        $queue = Theoros::getInstance()->getTransport()->getQueue();
        $this->assertSame(500, mb_strlen($queue[0]['message']));
    }

    public function testStackTruncation(): void
    {
        Theoros::init([
            'apiKey' => 'test-key',
            'endpoint' => 'https://example.com',
        ]);

        // Create an exception with a very long stack trace
        $exception = new \RuntimeException('test');
        Theoros::captureException($exception);

        $queue = Theoros::getInstance()->getTransport()->getQueue();
        $stack = $queue[0]['stack'];
        if ($stack !== null) {
            $this->assertLessThanOrEqual(2048, mb_strlen($stack));
        }
    }

    public function testSeverityNormalization(): void
    {
        Theoros::init([
            'apiKey' => 'test-key',
            'endpoint' => 'https://example.com',
        ]);

        // Valid severities
        Theoros::captureMessage('fatal', 'fatal');
        Theoros::captureMessage('error', 'error');
        Theoros::captureMessage('warning', 'warning');

        // Invalid severity defaults to 'error'
        Theoros::captureMessage('invalid severity', 'critical');

        $queue = Theoros::getInstance()->getTransport()->getQueue();
        $this->assertSame('fatal', $queue[0]['severity']);
        $this->assertSame('error', $queue[1]['severity']);
        $this->assertSame('warning', $queue[2]['severity']);
        $this->assertSame('error', $queue[3]['severity']);
    }

    public function testEnvironmentAndReleaseInPayload(): void
    {
        Theoros::init([
            'apiKey' => 'test-key',
            'endpoint' => 'https://example.com',
            'environment' => 'production',
            'release' => 'v1.2.3',
        ]);

        Theoros::captureMessage('test');

        $queue = Theoros::getInstance()->getTransport()->getQueue();
        $this->assertSame('production', $queue[0]['environment']);
        $this->assertSame('v1.2.3', $queue[0]['release']);
    }

    public function testEnvironmentAndReleaseAbsentWhenNull(): void
    {
        Theoros::init([
            'apiKey' => 'test-key',
            'endpoint' => 'https://example.com',
        ]);

        Theoros::captureMessage('test');

        $queue = Theoros::getInstance()->getTransport()->getQueue();
        $this->assertArrayNotHasKey('environment', $queue[0]);
        $this->assertArrayNotHasKey('release', $queue[0]);
    }

    public function testFlushDoesNotThrow(): void
    {
        Theoros::init([
            'apiKey' => 'test-key',
            'endpoint' => 'https://example.com',
        ]);

        // Flush with empty queue - should not throw
        Theoros::flush();
        $this->assertTrue(true); // If we get here, no exception was thrown
    }

    public function testFlushBeforeInitDoesNotThrow(): void
    {
        // flush() before init() should silently do nothing
        Theoros::flush();
        $this->assertTrue(true);
    }

    public function testCaptureExceptionBeforeInitDoesNotThrow(): void
    {
        // captureException() before init() should silently do nothing
        Theoros::captureException(new \RuntimeException('test'));
        $this->assertTrue(true);
    }

    public function testCaptureMessageBeforeInitDoesNotThrow(): void
    {
        // captureMessage() before init() should silently do nothing
        Theoros::captureMessage('test');
        $this->assertTrue(true);
    }

    public function testConfigValidation(): void
    {
        $this->expectException(\InvalidArgumentException::class);
        new Config([]);
    }

    public function testConfigRequiresEndpoint(): void
    {
        $this->expectException(\InvalidArgumentException::class);
        $this->expectExceptionMessage('endpoint is required');
        new Config(['apiKey' => 'test']);
    }

    public function testConfigDefaults(): void
    {
        $config = new Config([
            'apiKey' => 'test-key',
            'endpoint' => 'https://example.com/',
        ]);

        $this->assertSame('test-key', $config->apiKey);
        $this->assertSame('https://example.com', $config->endpoint); // trailing slash stripped
        $this->assertSame(50, $config->batchSize);
        $this->assertSame(30, $config->flushInterval);
        $this->assertSame(3, $config->maxRetries);
        $this->assertNull($config->environment);
        $this->assertNull($config->release);
    }

    public function testConfigCustomValues(): void
    {
        $config = new Config([
            'apiKey' => 'my-key',
            'endpoint' => 'https://analytics.test.com',
            'batchSize' => 100,
            'flushInterval' => 60,
            'maxRetries' => 5,
            'environment' => 'staging',
            'release' => 'v2.0.0',
        ]);

        $this->assertSame(100, $config->batchSize);
        $this->assertSame(60, $config->flushInterval);
        $this->assertSame(5, $config->maxRetries);
        $this->assertSame('staging', $config->environment);
        $this->assertSame('v2.0.0', $config->release);
    }

    public function testPayloadHasAllRequiredFields(): void
    {
        Theoros::init([
            'apiKey' => 'test-key',
            'endpoint' => 'https://example.com',
        ]);

        $exception = new \DomainException('domain error');
        Theoros::captureException($exception, [
            'endpoint' => 'DELETE /api/resource/42',
            'http_status' => 404,
        ]);

        $queue = Theoros::getInstance()->getTransport()->getQueue();
        $payload = $queue[0];

        // Verify all required payload fields exist
        $requiredFields = [
            'source', 'message', 'stack', 'filename', 'lineno',
            'error_class', 'runtime', 'endpoint', 'http_status',
            'severity', 'request_id', 'url',
        ];

        foreach ($requiredFields as $field) {
            $this->assertArrayHasKey($field, $payload, "Missing required field: {$field}");
        }
    }

    public function testUrlMatchesEndpoint(): void
    {
        Theoros::init([
            'apiKey' => 'test-key',
            'endpoint' => 'https://example.com',
        ]);

        Theoros::captureMessage('test', 'error', [
            'endpoint' => 'PUT /api/items/5',
        ]);

        $queue = Theoros::getInstance()->getTransport()->getQueue();
        $this->assertSame($queue[0]['endpoint'], $queue[0]['url']);
    }
}
