"""The `Principle` table."""

from datetime import datetime

from sqlalchemy import Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from crest.models.base import SLUG, Base, UTCDateTime, str_enum
from crest.models.enums.principle_scope import PrincipleScope


class Principle(Base):
    __tablename__ = "principle"

    id: Mapped[str] = mapped_column(SLUG, primary_key=True)
    name: Mapped[str] = mapped_column(String(200))
    description: Mapped[str | None] = mapped_column(Text)
    scope: Mapped[PrincipleScope] = mapped_column(str_enum(PrincipleScope, "principle_scope"))
    position: Mapped[int] = mapped_column(Integer)
    archived_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
