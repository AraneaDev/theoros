"""Exception hook installers for automatic error capture."""

from __future__ import annotations

import sys
import threading
from typing import TYPE_CHECKING, Any, Optional

if TYPE_CHECKING:
    from types import TracebackType
    from . import UsageTracker


def setup_excepthook(tracker: "UsageTracker") -> None:
    """Replace ``sys.excepthook`` so unhandled exceptions are captured.

    The original hook is chained so normal traceback printing still occurs.
    On Python 3.8+ ``threading.excepthook`` is also installed to catch
    exceptions in spawned threads.
    """
    _prev_hook = sys.excepthook

    def _hook(
        exc_type: type,
        exc_value: BaseException,
        exc_tb: Optional["TracebackType"],
    ) -> None:
        # Only capture Exception subclasses (not KeyboardInterrupt, SystemExit)
        if isinstance(exc_value, Exception):
            try:
                tracker.capture_exception(exc_value, context={"unhandled": True})
                # Synchronous flush — process is likely about to exit
                tracker._transport.flush_sync()
            except Exception:
                pass  # never interfere with crash reporting
        _prev_hook(exc_type, exc_value, exc_tb)

    sys.excepthook = _hook

    # threading.excepthook was added in Python 3.8
    if hasattr(threading, "excepthook"):
        _prev_threading_hook: Any = getattr(threading, "excepthook", None)

        def _threading_hook(args: Any) -> None:
            exc_value = args.exc_value
            if isinstance(exc_value, Exception):
                try:
                    tracker.capture_exception(
                        exc_value, context={"unhandled": True, "thread": str(args.thread)}
                    )
                except Exception:
                    pass
            if _prev_threading_hook is not None:
                _prev_threading_hook(args)

        threading.excepthook = _threading_hook
