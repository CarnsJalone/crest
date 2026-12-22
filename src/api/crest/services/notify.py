"""Send a check-back to everywhere that should hear about it.

The server owns the clock. A check-back that the app has already shown (`seen_at`) is not sent
anywhere else; one the app has not shown within the grace period is sent to every enabled
notification service. Each attempt is recorded (never the message text).
"""

import logging
from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import cast

from sqlalchemy import update
from sqlalchemy.engine import CursorResult
from sqlalchemy.orm import Session

from crest.integrations import REGISTRY, IntegrationError, Notification
from crest.models.base import utcnow
from crest.models.check_back import CheckBack
from crest.models.enums.check_back_status import CheckBackStatus
from crest.models.integration import Integration
from crest.models.notification_delivery import NotificationDelivery
from crest.repositories.tracking import TrackingRepo
from crest.services.check_backs import check_back_path
from crest.services.errors import Invalid
from crest.services.integrations import IntegrationService, parse_config
from crest.services.push import PushService, contact_for

log = logging.getLogger("crest.notify")

TITLE = "crest"
BODY = "How's the water?"
# A check-back this far overdue (the server was down) is dropped rather than sent stale.
STALE = timedelta(minutes=30)


@dataclass(frozen=True)
class Target:
    """One place a notification can go: a channel kind, an id for the log, and how to send."""

    kind: str
    id: str
    send: Callable[[Notification], int | None]


def _short(text: str) -> str:
    return text[:300]


class Dispatcher:
    def __init__(
        self,
        session: Session,
        now: Callable[[], datetime] = utcnow,
        *,
        grace_seconds: int = 20,
        public_url: str | None = None,
        vapid_subject: str | None = None,
        vapid_private_key: str | None = None,
    ):
        self.s, self.now = session, now
        self.grace = timedelta(seconds=grace_seconds)
        self.public_url = public_url.rstrip("/") if public_url else None
        self.repo = TrackingRepo(session)
        self.integrations = IntegrationService(session, now)
        self.push = PushService(
            session,
            now,
            subject=contact_for(self.public_url, vapid_subject),
            private_key=vapid_private_key,
        )

    # ---- where to send -----------------------------------------------------------------------

    def targets(self, cb: CheckBack | None = None) -> list[Target]:
        """Every enabled notification service, and every subscribed browser."""
        found: list[Target] = []
        for row in self.integrations.enabled("notifications"):
            channel = REGISTRY.get(row.kind)
            if channel is None:
                continue

            def send(note: Notification, row: Integration = row, channel=channel) -> int | None:
                return channel.send(parse_config(channel, row.config), note)

            found.append(Target(row.kind, row.id, send))
        topic = cb.id.replace("-", "") if cb else None  # a repeat replaces an undelivered one
        for sub in self.push.rows():

            def push(note: Notification, sid: str = sub.id) -> int | None:
                return self.push.deliver(sid, note, base=self.public_url, topic=topic)

            found.append(Target("web-push", sub.id, push))
        return found

    def _note(self, cb: CheckBack) -> Notification:
        path = check_back_path(cb)
        return Notification(
            title=TITLE,
            body=BODY,
            url=f"{self.public_url}{path}" if self.public_url else None,
            path=path,
        )

    # ---- the work ----------------------------------------------------------------------------

    def dispatch_due(self) -> int:
        """Send what is due and unseen. Returns how many check-backs were sent."""
        now = self.now()
        sent = 0
        for cb in self.repo.pending_check_backs():
            if cb.seen_at is not None or cb.dispatched_at is not None:
                continue
            if cb.due_at + self.grace > now:
                continue
            if now - cb.due_at > STALE:
                cb.status, cb.resolved_at = CheckBackStatus.CANCELLED, now
                self.s.commit()
                continue
            if self._claim(cb, now):
                self._send(cb)
                sent += 1
        return sent

    def _claim(self, cb: CheckBack, now: datetime) -> bool:
        """Mark it as ours before sending, so two workers (or a reload) never send it twice."""
        claimed = cast(
            CursorResult,
            self.s.execute(
                update(CheckBack)
                .where(CheckBack.id == cb.id, CheckBack.dispatched_at.is_(None))
                .values(dispatched_at=now)
                .execution_options(synchronize_session=False)
            ),
        )
        self.s.commit()
        self.s.refresh(cb)
        return claimed.rowcount == 1

    def _send(self, cb: CheckBack) -> None:
        note = self._note(cb)
        for target in self.targets(cb):
            delivery = NotificationDelivery(
                check_back_id=cb.id,
                channel=target.kind,
                target_id=target.id,
                ts=self.now(),
                ok=True,
            )
            try:
                delivery.status_code = target.send(note)
            except (IntegrationError, Invalid) as e:
                delivery.ok, delivery.error = False, _short(str(e))
            except Exception as e:  # one broken service must not stop the others
                log.warning("notification via %s failed: %s", target.kind, type(e).__name__)
                delivery.ok, delivery.error = False, _short(f"unexpected {type(e).__name__}")
            self.s.add(delivery)
            self.s.commit()
            log.info(
                "check-back sent via %s (%s): %s",
                target.kind,
                target.id,
                "ok" if delivery.ok else "failed",
            )
