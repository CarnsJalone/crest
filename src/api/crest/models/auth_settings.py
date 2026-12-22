"""The `AuthSettings` table."""

from sqlalchemy import Boolean, Integer
from sqlalchemy.orm import Mapped, mapped_column

from crest.models.base import Base


class AuthSettings(Base):
    """Single row (id = 1)."""

    __tablename__ = "auth_settings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, default=1)
    local_login: Mapped[bool] = mapped_column(Boolean, default=True, server_default="1")
