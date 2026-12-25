"""Support: the people someone can text, and whether reaching out is offered as a break.

Nothing here goes into events, logs, notifications, exports or stats.
"""

import re
import threading
from collections.abc import Callable
from datetime import datetime

from sqlalchemy.orm import Session

from crest.models.base import utcnow
from crest.models.support_settings import SupportSettings
from crest.models.trusted_contact import TrustedContact
from crest.repositories.support import SupportRepo
from crest.schemas.support.contact_in import ContactIn
from crest.schemas.support.contact_out import ContactOut
from crest.schemas.support.contact_update import ContactUpdate
from crest.schemas.support.support_out import SupportOut
from crest.schemas.support.support_update import SupportUpdate
from crest.services.errors import ContactLimit, Invalid, NotFound

MAX_CONTACTS = 3
MAX_MESSAGE = 300
MAX_PHONE = 32
DEFAULT_MESSAGE = "I'm riding out a wave right now. Could you text me back when you get a minute?"
# Digits and the usual punctuation; `+` may only come first.
PHONE = re.compile(r"^\+?[0-9 ()\-.]+$")


# One instance only, so a process lock is enough to make "read, then write" safe across the
# request threads: two first writes cannot both insert, and two adds cannot pass the limit.
_WRITES = threading.Lock()


def clean_name(raw: str) -> str:
    name = raw.strip()
    if not 1 <= len(name) <= 64:
        raise Invalid("name: use 1 to 64 characters")
    return name


def clean_phone(raw: str) -> str:
    phone = raw.strip()
    digits = sum(c.isdigit() for c in phone)
    if len(phone) > MAX_PHONE or not PHONE.match(phone) or not 7 <= digits <= 15:
        raise Invalid("phone: use 7 to 15 digits, spaces and + - ( ) . only")
    return phone


class SupportService:
    def __init__(self, db: Session, now: Callable[[], datetime] = utcnow, *, user_id: str):
        self.s, self.now, self.user_id = db, now, user_id
        self.repo = SupportRepo(db, user_id)

    def get(self) -> SupportOut:
        row = self.repo.settings()
        return SupportOut(
            reach_out_enabled=bool(row and row.reach_out_enabled),
            prepopulate=bool(row and row.prepopulate),
            message=(row.message if row else None) or DEFAULT_MESSAGE,
            contacts=[ContactOut.model_validate(c) for c in self.repo.contacts()],
            max_contacts=MAX_CONTACTS,
        )

    def update(self, data: SupportUpdate) -> SupportOut:
        message: str | None = None
        if data.message is not None:
            message = data.message.strip()
            if len(message) > MAX_MESSAGE:
                raise Invalid(f"message: use at most {MAX_MESSAGE} characters")
        with _WRITES:
            row = self.repo.settings()
            if row is None:
                row = SupportSettings(
                    user_id=self.user_id, reach_out_enabled=False, prepopulate=False
                )
                self.s.add(row)
            if data.reach_out_enabled is not None:
                row.reach_out_enabled = data.reach_out_enabled
            if data.prepopulate is not None:
                row.prepopulate = data.prepopulate
            if message is not None:  # blank, or the default itself, means "the default"
                row.message = None if message in ("", DEFAULT_MESSAGE) else message
            self.s.commit()
        return self.get()

    def add(self, data: ContactIn) -> ContactOut:
        name, phone = clean_name(data.name), clean_phone(data.phone)
        with _WRITES:
            if len(self.repo.contacts()) >= MAX_CONTACTS:
                raise ContactLimit(f"at most {MAX_CONTACTS} contacts")
            row = TrustedContact(
                user_id=self.user_id, name=name, phone=phone, created_at=self.now()
            )
            self.s.add(row)
            self.s.commit()
        return ContactOut.model_validate(row)

    def _contact(self, contact_id: str) -> TrustedContact:
        row = self.repo.contact(contact_id)
        if row is None:
            raise NotFound(f"contact {contact_id!r} not found")
        return row

    def change(self, contact_id: str, data: ContactUpdate) -> ContactOut:
        name = None if data.name is None else clean_name(data.name)
        phone = None if data.phone is None else clean_phone(data.phone)
        with _WRITES:
            row = self._contact(contact_id)
            row.name, row.phone = name or row.name, phone or row.phone
            self.s.commit()
        return ContactOut.model_validate(row)

    def remove(self, contact_id: str) -> None:
        with _WRITES:
            self.s.delete(self._contact(contact_id))
            self.s.commit()
