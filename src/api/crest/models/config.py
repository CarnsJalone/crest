"""Tables derived from the config directory. The files are the source of truth; these rows are
their synced copy.

Swells, breaks and principles are upserted by their stable slug and *archived* (never deleted) when
they leave the files, so historical events keep resolving. The links between them and the greetings
are stored per config_version, so the setup you saw on any past day can be reconstructed.
"""

from datetime import datetime
from typing import Any

from sqlalchemy import JSON, Boolean, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from crest.models.base import Base, UTCDateTime, str_enum, utcnow
from crest.models.enums import BreakType, ConfigSource, PrincipleScope

SLUG = String(64)


class ConfigVersion(Base):
    __tablename__ = "config_version"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    sha256: Mapped[str] = mapped_column(String(64), unique=True)
    source: Mapped[ConfigSource] = mapped_column(str_enum(ConfigSource, "config_source"))
    loaded_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    # The live version is the one activated most recently (re-loading an old one re-activates it).
    activated_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, index=True)


class Profile(Base):
    """Single row (id = 1)."""

    __tablename__ = "profile"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, default=1)
    name: Mapped[str] = mapped_column(String(64))
    timezone: Mapped[str] = mapped_column(String(64))
    check_back_minutes: Mapped[int] = mapped_column(Integer)


class Greeting(Base):
    __tablename__ = "greeting"
    __table_args__ = (UniqueConstraint("config_version_id", "position"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    config_version_id: Mapped[int] = mapped_column(
        ForeignKey("config_version.id", ondelete="CASCADE"), index=True
    )
    position: Mapped[int] = mapped_column(Integer)
    text: Mapped[str] = mapped_column(String(200))


class Swell(Base):
    """What is making the wave rise."""

    __tablename__ = "swell"

    id: Mapped[str] = mapped_column(SLUG, primary_key=True)
    name: Mapped[str] = mapped_column(String(200))
    description: Mapped[str | None] = mapped_column(Text)
    icon: Mapped[str | None] = mapped_column(String(64))
    intensity_enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    position: Mapped[int] = mapped_column(Integer)
    archived_at: Mapped[datetime | None] = mapped_column(UTCDateTime)


class Break(Base):
    """One thing that helps a rising wave. Table is `brk`: `break` is an SQL reserved word."""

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
    # The type's own fields: `{"steps": [{"text", "seconds"}], "minutes": 3}`.
    settings: Mapped[dict[str, Any] | None] = mapped_column(JSON)
    position: Mapped[int] = mapped_column(Integer)
    archived_at: Mapped[datetime | None] = mapped_column(UTCDateTime)

    @property
    def steps(self) -> list[dict[str, Any]]:
        return list((self.settings or {}).get("steps") or [])

    @property
    def minutes(self) -> int | None:
        return (self.settings or {}).get("minutes")


class Principle(Base):
    __tablename__ = "principle"

    id: Mapped[str] = mapped_column(SLUG, primary_key=True)
    name: Mapped[str] = mapped_column(String(200))
    description: Mapped[str | None] = mapped_column(Text)
    scope: Mapped[PrincipleScope] = mapped_column(str_enum(PrincipleScope, "principle_scope"))
    position: Mapped[int] = mapped_column(Integer)
    archived_at: Mapped[datetime | None] = mapped_column(UTCDateTime)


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


class ConfigItem(Base):
    """An item made in the app (Shape) rather than a config file; `data` is the YAML document."""

    __tablename__ = "config_item"

    kind: Mapped[str] = mapped_column(String(16), primary_key=True)  # crest|swell|break|principle
    id: Mapped[str] = mapped_column(SLUG, primary_key=True)
    position: Mapped[int] = mapped_column(Integer, default=0)
    data: Mapped[dict[str, Any]] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, onupdate=utcnow)
