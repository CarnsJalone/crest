"""The `Break` table."""

from datetime import datetime
from typing import Any

from sqlalchemy import JSON, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from crest.models.base import SLUG, Base, UTCDateTime, str_enum
from crest.models.enums.break_type import BreakType
from crest.models.enums.game_id import GameId


class Break(Base):
    """Something solid for a rising wave to break on: one thing that helps.

    Table is `brk`: `break` is an SQL reserved word.
    """

    __tablename__ = "brk"

    id: Mapped[str] = mapped_column(SLUG, primary_key=True)
    name: Mapped[str] = mapped_column(String(200))
    description: Mapped[str | None] = mapped_column(Text)
    icon: Mapped[str | None] = mapped_column(String(64))
    type: Mapped[BreakType] = mapped_column(
        str_enum(BreakType, "break_type"),
        default=BreakType.GUIDED_INSTRUCTIONS,
        server_default=BreakType.GUIDED_INSTRUCTIONS.value,
    )
    # Optional own fields: steps, minutes, start_label, done_label (the rest come from defaults).
    settings: Mapped[dict[str, Any] | None] = mapped_column(JSON)
    position: Mapped[int] = mapped_column(Integer)
    archived_at: Mapped[datetime | None] = mapped_column(UTCDateTime)

    @property
    def steps(self) -> list[dict[str, Any]]:
        return list((self.settings or {}).get("steps") or [])

    @property
    def minutes(self) -> int | None:
        """This break's own timer; None means the global `break_minutes` applies."""
        return (self.settings or {}).get("minutes")

    @property
    def start_label(self) -> str | None:
        return (self.settings or {}).get("start_label")

    @property
    def done_label(self) -> str | None:
        return (self.settings or {}).get("done_label")

    @property
    def games(self) -> list[GameId]:
        """The pool of a game break; ids that are no longer a game are dropped."""
        known = {g.value for g in GameId}
        return [GameId(g) for g in (self.settings or {}).get("games") or [] if g in known]
