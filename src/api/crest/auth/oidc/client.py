"""The OIDC authorization-code flow with PKCE, step by step.

Everything a provider tells us is checked: the issuer must match exactly, the ID token must be
signed by one of the provider's keys with an asymmetric algorithm, and its `iss`, `aud`, `azp`,
`exp`, `iat` and `nonce` must all hold. Nothing here touches the database.
"""

import base64
import hashlib
import secrets
from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Any, cast
from urllib.parse import quote, urlencode

from joserfc import jwt
from joserfc.errors import InvalidKeyIdError, JoseError
from joserfc.jwk import KeySet

from crest.auth.oidc.config import OidcConfig, check_url
from crest.auth.oidc.errors import OidcError
from crest.auth.oidc.transport import RequestsTransport, Transport
from crest.models.base import utcnow

LEEWAY = timedelta(seconds=60)
CACHE = timedelta(hours=1)
# Asymmetric only: a symmetric algorithm would let anyone who knows the client secret mint tokens.
ALGORITHMS = ["RS256", "RS384", "RS512", "ES256", "ES384", "ES512", "PS256", "PS384", "PS512"]


@dataclass(frozen=True)
class Discovery:
    issuer: str
    authorization_endpoint: str
    token_endpoint: str
    jwks_uri: str
    userinfo_endpoint: str | None
    end_session_endpoint: str | None
    pkce_methods: list[str]
    scopes: list[str]
    claims: list[str]

    @property
    def pkce_s256(self) -> bool:
        """True when advertised; a provider that says nothing is assumed to cope."""
        return not self.pkce_methods or "S256" in self.pkce_methods


@dataclass(frozen=True)
class Tokens:
    id_token: str
    access_token: str | None


def new_pkce() -> tuple[str, str]:
    """(verifier, S256 challenge)."""
    verifier = secrets.token_urlsafe(48)
    digest = hashlib.sha256(verifier.encode()).digest()
    return verifier, base64.urlsafe_b64encode(digest).rstrip(b"=").decode()


def get_path(claims: dict[str, Any], path: str) -> Any:
    """`a.b.c` reaches into nested claims; a claim whose own name has dots wins first."""
    if path in claims:
        return claims[path]
    node: Any = claims
    for part in path.split("."):
        if not isinstance(node, dict) or part not in node:
            return None
        node = node[part]
    return node


def as_list(value: Any) -> list[str]:
    if isinstance(value, str):
        return [value]
    if isinstance(value, list):
        return [v for v in value if isinstance(v, str)]
    return []


class OidcClient:
    def __init__(self, transport: Transport | None = None, now: Callable[[], datetime] = utcnow):
        self.transport = transport or RequestsTransport()
        self.now = now
        self._discovery: dict[str, tuple[datetime, Discovery]] = {}
        self._keys: dict[str, tuple[datetime, KeySet]] = {}

    # ---- discovery and keys ------------------------------------------------------------------

    def discover(self, issuer: str, *, fresh: bool = False) -> Discovery:
        cached = self._discovery.get(issuer)
        if cached and not fresh and self.now() - cached[0] < CACHE:
            return cached[1]
        url = issuer.rstrip("/") + "/.well-known/openid-configuration"
        doc = self.transport.get_json(url)
        if doc.get("issuer") != issuer:
            raise OidcError(
                f"the provider says its issuer is {doc.get('issuer')!r}, not {issuer!r}; "
                "use exactly what the provider says, trailing slash and all"
            )
        found: dict[str, str] = {}
        for key in ("authorization_endpoint", "token_endpoint", "jwks_uri"):
            value = doc.get(key)
            if not isinstance(value, str):
                raise OidcError(f"the provider's setup document has no {key}")
            try:
                found[key] = check_url(value, key)
            except ValueError as e:
                raise OidcError(str(e)) from e

        def optional(key: str) -> str | None:
            value = doc.get(key)
            if not isinstance(value, str):
                return None
            try:
                return check_url(value, key)
            except ValueError:
                return None

        found_doc = Discovery(
            issuer=issuer,
            authorization_endpoint=found["authorization_endpoint"],
            token_endpoint=found["token_endpoint"],
            jwks_uri=found["jwks_uri"],
            userinfo_endpoint=optional("userinfo_endpoint"),
            end_session_endpoint=optional("end_session_endpoint"),
            pkce_methods=as_list(doc.get("code_challenge_methods_supported")),
            scopes=as_list(doc.get("scopes_supported")),
            claims=as_list(doc.get("claims_supported")),
        )
        self._discovery[issuer] = (self.now(), found_doc)
        return found_doc

    def _keyset(self, disc: Discovery, *, fresh: bool = False) -> KeySet:
        cached = self._keys.get(disc.jwks_uri)
        if cached and not fresh and self.now() - cached[0] < CACHE:
            return cached[1]
        doc = self.transport.get_json(disc.jwks_uri)
        try:
            keys = KeySet.import_key_set(cast(Any, doc))
        except (JoseError, ValueError, KeyError, TypeError) as e:
            raise OidcError("the provider's signing keys could not be read") from e
        self._keys[disc.jwks_uri] = (self.now(), keys)
        return keys

    def check(self, issuer: str) -> Discovery:
        """Fresh discovery plus a fresh fetch of the signing keys: what "Test" proves."""
        disc = self.discover(issuer, fresh=True)
        self._keyset(disc, fresh=True)
        return disc

    # ---- the flow ----------------------------------------------------------------------------

    @staticmethod
    def authorization_url(
        disc: Discovery,
        cfg: OidcConfig,
        *,
        redirect_uri: str,
        state: str,
        nonce: str,
        challenge: str,
    ) -> str:
        query = urlencode(
            {
                "response_type": "code",
                "client_id": cfg.client_id,
                "redirect_uri": redirect_uri,
                "scope": " ".join(cfg.scopes),
                "state": state,
                "nonce": nonce,
                "code_challenge": challenge,
                "code_challenge_method": "S256",
            },
            quote_via=quote,
        )
        sep = "&" if "?" in disc.authorization_endpoint else "?"
        return f"{disc.authorization_endpoint}{sep}{query}"

    def exchange(
        self, disc: Discovery, cfg: OidcConfig, *, code: str, verifier: str, redirect_uri: str
    ) -> Tokens:
        data = {
            "grant_type": "authorization_code",
            "code": code,
            "redirect_uri": redirect_uri,
            "code_verifier": verifier,
        }
        headers = {"Accept": "application/json"}
        if cfg.token_auth_method == "client_secret_basic":
            # RFC 6749 section 2.3.1: the id and secret are form-encoded before being joined.
            pair = f"{quote(cfg.client_id, safe='')}:{quote(cfg.client_secret or '', safe='')}"
            headers["Authorization"] = "Basic " + base64.b64encode(pair.encode()).decode()
        else:
            data["client_id"] = cfg.client_id
            if cfg.token_auth_method == "client_secret_post":
                data["client_secret"] = cfg.client_secret or ""
        status, body = self.transport.post_form(disc.token_endpoint, data, headers=headers)
        if status != 200:
            # `error` is a short code like invalid_grant; the description can echo input.
            code_ = body.get("error") if isinstance(body.get("error"), str) else status
            raise OidcError(f"the provider refused the sign-in ({code_})")
        id_token = body.get("id_token")
        if not isinstance(id_token, str) or not id_token:
            raise OidcError("the provider sent no ID token")
        access = body.get("access_token")
        return Tokens(id_token, access if isinstance(access, str) else None)

    def verify_id_token(
        self, disc: Discovery, cfg: OidcConfig, id_token: str, *, nonce: str
    ) -> dict[str, Any]:
        try:
            try:
                decoded = jwt.decode(id_token, self._keyset(disc), algorithms=ALGORITHMS)
            except InvalidKeyIdError:  # the provider may have rotated its keys
                decoded = jwt.decode(
                    id_token, self._keyset(disc, fresh=True), algorithms=ALGORITHMS
                )
        except (JoseError, ValueError) as e:
            raise OidcError(f"the ID token could not be trusted ({type(e).__name__})") from e
        claims: dict[str, Any] = dict(decoded.claims)
        now = self.now()
        if claims.get("iss") != disc.issuer:
            raise OidcError("the ID token is from a different issuer")
        aud = as_list(claims.get("aud"))
        if cfg.client_id not in aud:
            raise OidcError("the ID token is for a different client")
        if len(aud) > 1 and claims.get("azp") != cfg.client_id:
            raise OidcError("the ID token was issued to a different client")
        if "azp" in claims and claims["azp"] != cfg.client_id:
            raise OidcError("the ID token was issued to a different client")
        exp, iat = claims.get("exp"), claims.get("iat")
        if (
            not isinstance(exp, (int, float))
            or datetime.fromtimestamp(exp, now.tzinfo) + LEEWAY <= now
        ):
            raise OidcError("the ID token has expired")
        if isinstance(iat, (int, float)) and datetime.fromtimestamp(iat, now.tzinfo) - LEEWAY > now:
            raise OidcError("the ID token is dated in the future")
        if not secrets.compare_digest(str(claims.get("nonce", "")), nonce):
            raise OidcError("the ID token does not belong to this sign-in")
        if not isinstance(claims.get("sub"), str) or not claims["sub"]:
            raise OidcError("the ID token has no subject")
        return claims

    def userinfo(self, disc: Discovery, access_token: str | None) -> dict[str, Any]:
        if not disc.userinfo_endpoint or not access_token:
            return {}
        return self.transport.get_json(
            disc.userinfo_endpoint,
            headers={"Authorization": f"Bearer {access_token}", "Accept": "application/json"},
        )
