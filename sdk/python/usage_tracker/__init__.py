"""Old name of the ``theoros`` package. It stops working in 2.0."""

import sys
import warnings

import theoros
from theoros import *  # noqa: F401,F403
from theoros import Config, Theoros, Transport, config, handlers, middleware, transport
from theoros.middleware import asgi, wsgi

warnings.warn(
    "usage_tracker is now called theoros. The old name stops working in 2.0.",
    FutureWarning,
    stacklevel=2,
)

UsageTracker = Theoros
asgi.UsageTrackerASGIMiddleware = asgi.TheorosASGIMiddleware
wsgi.UsageTrackerWSGIMiddleware = wsgi.TheorosWSGIMiddleware

for _name, _module in {
    "config": config,
    "handlers": handlers,
    "transport": transport,
    "middleware": middleware,
    "middleware.asgi": asgi,
    "middleware.wsgi": wsgi,
}.items():
    sys.modules[f"{__name__}.{_name}"] = _module
