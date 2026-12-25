"""One person's trusted contacts and Support settings."""

from sqlalchemy import select
from sqlalchemy.orm import Session

from crest.models.support_settings import SupportSettings
from crest.models.trusted_contact import TrustedContact


class SupportRepo:
    def __init__(self, session: Session, user_id: str):
        self.s, self.user_id = session, user_id

    def settings(self) -> SupportSettings | None:
        return self.s.get(SupportSettings, self.user_id)

    def contacts(self) -> list[TrustedContact]:
        return list(
            self.s.scalars(
                select(TrustedContact)
                .where(TrustedContact.user_id == self.user_id)
                .order_by(TrustedContact.created_at, TrustedContact.id)
            )
        )

    def contact(self, contact_id: str) -> TrustedContact | None:
        row = self.s.get(TrustedContact, contact_id)
        return row if row is not None and row.user_id == self.user_id else None
