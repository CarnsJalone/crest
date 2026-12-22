"""The `Greeting` table."""

from sqlalchemy import ForeignKey, Integer, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from crest.models.base import Base


class Greeting(Base):
    __tablename__ = "greeting"
    __table_args__ = (UniqueConstraint("config_version_id", "position"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    config_version_id: Mapped[int] = mapped_column(
        ForeignKey("config_version.id", ondelete="CASCADE"), index=True
    )
    position: Mapped[int] = mapped_column(Integer)
    text: Mapped[str] = mapped_column(String(200))
