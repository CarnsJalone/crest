"""Seeding for the Reports tests: waves at chosen moments, written straight to the tables."""

from datetime import UTC, datetime, timedelta

from sqlalchemy.orm import Session

from api.conftest import owner_of
from crest.models.break_run import BreakRun
from crest.models.enums.break_result import BreakResult
from crest.models.enums.session_entry import SessionEntry
from crest.models.enums.session_outcome import SessionOutcome
from crest.models.urge_session import UrgeSession
from crest.models.user import User
from crest.repositories.config import ConfigRepo

RODE, SLIPPED = SessionOutcome.RODE_IT_OUT, SessionOutcome.SLIPPED
NOW = datetime(2026, 3, 2, 12, 0, tzinfo=UTC)  # a Monday, what `FakeClock` starts at


def ago(days: int, hour: int = 12, minute: int = 0) -> datetime:
    """`days` before the clock's day, at a given UTC time."""
    return (NOW - timedelta(days=days)).replace(hour=hour, minute=minute)


def user(db: Session, *, created: datetime | None = None, timezone: str = "UTC") -> User:
    found = owner_of(db)
    found.created_at, found.timezone = created or ago(400), timezone
    db.commit()
    return found


def wave(
    db: Session,
    who: User,
    at: datetime,
    *,
    outcome: SessionOutcome | None = RODE,
    start: int | None = None,
    swell: str | None = None,
    test: bool = False,
    entry: SessionEntry = SessionEntry.CRAVING,
) -> UrgeSession:
    version = ConfigRepo(db).current_version_id()
    assert version is not None
    row = UrgeSession(
        user_id=who.id,
        started_at=at,
        ended_at=None if outcome is None else at + timedelta(minutes=5),
        entry=entry,
        outcome=outcome,
        intensity_start=start,
        swell_id=swell,
        config_version_id=version,
        is_test=test,
    )
    db.add(row)
    db.commit()
    return row


def run(
    db: Session,
    sess: UrgeSession,
    break_id: str,
    before: int | None,
    after: int | None,
    *,
    result: BreakResult | None = BreakResult.DONE,
    position: int = 1,
) -> None:
    at = sess.started_at + timedelta(minutes=position)
    db.add(
        BreakRun(
            session_id=sess.id,
            break_id=break_id,
            position=position,
            started_at=at,
            ends_at=at + timedelta(minutes=3),
            finished_at=None if result is None else at + timedelta(minutes=3),
            result=result,
            intensity_before=before,
            intensity_after=after,
        )
    )
    db.commit()


def runs(db: Session, who: User, break_id: str, n: int, before: int, after: int) -> None:
    for i in range(n):
        run(db, wave(db, who, ago(3, 9, i)), break_id, before, after)
