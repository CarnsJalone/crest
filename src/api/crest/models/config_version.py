"""The `ConfigVersion` table."""

from datetime import datetime

from sqlalchemy import Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from crest.models.base import Base, UTCDateTime, str_enum, utcnow
from crest.models.enums.config_source import ConfigSource


class ConfigVersion(Base):
    __tablename__ = "config_version"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    sha256: Mapped[str] = mapped_column(String(64), unique=True)
    source: Mapped[ConfigSource] = mapped_column(str_enum(ConfigSource, "config_source"))
    loaded_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    # The live version is the one activated most recently (re-loading an old one re-activates it).
    activated_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, index=True)
