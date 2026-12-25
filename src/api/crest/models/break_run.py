"""The `BreakRun` table: one row per started break. The unfinished one locks the wave."""

from datetime import datetime

from sqlalchemy import CheckConstraint, ForeignKey, Index, Integer, String, UniqueConstraint, text
from sqlalchemy.orm import Mapped, mapped_column

from crest.models.base import INTENSITY_CHECK, Base, UTCDateTime, new_uuid, str_enum
from crest.models.enums.break_pick import BreakPick
from crest.models.enums.break_result import BreakResult


class BreakRun(Base):
    __tablename__ = "break_run"
    __table_args__ = (
        CheckConstraint("ends_at >= started_at", name="ends_after_start"),
        CheckConstraint("position >= 1", name="position_positive"),
        CheckConstraint(f"intensity_after {INTENSITY_CHECK}", name="intensity_after_range"),
        CheckConstraint(f"intensity_before {INTENSITY_CHECK}", name="intensity_before_range"),
        UniqueConstraint("session_id", "position", name="uq_break_run_position"),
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
    # The wave's breaks in the order they were started (1, 2, 3, ...).
    position: Mapped[int] = mapped_column(Integer)
    # The swell the wave had when this break started (a wave may change swell between breaks).
    # Null until the person says what stirred it (a capsize break starts before that).
    swell_id: Mapped[str | None] = mapped_column(ForeignKey("swell.id"), index=True)
    started_at: Mapped[datetime] = mapped_column(UTCDateTime)
    ends_at: Mapped[datetime] = mapped_column(UTCDateTime)  # moves on extend
    extended_minutes: Mapped[int] = mapped_column(Integer, default=0)  # total added
    finished_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    result: Mapped[BreakResult | None] = mapped_column(str_enum(BreakResult, "break_result"))
    # How strong the wave was before this break, if anyone said.
    intensity_before: Mapped[int | None] = mapped_column(Integer)
    pick: Mapped[BreakPick] = mapped_column(
        str_enum(BreakPick, "break_pick"),
        default=BreakPick.CHOSEN,
        server_default=BreakPick.CHOSEN.value,
    )
    # The re-rating after this break ("How's the wave now?").
    intensity_after: Mapped[int | None] = mapped_column(Integer)
    # The game a game break picked (a `GameId` value). A plain string, not an enum: an enum CHECK
    # would need a migration for every new game.
    game: Mapped[str | None] = mapped_column(String(64))
