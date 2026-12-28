"""Configuration for the Theoros SDK."""

import re
from dataclasses import dataclass
from typing import Optional


@dataclass
class Config:
    """SDK configuration.

    Attributes:
        api_key: Project API key for authentication (sent as X-API-Key header).
        endpoint: Address of your Theoros server
                  (e.g. ``https://analytics.example.com``). A URL with a path
                  is used as it is.
        batch_size: Number of events to buffer before an automatic flush.
        flush_interval: Seconds between periodic background flushes.
        max_retries: Maximum retry attempts on transient failures (429/503).
        environment: Optional environment label (e.g. ``'production'``).
        release: Optional release/version tag (e.g. ``'1.2.3'``).
    """

    api_key: str
    endpoint: str
    batch_size: int = 50
    flush_interval: float = 30.0
    max_retries: int = 3
    environment: Optional[str] = None
    release: Optional[str] = None

    def __post_init__(self) -> None:
        url = self.endpoint.rstrip("/")
        self.endpoint = f"{url}/api/v1/events" if re.fullmatch(r"https?://[^/]+", url, re.I) else url
