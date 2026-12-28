"""WSGI middleware for automatic error tracking.

Wrap any WSGI application to capture unhandled exceptions and send them
to the Usage Tracker API.  The original exception is always re-raised so
downstream error handling (e.g. a framework's 500 page) works normally.

Example::

    from usage_tracker import UsageTracker
    from usage_tracker.middleware.wsgi import UsageTrackerWSGIMiddleware

    tracker = UsageTracker.init(api_key="...", endpoint="...")
    app = UsageTrackerWSGIMiddleware(app, tracker)
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Any, Callable, Iterable, Optional

if TYPE_CHECKING:
    from .. import UsageTracker


class UsageTrackerWSGIMiddleware:
    """WSGI middleware that captures unhandled exceptions.

    Parameters:
        app: The WSGI application to wrap.
        tracker: A :class:`UsageTracker` instance.
    """

    def __init__(self, app: Callable[..., Any], tracker: "UsageTracker") -> None:
        self.app = app
        self.tracker = tracker

    def __call__(
        self,
        environ: dict,
        start_response: Callable[..., Any],
    ) -> Iterable[bytes]:
        endpoint = self._extract_endpoint(environ)
        try:
            return self.app(environ, start_response)
        except Exception as exc:
            self.tracker.capture_exception(
                exc,
                context={
                    "endpoint": endpoint,
                    "http_status": 500,
                },
            )
            raise

    @staticmethod
    def _extract_endpoint(environ: dict) -> str:
        """Build ``METHOD /path`` from the WSGI environ."""
        method = environ.get("REQUEST_METHOD", "GET")
        path = environ.get("PATH_INFO", "/")
        return f"{method} {path}"
