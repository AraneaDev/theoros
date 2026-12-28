<?php

declare(strict_types=1);

namespace Theoros\Tests;

use PHPUnit\Framework\TestCase;
use Theoros\Config;

final class ConfigTest extends TestCase
{
    public function testTheAddressOfTheServerIsEnough(): void
    {
        $urls = [
            'https://stats.example.com' => 'https://stats.example.com/api/v1/events',
            'http://localhost:9000/' => 'http://localhost:9000/api/v1/events',
            'https://stats.example.com/api/v1/events' => 'https://stats.example.com/api/v1/events',
            'https://example.com/collect' => 'https://example.com/collect',
        ];
        foreach ($urls as $given => $used) {
            $this->assertSame($used, (new Config(['apiKey' => 'key', 'endpoint' => $given]))->endpoint);
        }
    }
}
