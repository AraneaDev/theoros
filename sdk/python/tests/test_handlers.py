"""Tests for the exception hook installers."""

from __future__ import annotations

import sys
import threading
from unittest.mock import MagicMock, patch

import pytest

from usage_tracker.handlers import setup_excepthook


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

@pytest.fixture()
def mock_tracker() -> MagicMock:
    tracker = MagicMock()
    tracker._transport = MagicMock()
    return tracker


# ---------------------------------------------------------------------------
# sys.excepthook
# ---------------------------------------------------------------------------

class TestExcepthook:
    def test_chains_with_previous_hook(self, mock_tracker: MagicMock):
        original_hook = sys.excepthook
        prev_hook = MagicMock()
        sys.excepthook = prev_hook

        try:
            setup_excepthook(mock_tracker)
            new_hook = sys.excepthook

            # Invoke the hook with a test exception
            try:
                raise ValueError("test")
            except ValueError:
                exc_type, exc_value, exc_tb = sys.exc_info()
                new_hook(exc_type, exc_value, exc_tb)

            # The previous hook should have been called
            prev_hook.assert_called_once()
            # And the tracker should have captured the exception
            mock_tracker.capture_exception.assert_called_once()
            captured_exc = mock_tracker.capture_exception.call_args[0][0]
            assert isinstance(captured_exc, ValueError)
            assert str(captured_exc) == "test"
        finally:
            sys.excepthook = original_hook

    def test_does_not_capture_keyboard_interrupt(self, mock_tracker: MagicMock):
        original_hook = sys.excepthook
        prev_hook = MagicMock()
        sys.excepthook = prev_hook

        try:
            setup_excepthook(mock_tracker)
            new_hook = sys.excepthook

            # KeyboardInterrupt should NOT be captured
            exc = KeyboardInterrupt()
            new_hook(KeyboardInterrupt, exc, None)

            mock_tracker.capture_exception.assert_not_called()
            prev_hook.assert_called_once()
        finally:
            sys.excepthook = original_hook

    def test_does_not_capture_system_exit(self, mock_tracker: MagicMock):
        original_hook = sys.excepthook
        prev_hook = MagicMock()
        sys.excepthook = prev_hook

        try:
            setup_excepthook(mock_tracker)
            new_hook = sys.excepthook

            exc = SystemExit(0)
            new_hook(SystemExit, exc, None)

            mock_tracker.capture_exception.assert_not_called()
            prev_hook.assert_called_once()
        finally:
            sys.excepthook = original_hook

    def test_flushes_synchronously_on_exception(self, mock_tracker: MagicMock):
        original_hook = sys.excepthook
        prev_hook = MagicMock()
        sys.excepthook = prev_hook

        try:
            setup_excepthook(mock_tracker)
            new_hook = sys.excepthook

            try:
                raise RuntimeError("fatal")
            except RuntimeError:
                exc_type, exc_value, exc_tb = sys.exc_info()
                new_hook(exc_type, exc_value, exc_tb)

            mock_tracker._transport.flush_sync.assert_called_once()
        finally:
            sys.excepthook = original_hook


# ---------------------------------------------------------------------------
# threading.excepthook (Python 3.8+)
# ---------------------------------------------------------------------------

class TestThreadingExcepthook:
    def test_threading_excepthook_installed(self, mock_tracker: MagicMock):
        """threading.excepthook should be set on Python 3.8+."""
        if not hasattr(threading, "excepthook"):
            pytest.skip("threading.excepthook not available")

        original = threading.excepthook

        try:
            setup_excepthook(mock_tracker)
            assert threading.excepthook is not original
        finally:
            threading.excepthook = original

    def test_threading_excepthook_captures_exception(self, mock_tracker: MagicMock):
        """The threading hook should capture thread exceptions."""
        if not hasattr(threading, "excepthook"):
            pytest.skip("threading.excepthook not available")

        original = threading.excepthook

        try:
            setup_excepthook(mock_tracker)
            hook = threading.excepthook

            # Simulate a threading.ExceptHookArgs-like object
            class FakeArgs:
                exc_type = ValueError
                exc_value = ValueError("thread error")
                exc_traceback = None
                thread = threading.current_thread()

            hook(FakeArgs())

            mock_tracker.capture_exception.assert_called()
            captured = mock_tracker.capture_exception.call_args[0][0]
            assert isinstance(captured, ValueError)
            assert str(captured) == "thread error"
        finally:
            threading.excepthook = original
