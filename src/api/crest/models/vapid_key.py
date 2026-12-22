"""The `VapidKey` table."""

from datetime import datetime

from sqlalchemy import Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from crest.models.base import Base, UTCDateTime, utcnow


class VapidKey(Base):
    """One row: the key pair that signs our pushes. Generated on first use, never returned."""

    __tablename__ = "vapid_key"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    private_pem: Mapped[str] = mapped_column(Text)
    public_b64url: Mapped[str] = mapped_column(String(128))
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
