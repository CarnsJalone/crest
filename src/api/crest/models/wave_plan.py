"""The `WavePlan` table."""

from datetime import datetime

from sqlalchemy import ForeignKey, Index, String, text
from sqlalchemy.orm import Mapped, mapped_column

from crest.models.base import SLUG, Base, UTCDateTime, new_uuid, str_enum, utcnow
from crest.models.enums.check_back_status import CheckBackStatus


class WavePlan(Base):
    """A check-in someone asked for ahead of a wave. Not a `CheckBack`: those belong to a wave,
    and a plan exists before any wave does. One pending plan per account."""

    __tablename__ = "wave_plan"
    __table_args__ = (
        Index(
            "uq_wave_plan_pending",
            "user_id",
            unique=True,
            sqlite_where=text("status = 'pending'"),
        ),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(
        ForeignKey("user_account.id", ondelete="CASCADE"), index=True
    )
    # Null: "Decide when it comes".
    break_id: Mapped[str | None] = mapped_column(SLUG, ForeignKey("brk.id"))
    due_at: Mapped[datetime] = mapped_column(UTCDateTime, index=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    seen_at: Mapped[datetime | None] = mapped_column(UTCDateTime)  # the app showed it
    dispatched_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    resolved_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    status: Mapped[CheckBackStatus] = mapped_column(
        str_enum(CheckBackStatus, "wave_plan_status"), default=CheckBackStatus.PENDING
    )
