"""The `EventType` table."""

from sqlalchemy import Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from crest.models.base import Base


class EventType(Base):
    __tablename__ = "event_type"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    code: Mapped[str] = mapped_column(String(32), unique=True)
