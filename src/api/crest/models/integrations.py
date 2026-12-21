"""Integrations (notification services and, later, sign-in) and what was sent through them.

Config holds secrets (a service URL can embed a token). It lives in the database, never in the
config directory, and the API never hands a secret back once it is saved.
"""

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import JSON, Boolean, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from crest.models.base import Base, UTCDateTime, utcnow


class Integration(Base):
    __tablename__ = "integration"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    category: Mapped[str] = mapped_column(String(32))  # notifications | (later) auth
    kind: Mapped[str] = mapped_column(String(32))  # apprise | (later) ntfy, oidc
    name: Mapped[str] = mapped_column(String(100))
    enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    config: Mapped[dict[str, Any]] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, onupdate=utcnow)
    last_test_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    last_error: Mapped[str | None] = mapped_column(String(300))


class NotificationDelivery(Base):
    """One attempt to tell someone about a check-back. Never holds the message text."""

    __tablename__ = "notification_delivery"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    check_back_id: Mapped[str] = mapped_column(
        ForeignKey("check_back.id", ondelete="CASCADE"), index=True
    )
    channel: Mapped[str] = mapped_column(String(32))  # the integration kind, or `web-push`
    target_id: Mapped[str] = mapped_column(String(64))  # the integration or subscription id
    ts: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    ok: Mapped[bool] = mapped_column(Boolean)
    status_code: Mapped[int | None] = mapped_column(Integer)
    error: Mapped[str | None] = mapped_column(String(300))
