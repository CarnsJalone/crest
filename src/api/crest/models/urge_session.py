"""The `UrgeSession` table."""

from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import Boolean, CheckConstraint, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from crest.models.base import INTENSITY_CHECK, Base, UTCDateTime, new_uuid, str_enum, utcnow
from crest.models.enums.session_entry import SessionEntry
from crest.models.enums.session_outcome import SessionOutcome

if TYPE_CHECKING:
    from crest.models.session_event import SessionEvent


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

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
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
    # Whose journal. Nullable only because rows made before accounts existed have no owner until
    # the first admin claims them; services always set it.
    user_id: Mapped[str | None] = mapped_column(
        ForeignKey("user_account.id", ondelete="CASCADE"), index=True
    )
    # Preview sessions from a future config editor; excluded from every stat.
    is_test: Mapped[bool] = mapped_column(Boolean, default=False)

    events: Mapped[list["SessionEvent"]] = relationship(
        back_populates="session", order_by="SessionEvent.id", cascade="all, delete-orphan"
    )
