"""The `SessionEvent` table."""

from datetime import datetime
from typing import Any

from sqlalchemy import JSON, ForeignKey, Integer
from sqlalchemy.orm import Mapped, mapped_column, relationship

from crest.models.base import Base, UTCDateTime, utcnow
from crest.models.event_type import EventType
from crest.models.urge_session import UrgeSession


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
