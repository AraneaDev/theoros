<?php

declare(strict_types=1);

namespace UsageTracker\Tests;

use PHPUnit\Framework\TestCase;
use UsageTracker\Config;
use UsageTracker\Transport;

/**
 * @covers \UsageTracker\Transport
 * @covers \UsageTracker\Config
 */
final class TransportTest extends TestCase
{
    private function createConfig(array $overrides = []): Config
    {
        return new Config(array_merge([
            'apiKey' => 'test-key-123',
            'endpoint' => 'https://analytics.example.com',
        ], $overrides));
    }

    public function testEnqueueAddsToQueue(): void
    {
        $transport = new Transport($this->createConfig(['batchSize' => 100]));

        $event = ['message' => 'Test error', 'source' => 'server'];
        $transport->enqueue($event);

        $this->assertSame(1, $transport->getQueueSize());
        $this->assertSame([$event], $transport->getQueue());
    }

    public function testEnqueueMultipleEvents(): void
    {
        $transport = new Transport($this->createConfig(['batchSize' => 100]));

        $transport->enqueue(['message' => 'Error 1']);
        $transport->enqueue(['message' => 'Error 2']);
        $transport->enqueue(['message' => 'Error 3']);

        $this->assertSame(3, $transport->getQueueSize());
    }

    public function testFlushClearsQueue(): void
    {
        // Use a non-routable endpoint so cURL times out quickly
        // but the queue still gets cleared
        $transport = new Transport($this->createConfig([
            'endpoint' => 'https://192.0.2.1', // RFC 5737 TEST-NET, guaranteed non-routable
            'batchSize' => 100,
            'maxRetries' => 0, // Don't retry
        ]));

        $transport->enqueue(['message' => 'Error 1']);
        $transport->enqueue(['message' => 'Error 2']);

        $this->assertSame(2, $transport->getQueueSize());

        $transport->flush();

        $this->assertSame(0, $transport->getQueueSize());
    }

    public function testFlushOnEmptyQueueIsNoop(): void
    {
        $transport = new Transport($this->createConfig());

        // Should not throw
        $transport->flush();
        $this->assertSame(0, $transport->getQueueSize());
    }

    public function testBatchSizeTriggersAutoFlush(): void
    {
        $transport = new Transport($this->createConfig([
            'batchSize' => 3,
            'endpoint' => 'https://192.0.2.1',
            'maxRetries' => 0,
        ]));

        $transport->enqueue(['message' => 'Error 1']);
        $this->assertSame(1, $transport->getQueueSize());

        $transport->enqueue(['message' => 'Error 2']);
        $this->assertSame(2, $transport->getQueueSize());

        // Third event should trigger auto-flush (batch size = 3)
        $transport->enqueue(['message' => 'Error 3']);

        // Queue should be empty after auto-flush
        $this->assertSame(0, $transport->getQueueSize());
    }

    public function testSessionIdGenerated(): void
    {
        $transport = new Transport($this->createConfig());

        $sessionId = $transport->getSessionId();
        $this->assertNotEmpty($sessionId);
        $this->assertStringStartsWith('srv_', $sessionId);
    }

    public function testSessionIdConsistentPerInstance(): void
    {
        $transport = new Transport($this->createConfig());

        $sessionId1 = $transport->getSessionId();
        $sessionId2 = $transport->getSessionId();

        $this->assertSame($sessionId1, $sessionId2);
    }

    public function testSessionIdDiffersBetweenInstances(): void
    {
        $transport1 = new Transport($this->createConfig());
        $transport2 = new Transport($this->createConfig());

        $this->assertNotSame(
            $transport1->getSessionId(),
            $transport2->getSessionId()
        );
    }

    public function testGetSecondsSinceLastFlush(): void
    {
        $transport = new Transport($this->createConfig());

        $seconds = $transport->getSecondsSinceLastFlush();
        $this->assertGreaterThanOrEqual(0.0, $seconds);
        $this->assertLessThan(1.0, $seconds); // Should be nearly zero right after creation
    }

    public function testSendBatchWithEmptyArray(): void
    {
        $transport = new Transport($this->createConfig());

        // Should not throw
        $transport->sendBatch([]);
        $this->assertTrue(true);
    }

    public function testEnqueueNeverThrows(): void
    {
        $transport = new Transport($this->createConfig(['batchSize' => 100]));

        // Even with unusual data, enqueue should not throw
        $transport->enqueue([]);
        $transport->enqueue(['key' => null]);
        $transport->enqueue(['nested' => ['deep' => ['value' => true]]]);

        $this->assertSame(3, $transport->getQueueSize());
    }
}
