<?php

declare(strict_types=1);

namespace Theoros\Tests;

use PHPUnit\Framework\TestCase;

final class LegacyTest extends TestCase
{
    public function testOldNamespaceStillWorks(): void
    {
        $tracker = \UsageTracker\UsageTracker::init([
            'apiKey' => 'ut_test',
            'endpoint' => 'https://example.com/api/v1/events',
        ]);

        $this->assertInstanceOf(\Theoros\Theoros::class, $tracker);
        $this->assertSame($tracker, \Theoros\Theoros::getInstance());
        \Theoros\Theoros::resetInstance();
    }
}
