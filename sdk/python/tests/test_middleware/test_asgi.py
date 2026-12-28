"""Tests for the ASGI middleware."""

from __future__ import annotations

import asyncio
from unittest.mock import MagicMock

import pytest

from usage_tracker.middleware.asgi import UsageTrackerASGIMiddleware


# ---------------------------------------------------------------------------
# Fixtures
# ---------------------------------------------------------------------------

@pytest.fixture()
def mock_tracker() -> MagicMock:
    return MagicMock()


def _make_scope(
    scope_type: str = "http",
    method: str = "GET",
    path: str = "/",
) -> dict:
    return {
        "type": scope_type,
        "method": method,
        "path": path,
    }


def _run(coro):
    """Run a coroutine synchronously, creating a new event loop if needed."""
    loop = asyncio.new_event_loop()
    try:
        return loop.run_until_complete(coro)
    finally:
        loop.close()


# ---------------------------------------------------------------------------
# Tests
# ---------------------------------------------------------------------------

class TestASGIMiddleware:
    def test_passes_through_on_success(self, mock_tracker: MagicMock):
        """Normal requests should pass through without capture."""
        async def inner_app(scope, receive, send):
            pass

        middleware = UsageTrackerASGIMiddleware(inner_app, mock_tracker)
        _run(middleware(_make_scope(), MagicMock(), MagicMock()))
        mock_tracker.capture_exception.assert_not_called()

    def test_captures_error_and_reraises(self, mock_tracker: MagicMock):
        """Exceptions during request handling should be captured and re-raised."""
        error = RuntimeError("asgi boom")

        async def failing_app(scope, receive, send):
            raise error

        middleware = UsageTrackerASGIMiddleware(failing_app, mock_tracker)

        with pytest.raises(RuntimeError, match="asgi boom"):
            _run(
                middleware(
                    _make_scope("http", "POST", "/api/users"),
                    MagicMock(),
                    MagicMock(),
                )
            )

        mock_tracker.capture_exception.assert_called_once()
        captured_exc = mock_tracker.capture_exception.call_args[0][0]
        assert captured_exc is error

        # Context is passed as a keyword argument
        ctx = mock_tracker.capture_exception.call_args[1]["context"]
        assert ctx["endpoint"] == "POST /api/users"
        assert ctx["http_status"] == 500

    def test_non_http_scope_passes_through(self, mock_tracker: MagicMock):
        """Non-http/websocket scopes (like lifespan) should pass through."""
        called = False

        async def inner_app(scope, receive, send):
            nonlocal called
            called = True

        middleware = UsageTrackerASGIMiddleware(inner_app, mock_tracker)
        _run(middleware(_make_scope("lifespan"), MagicMock(), MagicMock()))

        assert called
        mock_tracker.capture_exception.assert_not_called()

    def test_websocket_scope_captures_error(self, mock_tracker: MagicMock):
        """Websocket scope errors should also be captured."""
        async def failing_app(scope, receive, send):
            raise ValueError("ws error")

        middleware = UsageTrackerASGIMiddleware(failing_app, mock_tracker)

        with pytest.raises(ValueError, match="ws error"):
            _run(
                middleware(
                    _make_scope("websocket", "GET", "/ws"),
                    MagicMock(),
                    MagicMock(),
                )
            )

        mock_tracker.capture_exception.assert_called_once()

    def test_endpoint_extraction(self):
        assert (
            UsageTrackerASGIMiddleware._extract_endpoint(
                {"method": "PUT", "path": "/api/items/42"}
            )
            == "PUT /api/items/42"
        )

    def test_endpoint_extraction_defaults(self):
        assert UsageTrackerASGIMiddleware._extract_endpoint({}) == "GET /"
