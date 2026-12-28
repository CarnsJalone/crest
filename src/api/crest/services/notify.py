"""Send a check-back, or a planned check-in, to everywhere that should hear about it.

The server owns the clock. One that the app has already shown (`seen_at`) is not sent anywhere
else; one the app has not shown within the grace period is sent to every enabled notification
service. Each attempt is recorded (never the message text). A check-back and a plan read the same
to the outside world: nothing says a plan was one, or names its break.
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
from crest.models.enums.session_entry import SessionEntry
from crest.models.integration import Integration
from crest.models.notification_delivery import NotificationDelivery
from crest.models.urge_session import UrgeSession
from crest.models.user import User
from crest.models.wave_plan import WavePlan
from crest.repositories.plans import PlanRepo
from crest.repositories.tracking import TrackingRepo
from crest.services.check_backs import check_back_path
from crest.services.errors import Invalid
from crest.services.integrations import IntegrationService, parse_config
from crest.services.plans import expired
from crest.services.push import PushService, contact_for

log = logging.getLogger("crest.notify")

TITLE = "crest"
BODY = "How's the water?"
# A check-back this far overdue (the server was down) is dropped rather than sent stale. A plan is
# not sent either, but stays for the app until it expires.
STALE = timedelta(minutes=30)

# The two things that are sent: both have a due time, a `seen_at` and a `dispatched_at`.
Sendable = CheckBack | WavePlan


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
        # The worker serves everyone, so it reads everyone's check-backs (user_id=None) and then
        # sends each one only to that wave's owner (`targets`).
        self.repo, self.plans = TrackingRepo(session, None), PlanRepo(session, None)
        self.integrations = IntegrationService(session, now, user_id=None)
        self.push = PushService(
            session,
            now,
            subject=contact_for(self.public_url, vapid_subject),
            private_key=vapid_private_key,
            user_id=None,
        )

    # ---- where to send -----------------------------------------------------------------------

    def _owner(self, cb: CheckBack) -> User | None:
        sess = self.s.get(UrgeSession, cb.session_id)
        return self.s.get(User, sess.user_id) if sess and sess.user_id else None

    def targets(self, cb: CheckBack) -> list[Target]:
        """The wave owner's enabled notification services and subscribed browsers, and nobody
        else's."""
        return self._targets(self._owner(cb), cb.id)

    def _targets(self, owner: User | None, subject_id: str) -> list[Target]:
        if owner is None or owner.disabled:
            return []
        found: list[Target] = []
        for row in self.integrations.enabled_for(owner.id):
            channel = REGISTRY.get(row.kind)
            if channel is None:
                continue

            def send(note: Notification, row: Integration = row, channel=channel) -> int | None:
                return channel.send(parse_config(channel, row.config), note)

            found.append(Target(row.kind, row.id, send))
        topic = subject_id.replace("-", "")  # a repeat replaces an undelivered one
        for sub in self.push.rows_for(owner.id):

            def push(note: Notification, sid: str = sub.id) -> int | None:
                return self.push.deliver(sid, note, base=self.public_url, topic=topic)

            found.append(Target("web-push", sub.id, push))
        return found

    def _note(self, path: str) -> Notification:
        return Notification(
            title=TITLE,
            body=BODY,
            url=f"{self.public_url}{path}" if self.public_url else None,
            path=path,
        )

    # ---- the work ----------------------------------------------------------------------------

    def dispatch_due(self) -> int:
        """Send what is due and unseen. Returns how many check-backs and plans were sent."""
        now = self.now()
        return self._dispatch_check_backs(now) + self._dispatch_plans(now)

    def _waiting(self, row: Sendable, now: datetime) -> bool:
        """Due past the grace period, not shown by the app and not already taken."""
        return row.seen_at is None and row.dispatched_at is None and row.due_at + self.grace <= now

    def _drop(self, row: Sendable, now: datetime) -> None:
        row.status, row.resolved_at = CheckBackStatus.CANCELLED, now
        self.s.commit()

    def _dispatch_check_backs(self, now: datetime) -> int:
        sent = 0
        for cb in self.repo.pending_check_backs():
            if not self._waiting(cb, now):
                continue
            owner = self._owner(cb)
            if (owner is None or owner.disabled) or now - cb.due_at > STALE:
                # Stale, or there is no one to ask (no owner yet, or the account is turned off).
                self._drop(cb, now)
                continue
            if self._claim(cb, now):
                self._send(cb, self.targets(cb), check_back_path(cb))
                sent += 1
        return sent

    def _dispatch_plans(self, now: datetime) -> int:
        sent = 0
        for plan in self.plans.pending():
            if expired(plan, now):
                self._drop(plan, now)
                continue
            if not self._waiting(plan, now) or now - plan.due_at > STALE:
                continue
            owner = self.s.get(User, plan.user_id)
            if owner is None or owner.disabled:
                self._drop(plan, now)
                continue
            if self._riding(owner.id):
                continue  # the wave's own check-backs ask; the plan waits, still pending
            if self._claim(plan, now):
                self._send(plan, self._targets(owner, plan.id), "/")
                sent += 1
        return sent

    def _riding(self, user_id: str) -> bool:
        """An open craving of theirs, test waves aside."""
        found = TrackingRepo(self.s, user_id).open_sessions()
        return any(s.entry is SessionEntry.CRAVING for s in found)

    def _claim(self, row: Sendable, now: datetime) -> bool:
        """Mark it as ours before sending, so two workers (or a reload) never send it twice."""
        model = type(row)
        claimed = cast(
            CursorResult,
            self.s.execute(
                update(model)
                .where(model.id == row.id, model.dispatched_at.is_(None))
                .values(dispatched_at=now)
                .execution_options(synchronize_session=False)
            ),
        )
        self.s.commit()
        self.s.refresh(row)
        return claimed.rowcount == 1

    def _send(self, row: Sendable, targets: list[Target], path: str) -> None:
        note = self._note(path)
        subject = "check_back_id" if isinstance(row, CheckBack) else "plan_id"
        row_id = row.id
        for target in targets:
            delivery = NotificationDelivery(
                channel=target.kind, target_id=target.id, ts=self.now(), ok=True
            )
            setattr(delivery, subject, row_id)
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
                "notification sent via %s (%s): %s",
                target.kind,
                target.id,
                "ok" if delivery.ok else "failed",
            )
