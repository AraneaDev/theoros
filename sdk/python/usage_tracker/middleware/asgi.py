"""ASGI middleware for automatic error tracking.

Wrap any ASGI application to capture unhandled exceptions during the
``http`` or ``websocket`` scope.  The original exception is always
re-raised so framework error handlers still run.

Example::

    from usage_tracker import UsageTracker
    from usage_tracker.middleware.asgi import UsageTrackerASGIMiddleware

    tracker = UsageTracker.init(api_key="...", endpoint="...")
    app = UsageTrackerASGIMiddleware(app, tracker)
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Any, Callable

if TYPE_CHECKING:
    from .. import UsageTracker


class UsageTrackerASGIMiddleware:
    """ASGI middleware that captures unhandled exceptions.

    Parameters:
        app: The ASGI application to wrap.
        tracker: A :class:`UsageTracker` instance.
    """

    def __init__(self, app: Callable[..., Any], tracker: "UsageTracker") -> None:
        self.app = app
        self.tracker = tracker

    async def __call__(
        self,
        scope: dict,
        receive: Callable[..., Any],
        send: Callable[..., Any],
    ) -> None:
        if scope["type"] not in ("http", "websocket"):
            await self.app(scope, receive, send)
            return

        endpoint = self._extract_endpoint(scope)
        try:
            await self.app(scope, receive, send)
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
    def _extract_endpoint(scope: dict) -> str:
        """Build ``METHOD /path`` from the ASGI scope."""
        method = scope.get("method", "GET")
        path = scope.get("path", "/")
        return f"{method} {path}"
