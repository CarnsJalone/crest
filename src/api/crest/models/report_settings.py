"""The `ReportSettings` table."""

from sqlalchemy import Boolean, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column

from crest.models.base import SLUG, Base


class ReportSettings(Base):
    """One person's choices on the Reports pages. No row means all defaults; reading never
    writes one."""

    __tablename__ = "report_settings"

    user_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("user_account.id", ondelete="CASCADE"), primary_key=True
    )
    show_days_since_slip: Mapped[bool] = mapped_column(Boolean, default=False)
    # The break this person wants at the top of any swell's list that offers it.
    first_break_id: Mapped[str | None] = mapped_column(SLUG, ForeignKey("brk.id"))
