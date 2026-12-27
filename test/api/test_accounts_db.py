"""Deleting a user takes only their rows."""

import pytest
from sqlalchemy.orm import Session, sessionmaker

from crest.models.auth_session import AuthSession
from crest.models.base import utcnow
from crest.models.config_version import ConfigVersion
from crest.models.enums.auth_method import AuthMethod
from crest.models.enums.config_source import ConfigSource
from crest.models.enums.session_entry import SessionEntry
from crest.models.enums.user_role import UserRole
from crest.models.integration import Integration
from crest.models.push_subscription import PushSubscription
from crest.models.urge_session import UrgeSession
from crest.models.user import User
from crest.models.user_identity import UserIdentity

pytestmark = pytest.mark.empty_db


def _user(name: str) -> User:
    return User(
        username=name, display_name=name, role=UserRole.MEMBER, timezone="UTC", disabled=False
    )


def test_deleting_a_user_deletes_only_their_rows(factory: sessionmaker[Session]) -> None:
    with factory() as s:
        v = ConfigVersion(sha256="0" * 64, source=ConfigSource.FILE)
        s.add(v)
        a, b = _user("a"), _user("b")
        s.add_all([a, b])
        s.flush()
        provider = Integration(category="auth", kind="oidc", name="p", config={})
        s.add(provider)
        s.flush()
        for u in (a, b):
            s.add(UrgeSession(entry=SessionEntry.CRAVING, config_version_id=v.id, user_id=u.id))
            s.add(
                Integration(
                    category="notifications", kind="apprise", name="n", config={}, user_id=u.id
                )
            )
            s.add(
                PushSubscription(
                    user_id=u.id, endpoint=f"https://{u.username}", p256dh="k", auth="a", label="l"
                )
            )
            s.add(
                UserIdentity(
                    user_id=u.id, provider_id=provider.id, subject=u.username, issuer="https://i"
                )
            )
            s.add(
                AuthSession(
                    token_hash=u.username,
                    user_id=u.id,
                    method=AuthMethod.PASSWORD,
                    label="x",
                    expires_at=utcnow(),
                )
            )
        s.commit()
        s.delete(a)
        s.commit()
        for model in (UrgeSession, PushSubscription, UserIdentity, AuthSession):
            assert [r.user_id for r in s.query(model).all()] == [b.id]
        owners = [i.user_id for i in s.query(Integration).filter_by(category="notifications")]
        assert owners == [b.id]
        assert s.query(Integration).filter_by(category="auth").count() == 1
