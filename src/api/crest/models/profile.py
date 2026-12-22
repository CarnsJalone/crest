"""The `Profile` table."""

from sqlalchemy import Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from crest.models.base import Base


class Profile(Base):
    """Single row (id = 1). `name` and `timezone` are only the defaults for new accounts."""

    __tablename__ = "profile"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, default=1)
    name: Mapped[str] = mapped_column(String(64))
    timezone: Mapped[str] = mapped_column(String(64))
    check_back_minutes: Mapped[int] = mapped_column(Integer)
    break_minutes: Mapped[int] = mapped_column(Integer, default=3, server_default="3")
