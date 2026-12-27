"""The `NextTimeNote` table."""

from datetime import datetime

from sqlalchemy import Boolean, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from crest.models.base import SLUG, Base, UTCDateTime, new_uuid, str_enum, utcnow
from crest.models.enums.note_source import NoteSource


class NextTimeNote(Base):
    """What someone told themselves to try next time. One per wave, private to that account."""

    __tablename__ = "next_time_note"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    # Nullable only for rows made before accounts existed (see `UrgeSession.user_id`).
    user_id: Mapped[str | None] = mapped_column(
        ForeignKey("user_account.id", ondelete="CASCADE"), index=True
    )
    session_id: Mapped[str] = mapped_column(
        ForeignKey("session.id", ondelete="CASCADE"), unique=True
    )
    swell_id: Mapped[str | None] = mapped_column(SLUG, ForeignKey("swell.id"), index=True)
    text: Mapped[str] = mapped_column(Text)
    source: Mapped[NoteSource] = mapped_column(str_enum(NoteSource, "note_source"))
    hidden: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
