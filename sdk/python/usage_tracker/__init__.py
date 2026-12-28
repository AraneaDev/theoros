"""Usage Tracker — Python server-side error tracking SDK.

Zero-dependency SDK for capturing exceptions and error messages from Python
backend applications and sending them to a Usage Tracker API instance.

Quick start::

    from usage_tracker import UsageTracker

    tracker = UsageTracker.init(
        api_key="ut_abc123",
        endpoint="https://tracker.example.com/api/v1/events",
    )
    tracker.setup_excepthook()

    # Manually capture exceptions
    try:
        dangerous_operation()
    except Exception as exc:
        tracker.capture_exception(exc, context={"endpoint": "POST /api/users"})
"""

from __future__ import annotations

import atexit
import logging
import sys
import time
import traceback
from typing import Any, ClassVar, Dict, List, Optional, Tuple

from .config import Config
from .handlers import setup_excepthook as _setup_excepthook
from .transport import Transport

__all__ = ["UsageTracker", "Config"]
__version__ = "1.0.0"

logger = logging.getLogger("usage_tracker")

# Maximum lengths for truncation (match server-side sanitisation)
_MAX_MESSAGE_LEN = 500
_MAX_STACK_LEN = 2048

# Deduplication window — skip identical error messages within this period.
_DEDUP_WINDOW_SECS = 5.0


def _get_runtime() -> str:
    """Return a runtime string like ``python-3.12.1``."""
    v = sys.version_info
    return f"python-{v.major}.{v.minor}.{v.micro}"


def _extract_stack_info(exc: BaseException) -> Tuple[Optional[str], str, int]:
    """Parse traceback to extract ``(stack, filename, lineno)``.

    Returns:
        A tuple of (stack_string_or_None, filename, lineno).
        If no traceback is available, filename defaults to ``"<unknown>"``
        and lineno to ``0``.
    """
    tb = exc.__traceback__
    if tb is None:
        return None, "<unknown>", 0

    # Walk to the innermost frame (where the error originated)
    frames: List[traceback.FrameSummary] = traceback.extract_tb(tb)
    if not frames:
        return None, "<unknown>", 0

    last_frame = frames[-1]
    filename = last_frame.filename or "<unknown>"
    lineno = last_frame.lineno or 0

    # Format the full stack trace
    stack_lines = traceback.format_exception(type(exc), exc, tb)
    stack_str = "".join(stack_lines)

    return stack_str, filename, lineno


class UsageTracker:
    """Main SDK entry point for capturing server-side errors.

    Parameters:
        api_key: Project API key.
        endpoint: Full URL of the ``POST /api/v1/events`` endpoint.
        batch_size: Events to buffer before auto-flush (default 50).
        flush_interval: Seconds between periodic flushes (default 30).
        max_retries: Max retry attempts on 429/503 (default 3).
        environment: Optional environment label (e.g. ``'production'``).
        release: Optional release/version string.
    """

    _default_instance: ClassVar[Optional["UsageTracker"]] = None

    def __init__(
        self,
        api_key: str,
        endpoint: str,
        batch_size: int = 50,
        flush_interval: float = 30.0,
        max_retries: int = 3,
        environment: Optional[str] = None,
        release: Optional[str] = None,
    ) -> None:
        self._config = Config(
            api_key=api_key,
            endpoint=endpoint,
            batch_size=batch_size,
            flush_interval=flush_interval,
            max_retries=max_retries,
            environment=environment,
            release=release,
        )
        self._transport = Transport(self._config)
        self._runtime = _get_runtime()

        # Deduplication state
        self._last_error_message: Optional[str] = None
        self._last_error_time: float = 0.0

        # Ensure events are flushed if the process exits
        atexit.register(self.close)

    @classmethod
    def init(cls, **kwargs: Any) -> "UsageTracker":
        """Convenience constructor that stores the instance as the default.

        Subsequent calls overwrite the previous default.  All keyword
        arguments are forwarded to :class:`UsageTracker.__init__`.
        """
        instance = cls(**kwargs)
        cls._default_instance = instance
        return instance

    @classmethod
    def get_instance(cls) -> Optional["UsageTracker"]:
        """Return the default instance set by :meth:`init`, or ``None``."""
        return cls._default_instance

    # -- public capture API ------------------------------------------------

    def capture_exception(
        self,
        exc: BaseException,
        context: Optional[Dict[str, Any]] = None,
    ) -> None:
        """Capture a Python exception and enqueue an error event.

        Parameters:
            exc: The exception instance to capture.
            context: Optional dict with additional context fields such as
                ``endpoint``, ``http_status``, ``request_id``, ``severity``.
        """
        try:
            msg = str(exc)
            if self._is_duplicate_error(msg):
                return
            ctx = context or {}
            stack, filename, lineno = _extract_stack_info(exc)

            payload = self._build_payload(
                message=str(exc),
                stack=stack,
                filename=filename,
                lineno=lineno,
                error_class=type(exc).__name__,
                severity=ctx.get("severity", "error"),
                endpoint=ctx.get("endpoint"),
                http_status=ctx.get("http_status"),
                request_id=ctx.get("request_id"),
                url=ctx.get("endpoint"),
            )

            self._transport.enqueue({"type": "error", "payload": payload})
        except Exception:
            # Never let SDK errors propagate to the application
            logger.debug("Failed to capture exception", exc_info=True)

    def capture_message(
        self,
        message: str,
        severity: str = "error",
        context: Optional[Dict[str, Any]] = None,
    ) -> None:
        """Capture an error message without an exception object.

        Parameters:
            message: Human-readable error description.
            severity: One of ``'fatal'``, ``'error'``, ``'warning'``
                (default ``'error'``).
            context: Optional dict with additional context fields.
        """
        try:
            if self._is_duplicate_error(message):
                return
            ctx = context or {}

            payload = self._build_payload(
                message=message,
                stack=None,
                filename=ctx.get("filename", "<unknown>"),
                lineno=ctx.get("lineno", 0),
                error_class=ctx.get("error_class", "Message"),
                severity=severity,
                endpoint=ctx.get("endpoint"),
                http_status=ctx.get("http_status"),
                request_id=ctx.get("request_id"),
                url=ctx.get("endpoint"),
            )

            self._transport.enqueue({"type": "error", "payload": payload})
        except Exception:
            logger.debug("Failed to capture message", exc_info=True)

    def flush(self) -> None:
        """Trigger an asynchronous flush of all queued events."""
        try:
            self._transport.flush()
        except Exception:
            logger.debug("Failed to flush", exc_info=True)

    def close(self) -> None:
        """Stop the periodic timer and synchronously flush remaining events.

        Safe to call multiple times.
        """
        try:
            self._transport.close()
        except Exception:
            logger.debug("Failed to close transport", exc_info=True)

    def setup_excepthook(self) -> None:
        """Install ``sys.excepthook`` (and ``threading.excepthook``) to
        automatically capture unhandled exceptions.
        """
        _setup_excepthook(self)

    # -- deduplication -----------------------------------------------------

    def _is_duplicate_error(self, message: str) -> bool:
        """Return ``True`` if the same message was seen within the dedup window."""
        now = time.monotonic()
        if message == self._last_error_message and (now - self._last_error_time) < _DEDUP_WINDOW_SECS:
            return True
        self._last_error_message = message
        self._last_error_time = now
        return False

    # -- payload construction ----------------------------------------------

    def _build_payload(
        self,
        message: str,
        stack: Optional[str],
        filename: Any,
        lineno: Any,
        error_class: str,
        severity: str,
        endpoint: Optional[str] = None,
        http_status: Optional[int] = None,
        request_id: Optional[str] = None,
        url: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Construct the canonical error payload dict."""
        # Truncate fields to stay within server limits
        truncated_message = str(message)[:_MAX_MESSAGE_LEN] if message else ""
        truncated_stack = stack[:_MAX_STACK_LEN] if stack else None

        # Normalise severity
        if severity not in ("fatal", "error", "warning"):
            severity = "error"

        payload: Dict[str, Any] = {
            "source": "server",
            "message": truncated_message,
            "stack": truncated_stack,
            "filename": str(filename) if filename else "<unknown>",
            "lineno": int(lineno) if lineno else 0,
            "error_class": error_class or "Error",
            "runtime": self._runtime,
            "endpoint": endpoint or "",
            "http_status": http_status,
            "severity": severity,
            "request_id": request_id,
            "url": url or endpoint or "",
        }

        # Attach optional metadata
        if self._config.environment:
            payload["environment"] = self._config.environment
        if self._config.release:
            payload["release"] = self._config.release

        return payload
