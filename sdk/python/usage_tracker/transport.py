"""Thread-safe event transport using only the Python standard library.

Events are queued in memory and flushed to the Usage Tracker API either when
the batch size is reached or when the periodic timer fires.  HTTP calls are
performed on a background thread so ``enqueue`` and ``flush`` never block the
caller.
"""

from __future__ import annotations

import json
import logging
import threading
import time
import uuid
from typing import Any, Dict, List, Optional
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from .config import Config

logger = logging.getLogger("usage_tracker")

# Retry delays in seconds for attempts 1, 2, 3, ...
_RETRY_DELAYS = [1.0, 2.0, 4.0]


class Transport:
    """Thread-safe batching transport.

    Parameters:
        config: SDK configuration object.
    """

    def __init__(self, config: Config) -> None:
        self._config = config
        self._queue: List[Dict[str, Any]] = []
        self._lock = threading.Lock()
        self._closed = False
        self._session_id: str = uuid.uuid4().hex
        self._timer: Optional[threading.Timer] = None
        self._start_timer()

    # -- public API --------------------------------------------------------

    def enqueue(self, event: Dict[str, Any]) -> None:
        """Add an event to the queue.

        If the queue reaches ``batch_size``, a flush is triggered
        automatically on a background thread.
        """
        if self._closed:
            return

        should_flush = False
        with self._lock:
            self._queue.append(event)
            if len(self._queue) >= self._config.batch_size:
                should_flush = True

        if should_flush:
            self._flush_async()

    def flush(self) -> None:
        """Send all queued events immediately (in a background thread)."""
        self._flush_async()

    def flush_sync(self) -> None:
        """Send all queued events synchronously (used during shutdown)."""
        events = self._drain()
        if events:
            self._send_batch(events)

    def close(self) -> None:
        """Cancel the periodic timer and flush remaining events."""
        self._closed = True
        self._cancel_timer()
        # Synchronous flush so events aren't lost on shutdown
        self.flush_sync()

    # -- internals ---------------------------------------------------------

    def _drain(self) -> List[Dict[str, Any]]:
        """Remove and return all queued events."""
        with self._lock:
            events = list(self._queue)
            self._queue.clear()
        return events

    def _flush_async(self) -> None:
        """Drain the queue and send in a daemon thread."""
        events = self._drain()
        if not events:
            return
        t = threading.Thread(target=self._send_batch, args=(events,), daemon=True)
        t.start()

    def _send_batch(self, events: List[Dict[str, Any]]) -> None:
        """POST a batch of events to the API with retry on 429/503."""
        body = json.dumps(
            {
                "events": events,
                "sessionId": self._session_id,
                "visitorId": None,
            }
        ).encode("utf-8")

        max_attempts = self._config.max_retries + 1
        for attempt in range(max_attempts):
            try:
                req = Request(
                    self._config.endpoint,
                    data=body,
                    headers={
                        "Content-Type": "application/json",
                        "X-API-Key": self._config.api_key,
                    },
                    method="POST",
                )
                resp = urlopen(req, timeout=10)
                resp.read()  # drain the response body
                return  # success
            except HTTPError as exc:
                status = exc.code
                if status in (429, 503) and attempt < max_attempts - 1:
                    delay = _RETRY_DELAYS[min(attempt, len(_RETRY_DELAYS) - 1)]
                    logger.warning(
                        "Usage Tracker API returned %d, retrying in %.1fs (attempt %d/%d)",
                        status,
                        delay,
                        attempt + 1,
                        max_attempts,
                    )
                    time.sleep(delay)
                    continue
                # 4xx (other than 429): do not retry
                logger.error(
                    "Usage Tracker API error %d: %s",
                    status,
                    exc.read().decode("utf-8", errors="replace")[:500],
                )
                return
            except (URLError, OSError) as exc:
                logger.error("Usage Tracker API request failed: %s", exc)
                return
            except Exception:  # pragma: no cover — safety net
                logger.exception("Unexpected error sending events")
                return

    # -- timer management --------------------------------------------------

    def _start_timer(self) -> None:
        """Schedule a periodic flush."""
        if self._closed:
            return
        self._timer = threading.Timer(self._config.flush_interval, self._on_timer)
        self._timer.daemon = True
        self._timer.start()

    def _cancel_timer(self) -> None:
        if self._timer is not None:
            self._timer.cancel()
            self._timer = None

    def _on_timer(self) -> None:
        """Timer callback: flush then reschedule."""
        if self._closed:
            return
        try:
            self.flush_sync()
        except Exception:  # pragma: no cover
            logger.exception("Error during periodic flush")
        finally:
            self._start_timer()
