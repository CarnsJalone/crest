"""What happened: sessions (the aggregate), their append-only event log, typed detail rows."""

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import (
    JSON,
    Boolean,
    CheckConstraint,
    ForeignKey,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from crest.models.base import Base, UTCDateTime, str_enum, utcnow
from crest.models.enums import CheckBackReason, CheckBackStatus, SessionEntry, SessionOutcome

INTENSITY_CHECK = "BETWEEN 1 AND 10"


def _uuid() -> str:
    return str(uuid.uuid4())


class EventType(Base):
    __tablename__ = "event_type"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    code: Mapped[str] = mapped_column(String(32), unique=True)


class UrgeSession(Base):
    """One visit: a check-in, or a craving ridden (or not) to the end.

    Named UrgeSession in Python so it never gets confused with the SQLAlchemy Session.
    """

    __tablename__ = "session"
    __table_args__ = (
        CheckConstraint(f"intensity_start {INTENSITY_CHECK}", name="intensity_start_range"),
        CheckConstraint(f"intensity_end {INTENSITY_CHECK}", name="intensity_end_range"),
        CheckConstraint("ended_at IS NULL OR ended_at >= started_at", name="ended_after_start"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    started_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, index=True)
    ended_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    entry: Mapped[SessionEntry] = mapped_column(str_enum(SessionEntry, "session_entry"))
    intensity_start: Mapped[int | None] = mapped_column(Integer)
    intensity_end: Mapped[int | None] = mapped_column(Integer)
    outcome: Mapped[SessionOutcome | None] = mapped_column(
        str_enum(SessionOutcome, "session_outcome")
    )
    swell_id: Mapped[str | None] = mapped_column(ForeignKey("swell.id"), index=True)
    config_version_id: Mapped[int] = mapped_column(ForeignKey("config_version.id"))
    # Preview sessions from a future config editor; excluded from every stat.
    is_test: Mapped[bool] = mapped_column(Boolean, default=False)

    events: Mapped[list["SessionEvent"]] = relationship(
        back_populates="session", order_by="SessionEvent.id", cascade="all, delete-orphan"
    )


class SessionEvent(Base):
    """Append-only. Never updated; corrections are new events."""

    __tablename__ = "session_event"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    session_id: Mapped[str] = mapped_column(
        ForeignKey("session.id", ondelete="CASCADE"), index=True
    )
    ts: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, index=True)
    event_type_id: Mapped[int] = mapped_column(ForeignKey("event_type.id"))
    swell_id: Mapped[str | None] = mapped_column(ForeignKey("swell.id"))
    break_id: Mapped[str | None] = mapped_column(ForeignKey("brk.id"), index=True)
    principle_id: Mapped[str | None] = mapped_column(ForeignKey("principle.id"))
    # Small, per-type typed payload (validated by the service layer before it gets here).
    payload: Mapped[dict[str, Any] | None] = mapped_column(JSON)

    session: Mapped[UrgeSession] = relationship(back_populates="events")
    event_type: Mapped[EventType] = relationship(lazy="joined")


class Slip(Base):
    __tablename__ = "slip"

    session_id: Mapped[str] = mapped_column(
        ForeignKey("session.id", ondelete="CASCADE"), primary_key=True
    )
    ts: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    swell_id: Mapped[str | None] = mapped_column(ForeignKey("swell.id"))
    next_time_note: Mapped[str | None] = mapped_column(Text)


class CheckBack(Base):
    """A moment to ask "how did it go?". The server owns the clock; every way of asking (in the
    app, a browser notification, a notification service) reads this one record."""

    __tablename__ = "check_back"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    session_id: Mapped[str] = mapped_column(
        ForeignKey("session.id", ondelete="CASCADE"), index=True
    )
    reason: Mapped[CheckBackReason] = mapped_column(str_enum(CheckBackReason, "check_back_reason"))
    break_id: Mapped[str | None] = mapped_column(ForeignKey("brk.id"))
    due_at: Mapped[datetime] = mapped_column(UTCDateTime, index=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    seen_at: Mapped[datetime | None] = mapped_column(UTCDateTime)  # the app showed it
    dispatched_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    resolved_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    status: Mapped[CheckBackStatus] = mapped_column(
        str_enum(CheckBackStatus, "check_back_status"), default=CheckBackStatus.PENDING
    )
    snoozes: Mapped[int] = mapped_column(Integer, default=0)
