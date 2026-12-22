"""The `BreakRun` table: one row per started break. The unfinished one locks the wave."""

from datetime import datetime

from sqlalchemy import CheckConstraint, ForeignKey, Index, Integer, String, text
from sqlalchemy.orm import Mapped, mapped_column

from crest.models.base import Base, UTCDateTime, new_uuid, str_enum
from crest.models.enums.break_result import BreakResult


class BreakRun(Base):
    __tablename__ = "break_run"
    __table_args__ = (
        CheckConstraint("ends_at >= started_at", name="ends_after_start"),
        CheckConstraint("(finished_at IS NULL) = (result IS NULL)", name="finished_has_result"),
        # One unfinished run per wave.
        Index(
            "uq_break_run_active",
            "session_id",
            unique=True,
            sqlite_where=text("finished_at IS NULL"),
        ),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    session_id: Mapped[str] = mapped_column(
        ForeignKey("session.id", ondelete="CASCADE"), index=True
    )
    break_id: Mapped[str] = mapped_column(ForeignKey("brk.id"), index=True)
    started_at: Mapped[datetime] = mapped_column(UTCDateTime)
    ends_at: Mapped[datetime] = mapped_column(UTCDateTime)  # moves on extend
    extended_minutes: Mapped[int] = mapped_column(Integer, default=0)  # total added
    finished_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    result: Mapped[BreakResult | None] = mapped_column(str_enum(BreakResult, "break_result"))
