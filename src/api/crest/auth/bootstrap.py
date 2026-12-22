"""Startup helpers for sign-in: the first admin from the environment."""

import logging
from collections.abc import Callable
from datetime import datetime

from sqlalchemy.orm import Session, sessionmaker

from crest.auth.passwords import Hasher
from crest.db import session_scope
from crest.models.base import utcnow
from crest.services.users import UserService
from crest.settings import Settings

log = logging.getLogger("crest.auth")


def bootstrap_admin(
    settings: Settings,
    factory: sessionmaker[Session],
    hasher: Hasher,
    now: Callable[[], datetime] = utcnow,
) -> bool:
    """Make the first admin from CREST_ADMIN_USERNAME / CREST_ADMIN_PASSWORD, only while there are
    no accounts at all. Returns whether it made one. A bad username or password raises, so the
    server refuses to start with a clear reason rather than silently asking for setup."""
    if not (settings.admin_username and settings.admin_password):
        return False
    with session_scope(factory) as db:
        users = UserService(db, now, hasher)
        if not users.setup_required():
            return False
        user = users.create_first_admin(settings.admin_username, settings.admin_password)
        log.info("made the first admin account %r from the environment", user.username)
        return True
