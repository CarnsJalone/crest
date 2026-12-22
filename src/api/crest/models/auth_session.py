"""The `AuthSession` table: one signed-in browser."""

from datetime import datetime

from sqlalchemy import ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from crest.models.base import Base, UTCDateTime, new_uuid, str_enum, utcnow
from crest.models.enums.auth_method import AuthMethod


class AuthSession(Base):
    """The cookie holds a random token; only its SHA-256 is stored here."""

    __tablename__ = "auth_session"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    user_id: Mapped[str] = mapped_column(
        ForeignKey("user_account.id", ondelete="CASCADE"), index=True
    )
    method: Mapped[AuthMethod] = mapped_column(str_enum(AuthMethod, "auth_method"))
    provider_id: Mapped[str | None] = mapped_column(
        ForeignKey("integration.id", ondelete="SET NULL")
    )
    # Kept only when the provider asks to sign out of it too (the `id_token_hint`).
    id_token: Mapped[str | None] = mapped_column(Text)
    label: Mapped[str] = mapped_column(String(100))  # "Firefox on Android"; never the raw header
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    last_seen_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    expires_at: Mapped[datetime] = mapped_column(UTCDateTime, index=True)
