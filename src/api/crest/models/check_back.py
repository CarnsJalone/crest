"""The `CheckBack` table."""

from datetime import datetime

from sqlalchemy import ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from crest.models.base import Base, UTCDateTime, new_uuid, str_enum, utcnow
from crest.models.enums.check_back_reason import CheckBackReason
from crest.models.enums.check_back_status import CheckBackStatus


class CheckBack(Base):
    """A moment to ask "how did it go?". The server owns the clock; every way of asking (in the
    app, a browser notification, a notification service) reads this one record."""

    __tablename__ = "check_back"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    session_id: Mapped[str] = mapped_column(
        ForeignKey("session.id", ondelete="CASCADE"), index=True
    )
    reason: Mapped[CheckBackReason] = mapped_column(str_enum(CheckBackReason, "check_back_reason"))
    break_id: Mapped[str | None] = mapped_column(ForeignKey("brk.id"))
    break_run_id: Mapped[str | None] = mapped_column(
        ForeignKey("break_run.id", ondelete="SET NULL"), index=True
    )
    due_at: Mapped[datetime] = mapped_column(UTCDateTime, index=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    seen_at: Mapped[datetime | None] = mapped_column(UTCDateTime)  # the app showed it
    dispatched_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    resolved_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    status: Mapped[CheckBackStatus] = mapped_column(
        str_enum(CheckBackStatus, "check_back_status"), default=CheckBackStatus.PENDING
    )
    snoozes: Mapped[int] = mapped_column(Integer, default=0)
