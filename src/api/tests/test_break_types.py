from datetime import timedelta
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from crest.config.sync import sync_config
from crest.config.validator import ConfigValidationError, validate_dir, validate_payload
from crest.models.break_ import Break
from crest.models.enums.break_result import BreakResult
from crest.models.enums.break_type import BreakType
from crest.models.enums.session_entry import SessionEntry
from crest.models.session_event import SessionEvent
from crest.schemas.sessions.break_finish_in import BreakFinishIn
from crest.schemas.sessions.session_start import SessionStart
from crest.schemas.sessions.session_update import SessionUpdate
from crest.services.breaks import BreakService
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
    assert break_errors(config_dir, walk, lambda d: d.update(done_label=""))
    assert break_errors(config_dir, walk, lambda d: d.update(start_label="x" * 41))
    assert break_errors(config_dir, box, lambda d: d.update(minutes=0))


def test_minutes_and_labels_are_allowed_on_every_type(config_dir: Path) -> None:
    box = config_dir / "breaks/60.box-breathing.break.yaml"
    patch(box, lambda d: d.update(minutes=7, start_label="Go", done_label="All done"))
    walk = config_dir / "breaks/10.short-walk.break.yaml"
    patch(walk, lambda d: d.update(done_label="I'm back"))
    loaded = validate_dir(config_dir)
    by_id = {b.id: b for b in loaded.bundle.breaks}
    assert (by_id["box-breathing"].minutes, by_id["box-breathing"].done_label) == (7, "All done")


def test_break_minutes_bounds(config_dir: Path) -> None:
    patch(config_dir / "crest.yaml", lambda d: d.update(break_minutes=0))
    with pytest.raises(ConfigValidationError):
        validate_dir(config_dir)
    patch(config_dir / "crest.yaml", lambda d: d.update(break_minutes=61))
    with pytest.raises(ConfigValidationError):
        validate_dir(config_dir)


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
    walk = db.get(Break, "short-walk")
    assert walk is not None and walk.type is BreakType.BACKGROUND_TASK and walk.minutes == 3
    assert (walk.start_label, walk.done_label) == ("Head out", "I'm back")
    box = db.get(Break, "box-breathing")
    assert box is not None and next(s["text"] for s in box.steps).startswith("Breathe in")
    plain = db.get(Break, "cold-water")
    assert plain is not None and plain.type is BreakType.GUIDED_INSTRUCTIONS and plain.steps == []


def test_a_break_without_minutes_uses_the_global_default(config_dir: Path, db: Session) -> None:
    patch(config_dir / "breaks/10.short-walk.break.yaml", lambda d: d.pop("minutes"))
    patch(config_dir / "crest.yaml", lambda d: d.update(break_minutes=7))
    sync_config(db, validate_dir(config_dir))
    db.commit()
    row = db.get(Break, "short-walk")
    assert row is not None and row.minutes is None  # not baked into the row
    cfg = ConfigService(db)
    assert cfg.break_("short-walk").chosen.minutes == 7
    assert cfg.break_("call-a-friend").chosen.minutes == 4  # its own override wins
    patch(config_dir / "crest.yaml", lambda d: d.update(break_minutes=9))
    sync_config(db, validate_dir(config_dir))
    db.commit()
    assert cfg.break_("short-walk").chosen.minutes == 9


def test_labels_fall_back_to_the_type_defaults(db: Session) -> None:
    cfg = ConfigService(db)
    walk = cfg.break_("short-walk").chosen
    assert (walk.start_label, walk.done_label) == ("Head out", "I'm back")
    plain = cfg.break_("cold-water").chosen  # nothing set: the type's own texts
    assert (plain.start_label, plain.done_label) == ("Start", "Done")
    timed = cfg.break_("tidy-one-thing").chosen
    assert (timed.start_label, timed.done_label) == ("Start", "Done")
    friend = cfg.break_("call-a-friend").chosen
    assert (friend.start_label, friend.done_label) == ("Open my messages", "I sent the text")


def test_break_detail_carries_the_type(db: Session, clock: FakeClock) -> None:
    cfg = ConfigService(db, clock)
    assert cfg.break_("short-walk").chosen.type is BreakType.BACKGROUND_TASK
    assert cfg.break_("short-walk").chosen.minutes == 3
    assert len(cfg.break_("box-breathing").chosen.steps) == 4
    assert cfg.break_("box-breathing").chosen.minutes == 2


# ---- starting and finishing ----------------------------------------------------------------


@pytest.fixture
def sessions(db: Session, clock: FakeClock) -> SessionService:
    return SessionService(db, clock)


@pytest.fixture
def breaks(db: Session, clock: FakeClock) -> BreakService:
    return BreakService(db, clock)


def ride(sessions: SessionService, swell: str = "bored") -> str:
    sid = sessions.start(SessionStart(entry=SessionEntry.CRAVING)).id
    sessions.update(sid, SessionUpdate(swell_id=swell))
    return sid


def offered(db: Session, swell: str, type_: BreakType) -> str:
    cfg = ConfigService(db)
    return next(b.id for b in cfg.swell(swell).breaks if b.type is type_)


def test_every_break_is_timed(
    sessions: SessionService, breaks: BreakService, db: Session, clock: FakeClock
) -> None:
    sid = ride(sessions)
    run = breaks.start(sid, offered(db, "bored", BreakType.BACKGROUND_TASK))
    assert run.ends_at == clock() + timedelta(minutes=3)
    assert events(db, sid)[-1] == "break_started"
    breaks.finish(sid, BreakFinishIn())
    guided = offered(db, "bored", BreakType.GUIDED_INSTRUCTIONS)
    assert breaks.start(sid, guided).ends_at > clock()


def test_a_break_with_its_own_minutes_uses_them(
    sessions: SessionService, breaks: BreakService, clock: FakeClock
) -> None:
    sid = ride(sessions)
    run = breaks.start(sid, "call-a-friend")
    assert run.ends_at == clock() + timedelta(minutes=4)


def test_finishing_records_the_result_and_frees_the_wave(
    sessions: SessionService, breaks: BreakService, db: Session
) -> None:
    sid = ride(sessions)
    brk = offered(db, "bored", BreakType.GUIDED_INSTRUCTIONS)
    breaks.start(sid, brk)
    breaks.finish(sid, BreakFinishIn(result=BreakResult.STOPPED))
    assert events(db, sid)[-2:] == ["break_started", "break_finished"]
    last = db.scalars(
        select(SessionEvent).where(SessionEvent.session_id == sid).order_by(SessionEvent.id)
    ).all()[-1]
    assert last.payload == {"result": "stopped"} and last.break_id == brk
    assert sessions.get(sid).active_break is None
    breaks.start(sid, brk)  # free again


def test_a_break_must_be_on_the_swell_and_the_session_open(
    sessions: SessionService, breaks: BreakService, db: Session
) -> None:
    sid = sessions.start(SessionStart(entry=SessionEntry.CRAVING)).id
    with pytest.raises(Invalid):  # no swell chosen yet
        breaks.start(sid, "cold-water")
    sessions.update(sid, SessionUpdate(swell_id="bored"))
    with pytest.raises(Invalid):
        breaks.start(sid, "not-a-break")
    with pytest.raises(NotFound):
        breaks.start("missing", "cold-water")
    sessions.update(sid, SessionUpdate(outcome="rode_it_out"))  # type: ignore[arg-type]
    with pytest.raises(SessionClosed):
        breaks.start(sid, offered(db, "bored", BreakType.GUIDED_INSTRUCTIONS))


# ---- over HTTP -----------------------------------------------------------------------------


def test_http_start_and_finish(client: TestClient) -> None:  # noqa: F811
    sid = client.post(f"{V1}/sessions", json={"entry": "craving"}).json()["id"]
    client.patch(f"{V1}/sessions/{sid}", json={"swell_id": "bored"})
    breaks = client.get(f"{V1}/swells/bored").json()["breaks"]
    timed = next(b for b in breaks if b["type"] == "background-task")
    assert timed["done_label"] == "I'm back" and timed["minutes"] == 3
    r = client.post(f"{V1}/sessions/{sid}/breaks/{timed['id']}/start")
    assert r.status_code == 201 and r.json()["ends_at"] is not None
    assert client.get(f"{V1}/sessions/{sid}").json()["active_break"]["break_id"] == timed["id"]
    r = client.post(f"{V1}/sessions/{sid}/breaks/active/finish", json={"result": "done"})
    assert r.status_code == 204
    again = client.post(f"{V1}/sessions/{sid}/breaks/active/finish", json={"result": "done"})
    assert again.status_code == 409 and again.json()["code"] == "no_active_break"
    bad = client.post(f"{V1}/sessions/{sid}/breaks/active/finish", json={"result": "meh"})
    assert bad.status_code == 422
    nope = client.post(f"{V1}/sessions/{sid}/breaks/nope/start")
    assert nope.status_code == 422 and nope.json()["code"] == "invalid"
