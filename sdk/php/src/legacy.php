<?php

declare(strict_types=1);

/*
 * Theoros was called Usage Tracker before 1.1. Classes asked for under the old
 * UsageTracker\ namespace resolve to the new ones until 2.0.
 */
spl_autoload_register(static function (string $class): void {
    if (!str_starts_with($class, 'UsageTracker\\')) {
        return;
    }
    $name = substr($class, strlen('UsageTracker\\'));
    $new = 'Theoros\\' . ($name === 'UsageTracker' ? 'Theoros' : $name);
    if (class_exists($new)) {
        @trigger_error("$class is now called $new. The old name stops working in 2.0.", E_USER_DEPRECATED);
        class_alias($new, $class);
    }
});
