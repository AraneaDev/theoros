import importlib
import sys

import pytest

import theoros


def test_old_package_name_still_works():
    for name in [m for m in sys.modules if m.split(".")[0] == "usage_tracker"]:
        del sys.modules[name]
    with pytest.warns(FutureWarning, match="now called theoros"):
        old = importlib.import_module("usage_tracker")
    from usage_tracker.middleware.asgi import UsageTrackerASGIMiddleware
    from usage_tracker.middleware.wsgi import UsageTrackerWSGIMiddleware

    assert old.UsageTracker is theoros.Theoros
    assert UsageTrackerASGIMiddleware.__name__ == "TheorosASGIMiddleware"
    assert UsageTrackerWSGIMiddleware.__name__ == "TheorosWSGIMiddleware"
