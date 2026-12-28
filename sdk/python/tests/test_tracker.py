"""Tests for the main Theoros class: payload construction,
capture_exception, capture_message, and the init class method.
"""

from __future__ import annotations

import sys
from unittest.mock import MagicMock, patch

import pytest

from theoros import Theoros


# ---------------------------------------------------------------------------
# Fixtures
# ---------------------------------------------------------------------------

@pytest.fixture(autouse=True)
def _reset_default_instance():
    """Ensure each test starts without a lingering default instance."""
    Theoros._default_instance = None
    yield
    Theoros._default_instance = None


@pytest.fixture()
def tracker():
    """Return a tracker with a mocked transport so nothing hits the network."""
    with patch("theoros.Transport") as MockTransport:
        mock_transport = MagicMock()
        MockTransport.return_value = mock_transport
        t = Theoros(
            api_key="test-key",
            endpoint="http://localhost/api/v1/events",
        )
        # Replace the real transport ref with the mock
        t._transport = mock_transport
        yield t


# ---------------------------------------------------------------------------
# Payload construction
# ---------------------------------------------------------------------------

class TestPayloadConstruction:
    def test_build_payload_has_required_fields(self, tracker: Theoros):
        payload = tracker._build_payload(
            message="something went wrong",
            stack="Traceback ...",
            filename="app.py",
            lineno=42,
            error_class="ValueError",
            severity="error",
            endpoint="POST /api/users",
            http_status=500,
            request_id="req-123",
            url="POST /api/users",
        )

        assert payload["source"] == "server"
        assert payload["message"] == "something went wrong"
        assert payload["stack"] == "Traceback ..."
        assert payload["filename"] == "app.py"
        assert payload["lineno"] == 42
        assert payload["error_class"] == "ValueError"
        assert payload["severity"] == "error"
        assert payload["endpoint"] == "POST /api/users"
        assert payload["http_status"] == 500
        assert payload["request_id"] == "req-123"
        assert payload["url"] == "POST /api/users"
        assert payload["runtime"].startswith("python-")

    def test_message_truncation(self, tracker: Theoros):
        long_msg = "x" * 1000
        payload = tracker._build_payload(
            message=long_msg,
            stack=None,
            filename="f.py",
            lineno=1,
            error_class="Error",
            severity="error",
        )
        assert len(payload["message"]) == 500

    def test_stack_truncation(self, tracker: Theoros):
        long_stack = "s" * 5000
        payload = tracker._build_payload(
            message="err",
            stack=long_stack,
            filename="f.py",
            lineno=1,
            error_class="Error",
            severity="error",
        )
        assert len(payload["stack"]) == 2048

    def test_runtime_detection(self, tracker: Theoros):
        v = sys.version_info
        expected = f"python-{v.major}.{v.minor}.{v.micro}"
        assert tracker._runtime == expected

    def test_invalid_severity_defaults_to_error(self, tracker: Theoros):
        payload = tracker._build_payload(
            message="m",
            stack=None,
            filename="f.py",
            lineno=1,
            error_class="E",
            severity="debug",  # not a valid severity
        )
        assert payload["severity"] == "error"

    def test_valid_severities(self, tracker: Theoros):
        for sev in ("fatal", "error", "warning"):
            payload = tracker._build_payload(
                message="m",
                stack=None,
                filename="f.py",
                lineno=1,
                error_class="E",
                severity=sev,
            )
            assert payload["severity"] == sev

    def test_environment_and_release_attached(self):
        with patch("theoros.Transport"):
            t = Theoros(
                api_key="k",
                endpoint="http://localhost/api/v1/events",
                environment="staging",
                release="2.0.0",
            )
            payload = t._build_payload(
                message="m",
                stack=None,
                filename="f.py",
                lineno=1,
                error_class="E",
                severity="error",
            )
            assert payload["environment"] == "staging"
            assert payload["release"] == "2.0.0"

    def test_url_falls_back_to_endpoint(self, tracker: Theoros):
        payload = tracker._build_payload(
            message="m",
            stack=None,
            filename="f.py",
            lineno=1,
            error_class="E",
            severity="error",
            endpoint="GET /health",
            url=None,
        )
        assert payload["url"] == "GET /health"

    def test_null_stack_when_none(self, tracker: Theoros):
        payload = tracker._build_payload(
            message="m",
            stack=None,
            filename="f.py",
            lineno=1,
            error_class="E",
            severity="error",
        )
        assert payload["stack"] is None


# ---------------------------------------------------------------------------
# capture_exception
# ---------------------------------------------------------------------------

class TestCaptureException:
    def test_capture_exception_enqueues_event(self, tracker: Theoros):
        try:
            raise ValueError("test error")
        except ValueError as exc:
            tracker.capture_exception(exc, context={"endpoint": "POST /api/users"})

        tracker._transport.enqueue.assert_called_once()
        event = tracker._transport.enqueue.call_args[0][0]
        assert event["type"] == "error"
        assert event["payload"]["message"] == "test error"
        assert event["payload"]["error_class"] == "ValueError"
        assert event["payload"]["source"] == "server"
        assert event["payload"]["endpoint"] == "POST /api/users"
        assert event["payload"]["filename"].endswith("test_tracker.py")
        assert event["payload"]["lineno"] > 0
        assert event["payload"]["stack"] is not None

    def test_capture_exception_without_context(self, tracker: Theoros):
        try:
            raise RuntimeError("boom")
        except RuntimeError as exc:
            tracker.capture_exception(exc)

        tracker._transport.enqueue.assert_called_once()
        event = tracker._transport.enqueue.call_args[0][0]
        assert event["payload"]["severity"] == "error"
        assert event["payload"]["endpoint"] == ""

    def test_capture_exception_never_raises(self, tracker: Theoros):
        """capture_exception must swallow internal errors."""
        tracker._transport.enqueue.side_effect = RuntimeError("internal failure")
        try:
            raise ValueError("x")
        except ValueError as exc:
            # Should not raise even though enqueue explodes
            tracker.capture_exception(exc)


# ---------------------------------------------------------------------------
# capture_message
# ---------------------------------------------------------------------------

class TestCaptureMessage:
    def test_capture_message_enqueues_event(self, tracker: Theoros):
        tracker.capture_message("disk full", severity="warning")

        tracker._transport.enqueue.assert_called_once()
        event = tracker._transport.enqueue.call_args[0][0]
        assert event["type"] == "error"
        assert event["payload"]["message"] == "disk full"
        assert event["payload"]["severity"] == "warning"
        assert event["payload"]["error_class"] == "Message"

    def test_capture_message_with_context(self, tracker: Theoros):
        tracker.capture_message(
            "timeout",
            context={
                "endpoint": "GET /api/data",
                "http_status": 504,
                "request_id": "req-abc",
            },
        )

        event = tracker._transport.enqueue.call_args[0][0]
        assert event["payload"]["endpoint"] == "GET /api/data"
        assert event["payload"]["http_status"] == 504
        assert event["payload"]["request_id"] == "req-abc"

    def test_capture_message_never_raises(self, tracker: Theoros):
        tracker._transport.enqueue.side_effect = RuntimeError("boom")
        # Should not raise
        tracker.capture_message("test")


# ---------------------------------------------------------------------------
# init class method
# ---------------------------------------------------------------------------

class TestInitClassMethod:
    def test_init_stores_default_instance(self):
        with patch("theoros.Transport"):
            t = Theoros.init(
                api_key="k",
                endpoint="http://localhost/api/v1/events",
            )
            assert Theoros.get_instance() is t

    def test_init_overwrites_previous(self):
        with patch("theoros.Transport"):
            t1 = Theoros.init(
                api_key="k1",
                endpoint="http://localhost/api/v1/events",
            )
            t2 = Theoros.init(
                api_key="k2",
                endpoint="http://localhost/api/v1/events",
            )
            assert Theoros.get_instance() is t2
            assert Theoros.get_instance() is not t1

    def test_get_instance_returns_none_before_init(self):
        assert Theoros.get_instance() is None
