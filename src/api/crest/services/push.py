"""Browser push: who is subscribed, and sending to them.

A subscription is a browser that said yes. The server signs each push with its own key pair
(VAPID), made on first use. A browser that is gone is forgotten; so is one that keeps failing.
"""

import ipaddress
import re
from collections.abc import Callable
from datetime import datetime
from urllib.parse import urlsplit

from sqlalchemy import select
from sqlalchemy.orm import Session

from crest.integrations import webpush
from crest.integrations.base import IntegrationError, Notification
from crest.models.base import utcnow
from crest.models.push_subscription import PushSubscription
from crest.models.vapid_key import VapidKey
from crest.schemas.integrations import TestOut
from crest.schemas.push import PushConfigOut, PushSubscribeIn, PushSubscriptionOut
from crest.services.errors import Invalid, NotFound

MAX_FAILURES = 5  # in a row; some push services keep answering "ok" for dead browsers
# The contact for push services when crest has no https address. Google, Mozilla and Microsoft
# take it; Apple refuses it, so Safari needs CREST_PUBLIC_URL (https) or CREST_VAPID_SUBJECT.
FALLBACK_SUBJECT = "mailto:crest@localhost"
TEST_NOTE = Notification(
    title="crest", body="This is a test. This is how a check-back arrives.", path="/settings"
)


def contact_for(public_url: str | None, override: str | None = None) -> str:
    """What the push services are told about us (the VAPID `sub` claim).

    The override (CREST_VAPID_SUBJECT) wins, then crest's own https address, then a fixed fallback.
    Nothing personal goes in: no email is ever sent to it.
    """
    override = (override or "").strip()
    if override:
        return override
    if public_url and public_url.startswith("https://"):
        return public_url.rstrip("/")
    return FALLBACK_SUBJECT


def _origin_ok(origin: str | None) -> str | None:
    """An `http(s)://host[:port]` with nothing after it, or nothing."""
    if not origin:
        return None
    u = urlsplit(origin)
    ok = u.scheme in ("http", "https") and u.hostname and not (u.path or u.query or u.fragment)
    return origin if ok else None


def _public_host(endpoint: str) -> bool:
    """Push services are named hosts on the public internet, so refuse IPs and local names."""
    host = urlsplit(endpoint).hostname or ""
    try:
        ipaddress.ip_address(host)
        return False
    except ValueError:
        pass
    return "." in host and not host.endswith((".local", ".internal", ".localhost"))


def label_of(user_agent: str | None) -> str:
    """ "Chrome on Windows", from the User-Agent; good enough to tell two browsers apart."""
    ua = user_agent or ""
    browser = next(
        (
            name
            for name, pat in (
                ("Edge", r"Edg/"),
                ("Firefox", r"Firefox/"),
                ("Chrome", r"Chrome/|CriOS/"),
                ("Safari", r"Safari/"),
            )
            if re.search(pat, ua)
        ),
        "Browser",
    )
    system = next(
        (
            name
            for name, pat in (
                ("iPhone", r"iPhone"),
                ("iPad", r"iPad"),
                ("Android", r"Android"),
                ("Windows", r"Windows"),
                ("Mac", r"Macintosh"),
                ("Linux", r"Linux"),
            )
            if re.search(pat, ua)
        ),
        None,
    )
    return f"{browser} on {system}" if system else browser


class PushService:
    def __init__(
        self,
        session: Session,
        now: Callable[[], datetime] = utcnow,
        *,
        subject: str | None = None,
        private_key: str | None = None,
        user_id: str | None,
    ):
        """`user_id` has no default: leaving it out is a TypeError, not a leak. `None` is the
        background worker's, which sends to one owner's browsers at a time (`rows_for`)."""
        self.s, self.now, self.user_id = session, now, user_id
        self.subject = (subject or "").strip() or FALLBACK_SUBJECT
        self.override = (private_key or "").strip() or None

    # ---- the key pair ------------------------------------------------------------------------

    def _keys(self) -> tuple[str, str]:
        """(private PEM, public key). Made once and kept."""
        if self.override:
            return self.override, webpush.public_key_of(self.override)
        row = self.s.get(VapidKey, 1)
        if row is None:
            pem, public = webpush.generate_keys()
            row = VapidKey(id=1, private_pem=pem, public_b64url=public, created_at=self.now())
            self.s.add(row)
            self.s.commit()
        return row.private_pem, row.public_b64url

    def config(self) -> PushConfigOut:
        return PushConfigOut(available=True, public_key=self._keys()[1])

    # ---- subscriptions -----------------------------------------------------------------------

    def items(self) -> list[PushSubscriptionOut]:
        q = select(PushSubscription).order_by(PushSubscription.created_at)
        if self.user_id is not None:
            q = q.where(PushSubscription.user_id == self.user_id)
        return [
            PushSubscriptionOut.model_validate(r, from_attributes=True) for r in self.s.scalars(q)
        ]

    def rows_for(self, user_id: str) -> list[PushSubscription]:
        return list(
            self.s.scalars(select(PushSubscription).where(PushSubscription.user_id == user_id))
        )

    def _get(self, sub_id: str) -> PushSubscription:
        row = self.s.get(PushSubscription, sub_id)
        if row is None or (self.user_id is not None and row.user_id != self.user_id):
            raise NotFound("subscription not found")
        return row

    def subscribe(
        self,
        data: PushSubscribeIn,
        user_agent: str | None = None,
        request_origin: str | None = None,
    ) -> PushSubscriptionOut:
        """Add a browser, or refresh one we already know (same endpoint)."""
        if not data.endpoint.startswith("https://") or not _public_host(data.endpoint):
            raise Invalid("endpoint: not a push service address")
        # Only trust the page's own claim about where it lives if the browser agrees.
        origin = _origin_ok(data.origin) if data.origin == request_origin else None
        row = self.s.scalar(
            select(PushSubscription).where(PushSubscription.endpoint == data.endpoint)
        )
        if self.user_id is None:
            raise Invalid("a browser subscription belongs to someone")
        if row is None:
            row = PushSubscription(
                endpoint=data.endpoint,
                label=data.label or label_of(user_agent),
                created_at=self.now(),
            )
            self.s.add(row)
        row.user_id = self.user_id  # a browser re-subscribing as someone else moves to them
        row.p256dh, row.auth, row.origin, row.failures = (
            data.keys.p256dh,
            data.keys.auth,
            origin,
            0,
        )
        if data.label:
            row.label = data.label
        self.s.commit()
        return PushSubscriptionOut.model_validate(row, from_attributes=True)

    def delete(self, sub_id: str) -> None:
        self.s.delete(self._get(sub_id))
        self.s.commit()

    # ---- sending -----------------------------------------------------------------------------

    def deliver(
        self, sub_id: str, note: Notification, *, base: str | None, topic: str | None = None
    ) -> int | None:
        """Send to one browser and keep the books. Raises IntegrationError on failure."""
        row = self._get(sub_id)
        pem, _ = self._keys()
        try:
            status = webpush.send(
                webpush.Subscription(row.endpoint, row.p256dh, row.auth, row.origin),
                note,
                private_pem=pem,
                subject=self.subject,
                base=base,
                topic=topic,
            )
        except webpush.SubscriptionGone:
            self.s.delete(row)
            self.s.commit()
            raise IntegrationError("that browser is no longer subscribed; removed it") from None
        except IntegrationError:
            row.failures += 1
            if row.failures >= MAX_FAILURES:
                self.s.delete(row)
            self.s.commit()
            raise
        row.last_ok_at, row.failures = self.now(), 0
        self.s.commit()
        return status

    def test(self, sub_id: str, base: str | None) -> TestOut:
        self._get(sub_id)
        try:
            self.deliver(sub_id, TEST_NOTE, base=base)
        except IntegrationError as e:
            return TestOut(ok=False, error=str(e)[:300])
        return TestOut(ok=True)
