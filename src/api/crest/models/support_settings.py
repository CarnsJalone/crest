"""The `SupportSettings` table."""

from sqlalchemy import Boolean, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column

from crest.models.base import Base


class SupportSettings(Base):
    """One person's Support settings. No row means all defaults; reading never writes one."""

    __tablename__ = "support_settings"

    user_id: Mapped[str] = mapped_column(
        ForeignKey("user_account.id", ondelete="CASCADE"), primary_key=True
    )
    reach_out_enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    prepopulate: Mapped[bool] = mapped_column(Boolean, default=False)
    message: Mapped[str | None] = mapped_column(String(300))  # None = the default text
