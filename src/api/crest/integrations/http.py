"""One outbound HTTP call for every integration, so tests have a single place to stub."""

import json
import ssl
import urllib.error
import urllib.request
from typing import Any
from urllib.parse import urlsplit

from crest.integrations.base import IntegrationError


def post_json(
    url: str,
    payload: dict[str, Any],
    *,
    headers: dict[str, str] | None = None,
    timeout: float = 10,
    verify_tls: bool = True,
) -> int:
    """POST a JSON body and return the HTTP status. Never returns the response body: services echo
    things back, and what they echo may include the secrets we just sent."""
    if urlsplit(url).scheme not in ("http", "https"):
        raise IntegrationError("only http and https addresses are allowed")
    request = urllib.request.Request(
        url,
        data=json.dumps(payload).encode(),
        headers={"Content-Type": "application/json", **(headers or {})},
        method="POST",
    )
    context = None if verify_tls else ssl._create_unverified_context()
    try:
        with urllib.request.urlopen(request, timeout=timeout, context=context) as response:
            return int(response.status)
    except urllib.error.HTTPError as e:
        return int(e.code)
    except (urllib.error.URLError, TimeoutError, OSError) as e:
        reason = getattr(e, "reason", e)
        raise IntegrationError(f"could not reach the server ({type(reason).__name__})") from e
