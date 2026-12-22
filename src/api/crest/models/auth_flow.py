"""The `AuthFlow` table: an OIDC sign-in that has started and not finished."""

from datetime import datetime

from sqlalchemy import ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column

from crest.models.base import Base, UTCDateTime, utcnow


class AuthFlow(Base):
    """Single use. Deleted when the callback arrives, whatever the outcome, or when it expires."""

    __tablename__ = "auth_flow"

    state: Mapped[str] = mapped_column(String(64), primary_key=True)
    provider_id: Mapped[str] = mapped_column(ForeignKey("integration.id", ondelete="CASCADE"))
    nonce: Mapped[str] = mapped_column(String(64))
    code_verifier: Mapped[str] = mapped_column(String(128))
    next_path: Mapped[str] = mapped_column(String(500), default="/")
    # Set when a signed-in account connects a provider (rather than signing in with it).
    link_user_id: Mapped[str | None] = mapped_column(
        ForeignKey("user_account.id", ondelete="CASCADE")
    )
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    expires_at: Mapped[datetime] = mapped_column(UTCDateTime, index=True)
