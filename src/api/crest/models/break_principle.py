"""The `BreakPrinciple` table."""

from sqlalchemy import ForeignKey, Integer, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from crest.models.base import Base


class BreakPrinciple(Base):
    """Which principles a break shows, for one config_version."""

    __tablename__ = "break_principle"
    __table_args__ = (UniqueConstraint("config_version_id", "break_id", "position"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    config_version_id: Mapped[int] = mapped_column(
        ForeignKey("config_version.id", ondelete="CASCADE"), index=True
    )
    break_id: Mapped[str] = mapped_column(ForeignKey("brk.id"), index=True)
    principle_id: Mapped[str] = mapped_column(ForeignKey("principle.id"))
    position: Mapped[int] = mapped_column(Integer)
