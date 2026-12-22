"""The one place that talks to a provider over the network, so tests can swap it."""

import json
from typing import Any, Protocol
from urllib.parse import urlsplit

import requests

from crest.auth.oidc.errors import OidcError

TIMEOUT = 10
MAX_BYTES = 1_000_000


class Transport(Protocol):
    def get_json(self, url: str, *, headers: dict[str, str] | None = None) -> dict[str, Any]:
        """GET and parse a JSON object. Raises OidcError."""
        ...

    def post_form(
        self, url: str, data: dict[str, str], *, headers: dict[str, str] | None = None
    ) -> tuple[int, dict[str, Any]]:
        """POST a form; return the status and the JSON object answered. Raises OidcError."""
        ...


def _json(response: requests.Response) -> dict[str, Any]:
    body = response.raw.read(MAX_BYTES + 1, decode_content=True)
    if len(body) > MAX_BYTES:
        raise OidcError("the provider's answer was too large")
    try:
        data = json.loads(body or b"{}")
    except ValueError as e:
        raise OidcError("the provider did not answer with JSON") from e
    if not isinstance(data, dict):
        raise OidcError("the provider did not answer with a JSON object")
    return data


class RequestsTransport:
    def get_json(self, url: str, *, headers: dict[str, str] | None = None) -> dict[str, Any]:
        try:
            with requests.get(
                url, headers=headers, timeout=TIMEOUT, stream=True, allow_redirects=True
            ) as r:
                if r.status_code != 200:
                    raise OidcError(f"the provider answered {r.status_code} for {_where(url)}")
                return _json(r)
        except requests.RequestException as e:
            raise OidcError(f"could not reach {_where(url)} ({type(e).__name__})") from e

    def post_form(
        self, url: str, data: dict[str, str], *, headers: dict[str, str] | None = None
    ) -> tuple[int, dict[str, Any]]:
        try:
            with requests.post(
                url, data=data, headers=headers, timeout=TIMEOUT, stream=True, allow_redirects=False
            ) as r:
                try:
                    return r.status_code, _json(r)
                except OidcError:
                    if r.status_code >= 400:
                        return r.status_code, {}
                    raise
        except requests.RequestException as e:
            raise OidcError(f"could not reach {_where(url)} ({type(e).__name__})") from e


def _where(url: str) -> str:
    """The host only: paths and queries can carry codes."""
    return urlsplit(url).netloc or "the provider"
