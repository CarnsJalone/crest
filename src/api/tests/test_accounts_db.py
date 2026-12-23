"""The accounts migration keeps old data, and deleting a user takes only their rows."""

import pytest
from alembic import command
from sqlalchemy import Engine, text
from sqlalchemy.orm import Session, sessionmaker

from crest.migrate import alembic_config, upgrade_to_head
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


def test_upgrade_keeps_existing_rows_unowned(engine: Engine) -> None:
    cfg = alembic_config()
    with engine.begin() as conn:
        cfg.attributes["connection"] = conn
        command.upgrade(cfg, "b41f7d2a9c03")
    with engine.begin() as conn:
        conn.execute(
            text(
                "INSERT INTO config_version (sha256, source, loaded_at, activated_at) "
                "VALUES ('x', 'file', '2026-01-01', '2026-01-01')"
            )
        )
        conn.execute(
            text(
                "INSERT INTO session (id, started_at, entry, config_version_id, is_test) "
                "VALUES ('s1', '2026-01-01', 'craving', 1, 0)"
            )
        )
        conn.execute(
            text(
                "INSERT INTO integration (id, category, kind, name, enabled, config, created_at, "
                "updated_at) VALUES ('i1', 'notifications', 'apprise', 'n', 1, '{}', "
                "'2026-01-01', '2026-01-01')"
            )
        )
        conn.execute(
            text(
                "INSERT INTO push_subscription (id, endpoint, p256dh, auth, label, created_at, "
                "failures) VALUES ('p1', 'https://e', 'k', 'a', 'l', '2026-01-01', 0)"
            )
        )
    upgrade_to_head(engine)
    with engine.connect() as conn:
        for table, row in (("session", "s1"), ("integration", "i1"), ("push_subscription", "p1")):
            owner = conn.execute(text(f"SELECT user_id FROM {table} WHERE id = :i"), {"i": row})
            assert owner.scalar_one() is None
        assert conn.execute(text("SELECT origin FROM integration")).scalar_one() == "app"
        assert conn.execute(text("SELECT local_login FROM auth_settings")).scalar_one() == 1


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
