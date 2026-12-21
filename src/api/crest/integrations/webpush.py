"""Web Push: the one place that talks to a browser's push service (so tests stub one function)."""

import json
from base64 import urlsafe_b64encode
from dataclasses import dataclass

import requests
from cryptography.hazmat.primitives import serialization
from py_vapid import Vapid
from pywebpush import WebPushException, webpush

from crest.integrations.base import IntegrationError, Notification


class _NoRedirects(requests.Session):
    """A push service answers directly; following a redirect could reach somewhere internal."""

    def request(self, *args, **kwargs):  # type: ignore[no-untyped-def]
        kwargs["allow_redirects"] = False
        return super().request(*args, **kwargs)


class SubscriptionGone(IntegrationError):
    """The push service says this browser is no longer subscribed (404 or 410)."""


@dataclass(frozen=True)
class Subscription:
    endpoint: str
    p256dh: str
    auth: str
    origin: str | None = None


def generate_keys() -> tuple[str, str]:
    """A new VAPID pair: (private PEM, public key as base64url, the form browsers want)."""
    vapid = Vapid()
    vapid.generate_keys()
    pem = vapid.private_pem().decode()
    return pem, public_key_of(pem)


def public_key_of(private_pem: str) -> str:
    vapid = Vapid.from_pem(private_pem.encode())
    raw = vapid.public_key.public_bytes(  # type: ignore[union-attr]
        serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint
    )
    return urlsafe_b64encode(raw).rstrip(b"=").decode()


def payload(note: Notification, base: str | None) -> str:
    """One shape for the service worker and for Safari's declarative push (`web_push: 8030`).
    The message is the same neutral line every channel sends."""
    path = note.path or "/"
    target = (base or "").rstrip("/") + path if base else None
    body: dict[str, object] = {
        "title": note.title,
        "body": note.body,
        "tag": "check-back",
        "renotify": True,
        "data": {
            "onActionClick": {"default": {"operation": "navigateLastFocusedOrOpen", "url": path}}
        },
    }
    if target:
        body["navigate"] = target
    return json.dumps({"web_push": 8030, "notification": body})


def send(
    sub: Subscription,
    note: Notification,
    *,
    private_pem: str,
    subject: str,
    base: str | None,
    topic: str | None = None,
) -> int | None:
    """Deliver one push. Raises SubscriptionGone for 404/410, IntegrationError otherwise."""
    headers: dict[str, str | int | float] = {"Urgency": "high"}
    if topic:
        headers["Topic"] = topic[:32]
    try:
        response = webpush(
            {"endpoint": sub.endpoint, "keys": {"p256dh": sub.p256dh, "auth": sub.auth}},
            data=payload(note, base or sub.origin),
            vapid_private_key=Vapid.from_pem(private_pem.encode()),
            vapid_claims={"sub": subject},
            ttl=600,
            headers=headers,
            timeout=10,
            requests_session=_NoRedirects(),
        )
    except WebPushException as e:
        status = getattr(e.response, "status_code", None)
        if status in (404, 410):
            raise SubscriptionGone("the browser is no longer subscribed") from e
        raise IntegrationError(f"push service refused it ({status or 'no answer'})") from e
    except (ValueError, TypeError) as e:  # keys the browser sent that cannot be used
        raise IntegrationError(f"the subscription is unusable ({type(e).__name__})") from e
    except OSError as e:
        raise IntegrationError(f"could not reach the push service ({type(e).__name__})") from e
    return int(getattr(response, "status_code", 201))
