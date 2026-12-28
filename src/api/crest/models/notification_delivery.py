"""The `NotificationDelivery` table."""

from datetime import datetime

from sqlalchemy import Boolean, CheckConstraint, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from crest.models.base import Base, UTCDateTime, utcnow


class NotificationDelivery(Base):
    """One attempt to tell someone about a check-back or a plan. Never holds the message text."""

    __tablename__ = "notification_delivery"
    __table_args__ = (
        CheckConstraint("(check_back_id IS NULL) != (plan_id IS NULL)", name="one_subject"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    check_back_id: Mapped[str | None] = mapped_column(
        ForeignKey("check_back.id", ondelete="CASCADE"), index=True
    )
    plan_id: Mapped[str | None] = mapped_column(
        ForeignKey("wave_plan.id", ondelete="CASCADE"), index=True
    )
    channel: Mapped[str] = mapped_column(String(32))  # the integration kind, or `web-push`
    target_id: Mapped[str] = mapped_column(String(64))  # the integration or subscription id
    ts: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    ok: Mapped[bool] = mapped_column(Boolean)
    status_code: Mapped[int | None] = mapped_column(Integer)
    error: Mapped[str | None] = mapped_column(String(300))
