"""Tests for the Transport class: queueing, batching, retry logic, and shutdown."""

from __future__ import annotations

import json
import threading
import time
from io import BytesIO
from unittest.mock import MagicMock, call, patch
from urllib.error import HTTPError

import pytest

from usage_tracker.config import Config
from usage_tracker.transport import Transport


# ---------------------------------------------------------------------------
# Fixtures
# ---------------------------------------------------------------------------

@pytest.fixture()
def config() -> Config:
    return Config(
        api_key="test-key",
        endpoint="http://localhost:3000/api/v1/events",
        batch_size=3,
        flush_interval=600,  # large so the timer doesn't fire during tests
        max_retries=3,
    )


@pytest.fixture()
def transport(config: Config) -> Transport:
    t = Transport(config)
    yield t
    t._closed = True
    t._cancel_timer()


# ---------------------------------------------------------------------------
# Enqueue
# ---------------------------------------------------------------------------

class TestEnqueue:
    def test_enqueue_adds_to_queue(self, transport: Transport):
        transport.enqueue({"type": "error", "payload": {"message": "e1"}})

        with transport._lock:
            assert len(transport._queue) == 1
            assert transport._queue[0]["payload"]["message"] == "e1"

    def test_enqueue_does_nothing_when_closed(self, transport: Transport):
        transport._closed = True
        transport.enqueue({"type": "error", "payload": {"message": "e1"}})

        with transport._lock:
            assert len(transport._queue) == 0


# ---------------------------------------------------------------------------
# Batch trigger
# ---------------------------------------------------------------------------

class TestBatchTrigger:
    @patch("usage_tracker.transport.urlopen")
    def test_batch_triggers_at_batch_size(self, mock_urlopen, transport: Transport):
        """When the queue reaches batch_size (3), a flush should fire."""
        mock_resp = MagicMock()
        mock_resp.read.return_value = b'{"success": true}'
        mock_urlopen.return_value = mock_resp

        transport.enqueue({"type": "error", "payload": {"message": "e1"}})
        transport.enqueue({"type": "error", "payload": {"message": "e2"}})
        transport.enqueue({"type": "error", "payload": {"message": "e3"}})

        # Wait briefly for the background flush thread
        time.sleep(0.3)

        mock_urlopen.assert_called_once()
        req = mock_urlopen.call_args[0][0]
        body = json.loads(req.data.decode("utf-8"))
        assert len(body["events"]) == 3
        assert body["sessionId"] is not None
        assert body["visitorId"] is None

    @patch("usage_tracker.transport.urlopen")
    def test_no_premature_flush(self, mock_urlopen, transport: Transport):
        """Below batch_size, no automatic flush occurs."""
        transport.enqueue({"type": "error", "payload": {"message": "e1"}})
        transport.enqueue({"type": "error", "payload": {"message": "e2"}})

        time.sleep(0.2)
        mock_urlopen.assert_not_called()


# ---------------------------------------------------------------------------
# Retry logic
# ---------------------------------------------------------------------------

class TestRetry:
    @patch("usage_tracker.transport.time.sleep")
    @patch("usage_tracker.transport.urlopen")
    def test_retry_on_503(self, mock_urlopen, mock_sleep, config: Config):
        """503 triggers a retry with exponential backoff."""
        error_503 = HTTPError(
            url="http://test",
            code=503,
            msg="Service Unavailable",
            hdrs={},  # type: ignore[arg-type]
            fp=BytesIO(b"retry later"),
        )
        success_resp = MagicMock()
        success_resp.read.return_value = b'{"success": true}'

        mock_urlopen.side_effect = [error_503, success_resp]

        t = Transport(config)
        try:
            t._send_batch([{"type": "error", "payload": {"message": "e1"}}])
        finally:
            t._closed = True
            t._cancel_timer()

        assert mock_urlopen.call_count == 2
        mock_sleep.assert_called_once_with(1.0)

    @patch("usage_tracker.transport.time.sleep")
    @patch("usage_tracker.transport.urlopen")
    def test_retry_on_429(self, mock_urlopen, mock_sleep, config: Config):
        """429 also triggers a retry."""
        error_429 = HTTPError(
            url="http://test",
            code=429,
            msg="Too Many Requests",
            hdrs={},  # type: ignore[arg-type]
            fp=BytesIO(b"slow down"),
        )
        success_resp = MagicMock()
        success_resp.read.return_value = b'{"success": true}'

        mock_urlopen.side_effect = [error_429, success_resp]

        t = Transport(config)
        try:
            t._send_batch([{"type": "error", "payload": {"message": "e1"}}])
        finally:
            t._closed = True
            t._cancel_timer()

        assert mock_urlopen.call_count == 2
        mock_sleep.assert_called_once_with(1.0)

    @patch("usage_tracker.transport.time.sleep")
    @patch("usage_tracker.transport.urlopen")
    def test_exponential_backoff_delays(self, mock_urlopen, mock_sleep, config: Config):
        """Three consecutive 503s should use delays 1s, 2s, 4s."""
        def make_503():
            return HTTPError(
                url="http://test",
                code=503,
                msg="Service Unavailable",
                hdrs={},  # type: ignore[arg-type]
                fp=BytesIO(b"retry"),
            )

        success_resp = MagicMock()
        success_resp.read.return_value = b'{"success": true}'

        mock_urlopen.side_effect = [make_503(), make_503(), make_503(), success_resp]

        t = Transport(config)
        try:
            t._send_batch([{"type": "error", "payload": {"message": "e1"}}])
        finally:
            t._closed = True
            t._cancel_timer()

        assert mock_urlopen.call_count == 4
        assert mock_sleep.call_args_list == [call(1.0), call(2.0), call(4.0)]

    @patch("usage_tracker.transport.time.sleep")
    @patch("usage_tracker.transport.urlopen")
    def test_no_retry_on_400(self, mock_urlopen, mock_sleep, config: Config):
        """4xx errors (except 429) are not retried."""
        error_400 = HTTPError(
            url="http://test",
            code=400,
            msg="Bad Request",
            hdrs={},  # type: ignore[arg-type]
            fp=BytesIO(b"bad request"),
        )
        mock_urlopen.side_effect = error_400

        t = Transport(config)
        try:
            t._send_batch([{"type": "error", "payload": {"message": "e1"}}])
        finally:
            t._closed = True
            t._cancel_timer()

        mock_urlopen.assert_called_once()
        mock_sleep.assert_not_called()

    @patch("usage_tracker.transport.time.sleep")
    @patch("usage_tracker.transport.urlopen")
    def test_no_retry_on_401(self, mock_urlopen, mock_sleep, config: Config):
        error_401 = HTTPError(
            url="http://test",
            code=401,
            msg="Unauthorized",
            hdrs={},  # type: ignore[arg-type]
            fp=BytesIO(b"unauthorized"),
        )
        mock_urlopen.side_effect = error_401

        t = Transport(config)
        try:
            t._send_batch([{"type": "error", "payload": {"message": "e1"}}])
        finally:
            t._closed = True
            t._cancel_timer()

        mock_urlopen.assert_called_once()
        mock_sleep.assert_not_called()

    @patch("usage_tracker.transport.time.sleep")
    @patch("usage_tracker.transport.urlopen")
    def test_max_retries_exhausted(self, mock_urlopen, mock_sleep, config: Config):
        """After max_retries failures the batch is dropped."""
        def make_503():
            return HTTPError(
                url="http://test",
                code=503,
                msg="Service Unavailable",
                hdrs={},  # type: ignore[arg-type]
                fp=BytesIO(b"retry"),
            )

        # max_retries=3 means 4 attempts total; all fail
        mock_urlopen.side_effect = [make_503(), make_503(), make_503(), make_503()]

        t = Transport(config)
        try:
            t._send_batch([{"type": "error", "payload": {"message": "e1"}}])
        finally:
            t._closed = True
            t._cancel_timer()

        # 4 attempts = 1 initial + 3 retries
        assert mock_urlopen.call_count == 4


# ---------------------------------------------------------------------------
# Close / flush
# ---------------------------------------------------------------------------

class TestClose:
    @patch("usage_tracker.transport.urlopen")
    def test_close_flushes_remaining(self, mock_urlopen, config: Config):
        mock_resp = MagicMock()
        mock_resp.read.return_value = b'{"success": true}'
        mock_urlopen.return_value = mock_resp

        t = Transport(config)
        t.enqueue({"type": "error", "payload": {"message": "e1"}})
        t.close()

        mock_urlopen.assert_called_once()
        req = mock_urlopen.call_args[0][0]
        body = json.loads(req.data.decode("utf-8"))
        assert len(body["events"]) == 1

    @patch("usage_tracker.transport.urlopen")
    def test_close_cancels_timer(self, mock_urlopen, config: Config):
        mock_resp = MagicMock()
        mock_resp.read.return_value = b'{"success": true}'
        mock_urlopen.return_value = mock_resp

        t = Transport(config)
        assert t._timer is not None
        t.close()
        assert t._closed is True


# ---------------------------------------------------------------------------
# HTTP request format
# ---------------------------------------------------------------------------

class TestHTTPRequest:
    @patch("usage_tracker.transport.urlopen")
    def test_request_has_correct_headers(self, mock_urlopen, config: Config):
        mock_resp = MagicMock()
        mock_resp.read.return_value = b'{"success": true}'
        mock_urlopen.return_value = mock_resp

        t = Transport(config)
        try:
            t._send_batch([{"type": "error", "payload": {"message": "e1"}}])
        finally:
            t._closed = True
            t._cancel_timer()

        req = mock_urlopen.call_args[0][0]
        assert req.get_header("Content-type") == "application/json"
        assert req.get_header("X-api-key") == "test-key"
        assert req.get_method() == "POST"
        assert req.full_url == "http://localhost:3000/api/v1/events"

    @patch("usage_tracker.transport.urlopen")
    def test_session_id_is_stable(self, mock_urlopen, config: Config):
        mock_resp = MagicMock()
        mock_resp.read.return_value = b'{"success": true}'
        mock_urlopen.return_value = mock_resp

        t = Transport(config)
        try:
            t._send_batch([{"type": "error", "payload": {"message": "e1"}}])
            t._send_batch([{"type": "error", "payload": {"message": "e2"}}])
        finally:
            t._closed = True
            t._cancel_timer()

        body1 = json.loads(mock_urlopen.call_args_list[0][0][0].data.decode("utf-8"))
        body2 = json.loads(mock_urlopen.call_args_list[1][0][0].data.decode("utf-8"))
        assert body1["sessionId"] == body2["sessionId"]
        assert len(body1["sessionId"]) > 0
