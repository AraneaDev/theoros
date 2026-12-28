import pytest

from theoros import Config


@pytest.mark.parametrize(
    ("given", "used"),
    [
        ("https://stats.example.com", "https://stats.example.com/api/v1/events"),
        ("https://stats.example.com/", "https://stats.example.com/api/v1/events"),
        ("http://localhost:9000", "http://localhost:9000/api/v1/events"),
        ("https://stats.example.com/api/v1/events", "https://stats.example.com/api/v1/events"),
        ("https://example.com/collect", "https://example.com/collect"),
    ],
)
def test_the_address_of_the_server_is_enough(given, used):
    assert Config(api_key="key", endpoint=given).endpoint == used
