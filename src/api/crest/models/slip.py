"""The `Slip` table."""

from datetime import datetime

from sqlalchemy import ForeignKey, Text
from sqlalchemy.orm import Mapped, mapped_column

from crest.models.base import Base, UTCDateTime, utcnow


class Slip(Base):
    __tablename__ = "slip"

    session_id: Mapped[str] = mapped_column(
        ForeignKey("session.id", ondelete="CASCADE"), primary_key=True
    )
    ts: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    swell_id: Mapped[str | None] = mapped_column(ForeignKey("swell.id"))
    next_time_note: Mapped[str | None] = mapped_column(Text)
