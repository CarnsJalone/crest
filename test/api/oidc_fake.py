"""An OpenID Connect provider that lives in memory, for tests.

It implements the transport crest uses (so no sockets), signs ID tokens with a real RSA key, and
checks what a real provider checks: the authorization code, PKCE, the redirect address and the
client's credentials. Each knob breaks one thing so a test can prove crest notices.
"""

import base64
import hashlib
import json
import secrets
from collections.abc import Callable
from datetime import datetime
from typing import Any
from urllib.parse import parse_qs, urlsplit

from joserfc import jwt
from joserfc.jwk import OctKey, RSAKey

from crest.auth.oidc.errors import OidcError

_KEYS: list[RSAKey] = []


def key(n: int = 0) -> RSAKey:
    """RSA keys are slow to make; build a few once for the whole run."""
    while len(_KEYS) <= n:
        _KEYS.append(RSAKey.generate_key(2048, auto_kid=True))
    return _KEYS[n]


class FakeIdP:
    def __init__(
        self,
        now: Callable[[], datetime],
        issuer: str = "https://idp.example.org",
        client_id: str = "crest",
        client_secret: str = "s3cret",
    ):
        self.now, self.issuer = now, issuer
        self.client_id, self.client_secret = client_id, client_secret
        self.auth_method = "client_secret_basic"
        # The person who is signing in: what the provider knows about them.
        self.claims: dict[str, Any] = {
            "sub": "u-1",
            "preferred_username": "ada",
            "name": "Ada Byron",
            "email": "ada@example.org",
            "email_verified": True,
            "groups": ["crest-users"],
        }
        self.userinfo_claims: dict[str, Any] | None = None  # served at /userinfo when set
        self.signing = 0  # which key signs; the published set holds `published`
        self.published = [0]
        self.token_overrides: dict[str, Any] = {}  # claims forced into the ID token
        self.drop_claims: set[str] = set()  # claims left out of the ID token
        self.alg: str = "RS256"
        self.discovery_issuer: str | None = None  # what the document claims, when it lies
        self.end_session = True
        self.s256_advertised: list[str] | None = ["S256"]
        self.refuse_token: str | None = None  # e.g. "invalid_grant"
        self.calls: list[tuple[str, str]] = []
        self.codes: dict[str, dict[str, Any]] = {}

    # ---- the transport crest talks through ---------------------------------------------------

    def get_json(self, url: str, *, headers: dict[str, str] | None = None) -> dict[str, Any]:
        self.calls.append(("GET", url))
        if url == f"{self.issuer.rstrip('/')}/.well-known/openid-configuration":
            doc: dict[str, Any] = {
                "issuer": self.discovery_issuer or self.issuer,
                "authorization_endpoint": "https://idp.example.org/authorize",
                "token_endpoint": "https://idp.example.org/token",
                "jwks_uri": "https://idp.example.org/jwks",
                "scopes_supported": ["openid", "profile", "email", "groups"],
                "claims_supported": ["sub", "name", "email", "groups"],
            }
            if self.userinfo_claims is not None:
                doc["userinfo_endpoint"] = "https://idp.example.org/userinfo"
            if self.end_session:
                doc["end_session_endpoint"] = "https://idp.example.org/logout"
            if self.s256_advertised is not None:
                doc["code_challenge_methods_supported"] = self.s256_advertised
            return doc
        if url == "https://idp.example.org/jwks":
            return {"keys": [key(i).as_dict(private=False) for i in self.published]}
        if url == "https://idp.example.org/userinfo":
            assert headers and headers["Authorization"].startswith("Bearer ")
            return dict(self.userinfo_claims or {})
        raise OidcError(f"fake provider: nothing at {url}")

    def post_form(
        self, url: str, data: dict[str, str], *, headers: dict[str, str] | None = None
    ) -> tuple[int, dict[str, Any]]:
        self.calls.append(("POST", url))
        assert url == "https://idp.example.org/token"
        if self.refuse_token:
            return 400, {"error": self.refuse_token, "error_description": "secret detail"}
        if not self._client_ok(data, headers or {}):
            return 401, {"error": "invalid_client"}
        grant = self.codes.pop(data.get("code", ""), None)  # a code works once
        if grant is None or data.get("grant_type") != "authorization_code":
            return 400, {"error": "invalid_grant"}
        challenge = (
            base64.urlsafe_b64encode(
                hashlib.sha256(data.get("code_verifier", "").encode()).digest()
            )
            .rstrip(b"=")
            .decode()
        )
        if challenge != grant["challenge"] or data.get("redirect_uri") != grant["redirect_uri"]:
            return 400, {"error": "invalid_grant"}
        return 200, {
            "access_token": "at-" + secrets.token_hex(4),
            "token_type": "Bearer",
            "id_token": self._id_token(grant["nonce"]),
        }

    def _client_ok(self, data: dict[str, str], headers: dict[str, str]) -> bool:
        if self.auth_method == "client_secret_basic":
            want = base64.b64encode(f"{self.client_id}:{self.client_secret}".encode()).decode()
            return headers.get("Authorization") == f"Basic {want}" and "client_secret" not in data
        if self.auth_method == "client_secret_post":
            return (data.get("client_id"), data.get("client_secret")) == (
                self.client_id,
                self.client_secret,
            ) and "Authorization" not in headers
        return data.get("client_id") == self.client_id and "client_secret" not in data

    def _id_token(self, nonce: str) -> str:
        t = int(self.now().timestamp())
        claims = {
            "iss": self.issuer,
            "aud": self.client_id,
            "iat": t,
            "exp": t + 600,
            "nonce": nonce,
            **self.claims,
            **self.token_overrides,
        }
        for name in self.drop_claims:
            claims.pop(name, None)
        if self.alg == "none":
            b64 = lambda d: base64.urlsafe_b64encode(json.dumps(d).encode()).rstrip(b"=").decode()  # noqa: E731
            return f"{b64({'alg': 'none', 'typ': 'JWT'})}.{b64(claims)}."
        if self.alg == "HS256":  # forged with a secret, the classic algorithm-confusion attack
            return jwt.encode(
                {"alg": "HS256", "kid": key(0).kid}, claims, OctKey.import_key("secret" * 6)
            )
        k = key(self.signing)
        return jwt.encode({"alg": self.alg, "kid": k.kid}, claims, k)

    # ---- the person's browser ----------------------------------------------------------------

    def authorize(self, authorization_url: str) -> str:
        """What the provider does once the person has signed in: remember the request and send the
        browser back to crest with a code. Returns that address."""
        parts = urlsplit(authorization_url)
        q = {k: v[0] for k, v in parse_qs(parts.query).items()}
        assert parts.netloc == "idp.example.org" and parts.path == "/authorize"
        assert q["response_type"] == "code" and q["client_id"] == self.client_id
        assert q["code_challenge_method"] == "S256" and "openid" in q["scope"].split()
        code = secrets.token_urlsafe(8)
        self.codes[code] = {
            "challenge": q["code_challenge"],
            "nonce": q["nonce"],
            "redirect_uri": q["redirect_uri"],
        }
        self.last_request = q
        return f"{q['redirect_uri']}?code={code}&state={q['state']}"
