"""Refuse a cross-site write to the API.

The cookie is `SameSite=Lax`, which already keeps it off cross-site POSTs; this is the second
lock. A browser always says where a write came from (`Origin`, and `Sec-Fetch-Site`); a script
with no such headers (curl, tests) is not a browser and is let through.
"""

import json
from urllib.parse import urlsplit

from starlette.types import ASGIApp, Receive, Scope, Send

UNSAFE = {"POST", "PUT", "PATCH", "DELETE"}


class CsrfMiddleware:
    def __init__(self, app: ASGIApp, public_url: str | None = None):
        self.app = app
        self.public_host = urlsplit(public_url).netloc.lower() if public_url else None

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if (
            scope["type"] == "http"
            and scope["method"] in UNSAFE
            and scope["path"].startswith("/api/")
            and self._cross_site(scope)
        ):
            body = json.dumps(
                {"detail": "this request came from another site", "code": "cross_site"}
            ).encode()
            await send(
                {
                    "type": "http.response.start",
                    "status": 403,
                    "headers": [
                        (b"content-type", b"application/json"),
                        (b"content-length", str(len(body)).encode()),
                    ],
                }
            )
            await send({"type": "http.response.body", "body": body})
            return
        await self.app(scope, receive, send)

    def _cross_site(self, scope: Scope) -> bool:
        headers = {k.decode("latin-1").lower(): v.decode("latin-1") for k, v in scope["headers"]}
        if headers.get("sec-fetch-site") == "cross-site":
            return True
        origin = headers.get("origin")
        if origin is None:
            return False
        host = urlsplit(origin).netloc.lower()  # compared without the scheme: a TLS proxy hides it
        own = {headers.get("host", "").lower(), headers.get("x-forwarded-host", "").lower()}
        if self.public_host:
            own.add(self.public_host)
        own.discard("")
        return host not in own
