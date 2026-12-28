"""WSGI middleware for automatic error tracking.

Wrap any WSGI application to capture unhandled exceptions and send them
to the Theoros API.  The original exception is always re-raised so
downstream error handling (e.g. a framework's 500 page) works normally.

Example::

    from theoros import Theoros
    from theoros.middleware.wsgi import TheorosWSGIMiddleware

    tracker = Theoros.init(api_key="...", endpoint="...")
    app = TheorosWSGIMiddleware(app, tracker)
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Any, Callable, Iterable, Optional

if TYPE_CHECKING:
    from .. import Theoros


class TheorosWSGIMiddleware:
    """WSGI middleware that captures unhandled exceptions.

    Parameters:
        app: The WSGI application to wrap.
        tracker: A :class:`Theoros` instance.
    """

    def __init__(self, app: Callable[..., Any], tracker: "Theoros") -> None:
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
