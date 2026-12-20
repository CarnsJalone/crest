from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from api.crest import models as m
from api.crest.config.sync import sync_config
from api.crest.config.validator import validate_dir
from api.crest.models.enums import EventTypeCode, PrincipleScope
from api.tests.conftest import patch


def links(db: Session, version_id: int, swell: str) -> list[str]:
    q = (
        select(m.SwellBreak.break_id)
        .where(m.SwellBreak.config_version_id == version_id, m.SwellBreak.swell_id == swell)
        .order_by(m.SwellBreak.position)
    )
    return list(db.scalars(q))


def test_sync_fills_tables(db: Session) -> None:
    assert db.scalar(select(m.Profile.name)) == "Friend"
    swell = db.get(m.Swell, "caught-off-guard")
    assert swell is not None and swell.intensity_enabled is False
    assert db.get(m.Swell, "bored").intensity_enabled is True  # type: ignore[union-attr]
    assert db.get(m.Principle, "urges-pass").scope is PrincipleScope.GLOBAL  # type: ignore[union-attr]
    assert db.get(m.Break, "hunger-check") is not None
    assert {t.code for t in db.scalars(select(m.EventType))} == {c.value for c in EventTypeCode}


def test_sync_is_idempotent(db: Session, config_dir: Path) -> None:
    first = sync_config(db, validate_dir(config_dir))
    again = sync_config(db, validate_dir(config_dir))
    assert not first.created and not again.created  # the fixture already synced this exact config
    assert first.config_version_id == again.config_version_id
    assert db.scalar(select(m.ConfigVersion.id).limit(1)) is not None
    assert len(db.scalars(select(m.Greeting)).all()) == 3


def test_change_makes_a_new_version_and_keeps_history(db: Session, config_dir: Path) -> None:
    old = sync_config(db, validate_dir(config_dir)).config_version_id
    patch(
        config_dir / "swells/10.bored.swell.yaml",
        lambda d: d.update(breaks=[{"id": "cold-water"}, {"id": "short-walk"}]),
    )
    new = sync_config(db, validate_dir(config_dir))
    assert new.created and new.config_version_id != old
    assert links(db, new.config_version_id, "bored") == ["cold-water", "short-walk"]
    assert links(db, old, "bored") == [
        "short-walk",
        "call-a-friend",
        "tidy-one-thing",
        "hunger-check",
    ]


def test_removed_items_are_archived_then_revived(db: Session, config_dir: Path) -> None:
    (config_dir / "swells/40.caught-off-guard.swell.yaml").unlink()
    (config_dir / "breaks/80.name-five-things.break.yaml").unlink()
    result = sync_config(db, validate_dir(config_dir))
    assert result.archived == {"swells": 1, "breaks": 1, "principles": 0}
    db.expire_all()
    assert db.get(m.Swell, "caught-off-guard").archived_at is not None  # type: ignore[union-attr]
    from api.tests.conftest import EXAMPLE

    sync_config(db, validate_dir(EXAMPLE))
    db.expire_all()
    assert db.get(m.Swell, "caught-off-guard").archived_at is None  # type: ignore[union-attr]
    assert db.get(m.Break, "name-five-things").archived_at is None  # type: ignore[union-attr]


def test_profile_and_order_follow_the_files(db: Session, config_dir: Path) -> None:
    patch(
        config_dir / "crest.yaml",
        lambda d: d["profile"].update(name="Sam", timezone="Europe/Paris"),
    )
    (config_dir / "swells/10.bored.swell.yaml").rename(config_dir / "swells/99.bored.swell.yaml")
    sync_config(db, validate_dir(config_dir))
    db.expire_all()
    profile = db.get(m.Profile, 1)
    assert profile is not None and (profile.name, profile.timezone) == ("Sam", "Europe/Paris")
    order = [s.id for s in db.scalars(select(m.Swell).order_by(m.Swell.position))]
    assert order[-1] == "bored"
