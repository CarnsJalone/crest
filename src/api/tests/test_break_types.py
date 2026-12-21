from datetime import timedelta
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from crest import models as m
from crest.config.sync import sync_config
from crest.config.validator import ConfigValidationError, validate_dir, validate_payload
from crest.models.enums import BreakResult, BreakType, SessionEntry
from crest.schemas.sessions import BreakFinishIn, SessionStart, SessionUpdate
from crest.services.config import ConfigService
from crest.services.errors import Invalid, NotFound, SessionClosed
from crest.services.sessions import SessionService
from tests.conftest import FakeClock, patch
from tests.test_api import V1, client  # noqa: F401  (the `client` fixture)
from tests.test_services_sessions import events


def break_errors(root: Path, break_id: str, fn) -> list[str]:  # type: ignore[no-untyped-def]
    patch(root / f"breaks/{break_id}", fn)
    with pytest.raises(ConfigValidationError) as e:
        validate_dir(root)
    return [str(i) for i in e.value.issues]


# ---- the config contract -------------------------------------------------------------------


def test_a_break_without_a_type_is_guided_instructions() -> None:
    loaded = validate_dir(Path(__file__).parent.parent / "examples/config")
    plain = next(b for b in loaded.bundle.breaks if b.id == "cold-water")
    assert plain.type is BreakType.GUIDED_INSTRUCTIONS and plain.steps == []
    types = {b.type for b in loaded.bundle.breaks}
    assert types == {BreakType.GUIDED_INSTRUCTIONS, BreakType.BACKGROUND_TASK}


def test_type_specific_fields_must_fit_the_type(config_dir: Path) -> None:
    walk = "10.short-walk.break.yaml"
    assert any(
        "steps only apply" in e
        for e in break_errors(config_dir, walk, lambda d: d.update(steps=[{"text": "x"}]))
    )
    assert any(
        "minutes only applies" in e
        for e in break_errors(
            config_dir, "60.box-breathing.break.yaml", lambda d: d.update(minutes=3)
        )
    )


def test_unknown_and_unavailable_types_are_refused(config_dir: Path) -> None:
    walk = "10.short-walk.break.yaml"
    assert break_errors(config_dir, walk, lambda d: d.update(type="teleport"))
    assert any(
        "not available yet" in e
        for e in break_errors(config_dir, walk, lambda d: d.update(type="game"))
    )


def test_step_and_timer_limits(config_dir: Path) -> None:
    box = "60.box-breathing.break.yaml"
    assert break_errors(config_dir, box, lambda d: d.update(steps=[{"text": ""}]))
    assert break_errors(config_dir, box, lambda d: d.update(steps=[{"text": "x", "seconds": 0}]))
    assert break_errors(config_dir, box, lambda d: d.update(steps=[{"text": "x"}] * 21))
    walk = "10.short-walk.break.yaml"
    assert break_errors(config_dir, walk, lambda d: d.update(minutes=61))


def test_payload_validation_reports_type_errors_with_pointers() -> None:
    bundle, issues = validate_payload(
        {
            "crest": {"profile": {"name": "A"}, "greetings": ["Hi"]},
            "swells": [],
            "breaks": [{"id": "b", "name": "B", "type": "game"}],
            "principles": [],
        },
        require_swell=False,
    )
    assert bundle is None and any(i.where.startswith("/breaks/0") for i in issues)


# ---- sync and read -------------------------------------------------------------------------


def test_sync_stores_type_and_settings(db: Session) -> None:
    walk = db.get(m.Break, "short-walk")
    assert walk is not None and walk.type is BreakType.BACKGROUND_TASK and walk.minutes == 3
    box = db.get(m.Break, "box-breathing")
    assert box is not None and next(s["text"] for s in box.steps).startswith("Breathe in")
    plain = db.get(m.Break, "cold-water")
    assert plain is not None and plain.type is BreakType.GUIDED_INSTRUCTIONS and plain.steps == []


def test_a_background_break_without_minutes_gets_the_default(config_dir: Path, db: Session) -> None:
    patch(config_dir / "breaks/10.short-walk.break.yaml", lambda d: d.pop("minutes"))
    sync_config(db, validate_dir(config_dir))
    db.commit()
    assert db.get(m.Break, "short-walk").minutes == 3  # type: ignore[union-attr]


def test_break_detail_carries_the_type(db: Session, clock: FakeClock) -> None:
    cfg = ConfigService(db, clock)
    assert cfg.break_("short-walk").chosen.type is BreakType.BACKGROUND_TASK
    assert cfg.break_("short-walk").chosen.minutes == 3
    assert len(cfg.break_("box-breathing").chosen.steps) == 4


# ---- starting and finishing ----------------------------------------------------------------


@pytest.fixture
def sessions(db: Session, clock: FakeClock) -> SessionService:
    return SessionService(db, clock)


def ride(sessions: SessionService, swell: str = "bored") -> str:
    sid = sessions.start(SessionStart(entry=SessionEntry.CRAVING)).id
    sessions.update(sid, SessionUpdate(swell_id=swell))
    return sid


def offered(db: Session, swell: str, type_: BreakType) -> str:
    cfg = ConfigService(db)
    return next(b.id for b in cfg.swell(swell).breaks if b.type is type_)


def test_a_timed_break_reports_when_it_ends(
    sessions: SessionService, db: Session, clock: FakeClock
) -> None:
    sid = ride(sessions)
    started = sessions.start_break(sid, offered(db, "bored", BreakType.BACKGROUND_TASK))
    assert started.type is BreakType.BACKGROUND_TASK
    assert started.ends_at == clock() + timedelta(minutes=3)
    assert events(db, sid)[-1] == "break_started"


def test_a_guided_break_is_untimed(sessions: SessionService, db: Session) -> None:
    sid = ride(sessions)
    started = sessions.start_break(sid, offered(db, "bored", BreakType.GUIDED_INSTRUCTIONS))
    assert started.ends_at is None


def test_finishing_records_the_result(sessions: SessionService, db: Session) -> None:
    sid = ride(sessions)
    brk = offered(db, "bored", BreakType.GUIDED_INSTRUCTIONS)
    sessions.start_break(sid, brk)
    sessions.finish_break(sid, brk, BreakFinishIn(result=BreakResult.SKIPPED))
    assert events(db, sid)[-2:] == ["break_started", "break_finished"]
    last = db.scalars(
        select(m.SessionEvent).where(m.SessionEvent.session_id == sid).order_by(m.SessionEvent.id)
    ).all()[-1]
    assert last.payload == {"result": "skipped"} and last.break_id == brk


def test_a_break_must_be_on_the_swell_and_the_session_open(
    sessions: SessionService, db: Session
) -> None:
    sid = sessions.start(SessionStart(entry=SessionEntry.CRAVING)).id
    with pytest.raises(Invalid):  # no swell chosen yet
        sessions.start_break(sid, "cold-water")
    sessions.update(sid, SessionUpdate(swell_id="bored"))
    with pytest.raises(Invalid):
        sessions.start_break(sid, "not-a-break")
    with pytest.raises(NotFound):
        sessions.start_break("missing", "cold-water")
    sessions.update(sid, SessionUpdate(outcome="rode_it_out"))  # type: ignore[arg-type]
    with pytest.raises(SessionClosed):
        sessions.start_break(sid, offered(db, "bored", BreakType.GUIDED_INSTRUCTIONS))


# ---- over HTTP -----------------------------------------------------------------------------


def test_http_start_and_finish(client: TestClient) -> None:  # noqa: F811
    sid = client.post(f"{V1}/sessions", json={"entry": "craving"}).json()["id"]
    client.patch(f"{V1}/sessions/{sid}", json={"swell_id": "bored"})
    breaks = client.get(f"{V1}/swells/bored").json()["breaks"]
    timed = next(b for b in breaks if b["type"] == "background-task")
    r = client.post(f"{V1}/sessions/{sid}/breaks/{timed['id']}/start")
    assert r.status_code == 201 and r.json()["ends_at"] is not None
    r = client.post(f"{V1}/sessions/{sid}/breaks/{timed['id']}/finish", json={"result": "done"})
    assert r.status_code == 204
    bad = client.post(f"{V1}/sessions/{sid}/breaks/{timed['id']}/finish", json={"result": "meh"})
    assert bad.status_code == 422
    nope = client.post(f"{V1}/sessions/{sid}/breaks/nope/start")
    assert nope.status_code == 422 and nope.json()["code"] == "invalid"
