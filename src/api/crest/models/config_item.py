"""The `ConfigItem` table."""

from datetime import datetime
from typing import Any

from sqlalchemy import JSON, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from crest.models.base import SLUG, Base, UTCDateTime, utcnow


class ConfigItem(Base):
    """An item made in the app (Shape) rather than a config file; `data` is the YAML document."""

    __tablename__ = "config_item"

    kind: Mapped[str] = mapped_column(String(16), primary_key=True)  # crest|swell|break|principle
    id: Mapped[str] = mapped_column(SLUG, primary_key=True)
    position: Mapped[int] = mapped_column(Integer, default=0)
    data: Mapped[dict[str, Any]] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, onupdate=utcnow)
