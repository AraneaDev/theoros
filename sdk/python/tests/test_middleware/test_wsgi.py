"""Tests for the WSGI middleware."""

from __future__ import annotations

from unittest.mock import MagicMock

import pytest

from usage_tracker.middleware.wsgi import UsageTrackerWSGIMiddleware


# ---------------------------------------------------------------------------
# Fixtures
# ---------------------------------------------------------------------------

@pytest.fixture()
def mock_tracker() -> MagicMock:
    return MagicMock()


def _make_environ(method: str = "GET", path: str = "/") -> dict:
    return {
        "REQUEST_METHOD": method,
        "PATH_INFO": path,
        "SERVER_NAME": "localhost",
        "SERVER_PORT": "8000",
    }


# ---------------------------------------------------------------------------
# Tests
# ---------------------------------------------------------------------------

class TestWSGIMiddleware:
    def test_passes_through_on_success(self, mock_tracker: MagicMock):
        """Normal responses should be returned without interference."""
        inner_app = MagicMock(return_value=[b"OK"])
        middleware = UsageTrackerWSGIMiddleware(inner_app, mock_tracker)
        start_response = MagicMock()

        result = middleware(_make_environ(), start_response)

        assert result == [b"OK"]
        inner_app.assert_called_once()
        mock_tracker.capture_exception.assert_not_called()

    def test_captures_error_and_reraises(self, mock_tracker: MagicMock):
        """Exceptions should be captured and then re-raised."""
        error = ValueError("wsgi boom")

        def failing_app(environ, start_response):
            raise error

        middleware = UsageTrackerWSGIMiddleware(failing_app, mock_tracker)
        start_response = MagicMock()

        with pytest.raises(ValueError, match="wsgi boom"):
            middleware(_make_environ("POST", "/api/users"), start_response)

        mock_tracker.capture_exception.assert_called_once()
        captured_exc = mock_tracker.capture_exception.call_args[0][0]
        assert captured_exc is error

        # Context is passed as a keyword argument
        ctx = mock_tracker.capture_exception.call_args[1]["context"]
        assert ctx["endpoint"] == "POST /api/users"
        assert ctx["http_status"] == 500

    def test_endpoint_extraction(self):
        assert (
            UsageTrackerWSGIMiddleware._extract_endpoint(
                {"REQUEST_METHOD": "DELETE", "PATH_INFO": "/api/items/42"}
            )
            == "DELETE /api/items/42"
        )

    def test_endpoint_extraction_defaults(self):
        assert UsageTrackerWSGIMiddleware._extract_endpoint({}) == "GET /"

    def test_multiple_errors_captured_independently(self, mock_tracker: MagicMock):
        """Each request error should be captured separately."""
        call_count = 0

        def failing_app(environ, start_response):
            nonlocal call_count
            call_count += 1
            raise RuntimeError(f"error {call_count}")

        middleware = UsageTrackerWSGIMiddleware(failing_app, mock_tracker)
        start_response = MagicMock()

        with pytest.raises(RuntimeError):
            middleware(_make_environ("GET", "/a"), start_response)
        with pytest.raises(RuntimeError):
            middleware(_make_environ("GET", "/b"), start_response)

        assert mock_tracker.capture_exception.call_count == 2
