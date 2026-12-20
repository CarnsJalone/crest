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
from crest.models.enums import SessionEntry, SessionOutcome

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
    trigger_node_id: Mapped[str | None] = mapped_column(ForeignKey("node.id"), index=True)
    flow_version_id: Mapped[int] = mapped_column(ForeignKey("flow_version.id"))
    # Preview sessions from the flow editor; excluded from every stat.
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
    node_id: Mapped[str | None] = mapped_column(ForeignKey("node.id"), index=True)
    # Small, per-type typed payload (validated by the service layer before it gets here).
    payload: Mapped[dict[str, Any] | None] = mapped_column(JSON)

    session: Mapped[UrgeSession] = relationship(back_populates="events")
    event_type: Mapped[EventType] = relationship(lazy="joined")


class HaltCheck(Base):
    __tablename__ = "halt_check"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    session_id: Mapped[str] = mapped_column(
        ForeignKey("session.id", ondelete="CASCADE"), index=True
    )
    ts: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    hungry: Mapped[bool] = mapped_column(Boolean, default=False)
    angry: Mapped[bool] = mapped_column(Boolean, default=False)
    lonely: Mapped[bool] = mapped_column(Boolean, default=False)
    tired: Mapped[bool] = mapped_column(Boolean, default=False)
    note: Mapped[str | None] = mapped_column(Text)


class JournalEntry(Base):
    __tablename__ = "journal_entry"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    session_id: Mapped[str | None] = mapped_column(
        ForeignKey("session.id", ondelete="SET NULL"), index=True
    )
    node_id: Mapped[str | None] = mapped_column(ForeignKey("node.id"))
    ts: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, index=True)
    body: Mapped[str] = mapped_column(Text)


class CounterMark(Base):
    """A dated mark on a named counter; interval rules read these."""

    __tablename__ = "counter_mark"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    counter: Mapped[str] = mapped_column(String(64), index=True)
    ts: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, index=True)
    session_id: Mapped[str | None] = mapped_column(ForeignKey("session.id", ondelete="SET NULL"))


class Slip(Base):
    __tablename__ = "slip"

    session_id: Mapped[str] = mapped_column(
        ForeignKey("session.id", ondelete="CASCADE"), primary_key=True
    )
    ts: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    trigger_node_id: Mapped[str | None] = mapped_column(ForeignKey("node.id"))
    skipped_step_node_id: Mapped[str | None] = mapped_column(ForeignKey("node.id"))
    next_time_note: Mapped[str | None] = mapped_column(Text)
