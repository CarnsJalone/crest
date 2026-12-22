"""The `SwellBreak` table."""

from sqlalchemy import ForeignKey, Integer, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from crest.models.base import Base


class SwellBreak(Base):
    """Which breaks a swell offers, for one config_version."""

    __tablename__ = "swell_break"
    __table_args__ = (UniqueConstraint("config_version_id", "swell_id", "position"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    config_version_id: Mapped[int] = mapped_column(
        ForeignKey("config_version.id", ondelete="CASCADE"), index=True
    )
    swell_id: Mapped[str] = mapped_column(ForeignKey("swell.id"), index=True)
    break_id: Mapped[str] = mapped_column(ForeignKey("brk.id"))
    position: Mapped[int] = mapped_column(Integer)
