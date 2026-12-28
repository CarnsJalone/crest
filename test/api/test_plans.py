"""Planned check-ins: the hour, the replace and expiry rules, answering, and sending."""

# ruff: noqa: F811  (fixtures imported from other test modules)

import random
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from zoneinfo import ZoneInfo

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from api.conftest import FakeClock, SignedInClient, make_user
from api.report_helpers import user
from api.test_integrations import CFG, Calls, net  # noqa: F401  (the `net` fixture)
from api.test_services_sessions import events
from crest.main import create_app
from crest.models.break_run import BreakRun
from crest.models.enums.break_pick import BreakPick
from crest.models.enums.break_result import BreakResult
from crest.models.enums.check_back_status import CheckBackStatus
from crest.models.enums.session_entry import SessionEntry
from crest.models.enums.session_outcome import SessionOutcome
from crest.models.notification_delivery import NotificationDelivery
from crest.models.session_event import SessionEvent
from crest.models.urge_session import UrgeSession
from crest.models.user import User
from crest.models.wave_plan import WavePlan
from crest.schemas.integrations import IntegrationCreate
from crest.schemas.plans.plan_in import PlanIn
from crest.schemas.sessions.break_finish_in import BreakFinishIn
from crest.schemas.sessions.session_start import SessionStart
from crest.schemas.sessions.session_update import SessionUpdate
from crest.schemas.sessions.still_riding_in import StillRidingIn
from crest.services.breaks import BreakService
from crest.services.errors import Conflict, Invalid, NotFound
from crest.services.integrations import IntegrationService
from crest.services.notify import Dispatcher
from crest.services.plans import PlanService, next_due
from crest.services.sessions import SessionService
from crest.settings import Settings

V1 = "/api/v1"
NEW_YORK = ZoneInfo("America/New_York")


@pytest.fixture
def who(db: Session) -> User:
    return user(db)


@pytest.fixture
def plans(db: Session, clock: FakeClock, who: User) -> PlanService:
    return PlanService(db, clock, random.Random(1), user=who)


def rows(db: Session) -> list[WavePlan]:
    db.expire_all()
    return list(db.scalars(select(WavePlan).order_by(WavePlan.created_at, WavePlan.id)))


def runs(db: Session, sid: str) -> list[BreakRun]:
    db.expire_all()
    return list(db.scalars(select(BreakRun).where(BreakRun.session_id == sid)))


# ---- when --------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("now", "hour", "due"),
    [
        ("2026-03-02 12:00", 21, "2026-03-02 21:00"),
        ("2026-03-02 21:00", 21, "2026-03-03 21:00"),  # the hour has begun: the next one
        ("2026-03-02 12:00", 7, "2026-03-03 07:00"),
    ],
)
def test_the_next_time_the_hour_comes_round(now: str, hour: int, due: str) -> None:
    def at(text: str) -> datetime:
        return datetime.fromisoformat(text).replace(tzinfo=UTC)

    assert next_due(hour, at(now), ZoneInfo("UTC")) == at(due)


def test_a_time_the_clocks_skip_is_the_first_moment_after() -> None:
    # 2:00 does not happen on 2026-03-08 in New York: clocks go from 1:59 to 3:00.
    now = datetime(2026, 3, 8, 5, 30, tzinfo=UTC)  # 00:30 local
    due = next_due(2, now, NEW_YORK)
    assert due == datetime(2026, 3, 8, 7, 0, tzinfo=UTC)
    assert due.astimezone(NEW_YORK).hour == 3


def test_a_time_that_happens_twice_is_the_first_one() -> None:
    # 1:00 happens twice on 2026-11-01 in New York (EDT, then EST).
    before = datetime(2026, 11, 1, 4, 30, tzinfo=UTC)  # 00:30 EDT
    assert next_due(1, before, NEW_YORK) == datetime(2026, 11, 1, 5, 0, tzinfo=UTC)
    between = datetime(2026, 11, 1, 5, 30, tzinfo=UTC)  # 1:30 EDT: the first 1:00 has gone
    assert next_due(1, between, NEW_YORK) == datetime(2026, 11, 2, 6, 0, tzinfo=UTC)


# ---- keeping one -------------------------------------------------------------------------------


def test_a_new_plan_replaces_the_pending_one(plans: PlanService, db: Session) -> None:
    plans.put(PlanIn(hour=21, break_id="cold-water"))
    out = plans.put(PlanIn(hour=17))
    assert (out.hour, out.when, out.break_) == (17, "today", None)
    assert sorted(p.status for p in rows(db)) == sorted(
        [CheckBackStatus.CANCELLED, CheckBackStatus.PENDING]
    )
    current = plans.current()
    assert current is not None and current.id == out.id
    plans.cancel()
    plans.cancel()  # nothing left: still fine
    assert plans.current() is None


def test_the_plan_names_its_break(plans: PlanService) -> None:
    out = plans.put(PlanIn(hour=21, break_id="cold-water"))
    assert out.break_ is not None and out.break_.id == "cold-water" and out.break_.name


def test_a_break_you_cannot_start_is_refused(plans: PlanService) -> None:
    with pytest.raises(Invalid):
        plans.put(PlanIn(hour=21, break_id="nope"))


def test_a_plan_expires_four_hours_after_it_was_due(
    plans: PlanService, clock: FakeClock, db: Session
) -> None:
    plan = plans.put(PlanIn(hour=13))  # an hour from now
    clock.advance(hours=5)
    assert plans.current() is not None
    clock.advance(seconds=1)
    assert plans.current() is None
    with pytest.raises(Conflict):
        plans.start(plan.id)
    assert [p.status for p in rows(db)] == [CheckBackStatus.CANCELLED]
    assert db.scalars(select(UrgeSession)).all() == []


def test_someone_elses_plan_is_not_found(db: Session, clock: FakeClock, plans: PlanService) -> None:
    from crest.services.users import UserService

    plan = plans.put(PlanIn(hour=21))
    other = PlanService(db, clock, user=UserService(db).create("jo", password=None))
    assert other.current() is None
    for call in (other.seen, other.calm, other.start):
        with pytest.raises(NotFound):
            call(plan.id)


def test_calm_answers_it_and_records_nothing(plans: PlanService, db: Session) -> None:
    plan = plans.put(PlanIn(hour=21))
    plans.calm(plan.id)
    plans.calm(plan.id)
    assert plans.current() is None
    assert [p.status for p in rows(db)] == [CheckBackStatus.RESOLVED]
    assert db.scalars(select(UrgeSession)).all() == []
    assert db.scalars(select(SessionEvent)).all() == []
    with pytest.raises(Conflict):
        plans.start(plan.id)


# ---- starting ----------------------------------------------------------------------------------


@pytest.fixture
def sessions(db: Session, clock: FakeClock, who: User) -> SessionService:
    return SessionService(db, clock, random.Random(1), user_id=who.id)


@pytest.fixture
def breaks(db: Session, clock: FakeClock, who: User) -> BreakService:
    return BreakService(db, clock, random.Random(1), user_id=who.id)


def test_starting_makes_a_wave_with_the_planned_break(
    plans: PlanService, db: Session, clock: FakeClock
) -> None:
    plan = plans.put(PlanIn(hour=21, break_id="cold-water"))
    out = plans.start(plan.id)
    assert out.entry is SessionEntry.CRAVING and out.swell_id is None
    run = out.active_break
    assert run is not None
    assert (run.break_id, run.pick, run.intensity_before, run.can_swap) == (
        "cold-water",
        BreakPick.PLANNED,
        None,
        False,
    )
    assert events(db, out.id) == ["break_started"]
    started = db.scalars(select(SessionEvent)).one()
    assert started.payload is not None and started.payload["pick"] == "planned"
    assert [p.status for p in rows(db)] == [CheckBackStatus.RESOLVED]
    with pytest.raises(Conflict):
        plans.start(plan.id)
    assert len(db.scalars(select(UrgeSession)).all()) == 1


def test_without_a_break_only_the_wave_starts(plans: PlanService) -> None:
    out = plans.start(plans.put(PlanIn(hour=21)).id)
    assert out.active_break is None and out.break_runs == [] and out.outcome is None


def test_it_uses_the_open_wave(plans: PlanService, sessions: SessionService) -> None:
    sid = sessions.start(SessionStart(entry=SessionEntry.CRAVING, intensity_start=6)).id
    out = plans.start(plans.put(PlanIn(hour=21, break_id="cold-water")).id)
    assert out.id == sid and out.active_break is not None
    assert out.active_break.intensity_before is None


def test_a_running_break_is_left_alone(
    plans: PlanService, sessions: SessionService, db: Session
) -> None:
    sid = sessions.capsize(None).id
    was = runs(db, sid)[0].break_id
    other = "cold-water" if was != "cold-water" else "short-walk"
    out = plans.start(plans.put(PlanIn(hour=21, break_id=other)).id)
    assert out.id == sid and [r.break_id for r in runs(db, sid)] == [was]


def test_a_break_that_left_the_library_is_not_started(plans: PlanService, db: Session) -> None:
    plan = plans.put(PlanIn(hour=21, break_id="cold-water"))
    row = db.get(WavePlan, plan.id)
    assert row is not None
    from crest.models.break_ import Break

    db.add(Break(id="gone", name="Gone", position=99))
    db.flush()
    row.break_id = "gone"
    db.commit()
    current = plans.current()
    assert current is not None and current.break_ is None
    out = plans.start(plan.id)
    assert out.break_runs == [] and out.outcome is None


def test_a_planned_run_asks_after_like_a_capsize_one(
    plans: PlanService,
    sessions: SessionService,
    breaks: BreakService,
    db: Session,
) -> None:
    sid = plans.start(plans.put(PlanIn(hour=21, break_id="cold-water")).id).id
    with pytest.raises(Invalid):
        breaks.swap(sid)
    breaks.finish(sid, BreakFinishIn())
    # `/after`: the swell and both ratings, then the outcome.
    out = sessions.update(
        sid, SessionUpdate(swell_id="stressed", intensity_before=8, intensity_end=3)
    )
    [run] = out.break_runs
    assert (run.swell_id, run.intensity_before, run.intensity_after) == ("stressed", 8, 3)
    assert out.intensity_start == 8


def test_still_riding_after_a_planned_break(
    plans: PlanService, sessions: SessionService, breaks: BreakService
) -> None:
    sid = plans.start(plans.put(PlanIn(hour=21, break_id="cold-water")).id).id
    breaks.finish(sid, BreakFinishIn())
    out = sessions.still_riding(sid, StillRidingIn(intensity=6, intensity_before=8))
    assert out.outcome is None and out.break_runs[0].intensity_after == 6


def test_capsizing_replaces_a_planned_break(
    plans: PlanService, sessions: SessionService, db: Session
) -> None:
    sid = plans.start(plans.put(PlanIn(hour=21, break_id="cold-water")).id).id
    sessions.capsize(sid)
    first, second = sorted(runs(db, sid), key=lambda r: r.position)
    assert first.result is BreakResult.STOPPED
    assert (second.pick, second.finished_at) == (BreakPick.CAPSIZE, None)


def test_a_planned_slip_is_recorded_as_any_other(
    plans: PlanService, sessions: SessionService
) -> None:
    from crest.schemas.sessions.slip_in import SlipIn

    sid = plans.start(plans.put(PlanIn(hour=21, break_id="cold-water")).id).id
    assert sessions.slip(sid, SlipIn()).outcome is SessionOutcome.SLIPPED


# ---- sending -----------------------------------------------------------------------------------


@pytest.fixture
def world(db: Session, clock: FakeClock, net: Calls, plans: PlanService, who: User):
    IntegrationService(db, clock, user_id=who.id).create(
        IntegrationCreate(kind="apprise", name="One", config=CFG)
    )
    disp = Dispatcher(db, clock, grace_seconds=20, public_url="https://crest.example.org/")
    plan = plans.put(PlanIn(hour=21, break_id="cold-water"))  # nine hours from now
    return db, clock, net, plans, plan, disp


def test_a_due_plan_is_sent_once_in_generic_words(world) -> None:
    db, clock, net, _, plan, disp = world
    clock.advance(hours=9, seconds=5)
    assert disp.dispatch_due() == 0  # inside the grace period
    clock.advance(seconds=30)
    assert disp.dispatch_due() == 1
    assert disp.dispatch_due() == 0
    [(_, payload)] = net.posts
    assert payload["title"] == "crest" and payload["body"].startswith("How's the water?")
    assert "cold" not in str(payload).lower() and "plan" not in str(payload).lower()
    [sent] = db.scalars(select(NotificationDelivery))
    assert (sent.plan_id, sent.check_back_id, sent.ok) == (plan.id, None, True)


def test_a_seen_plan_is_not_sent(world) -> None:
    _, clock, net, plans, plan, disp = world
    clock.advance(hours=9)
    plans.seen(plan.id)
    plans.seen(plan.id)
    clock.advance(minutes=1)
    assert disp.dispatch_due() == 0 and net.posts == []


def test_a_stale_plan_stays_for_the_app_until_it_expires(world) -> None:
    db, clock, net, plans, _, disp = world
    clock.advance(hours=9, minutes=31)
    assert disp.dispatch_due() == 0 and net.posts == []
    assert plans.current() is not None
    clock.advance(hours=4)
    assert disp.dispatch_due() == 0
    assert [p.status for p in rows(db)] == [CheckBackStatus.CANCELLED]


def test_a_disabled_owner_hears_nothing(world, who: User) -> None:
    db, clock, net, _, _, disp = world
    who.disabled = True
    db.commit()
    clock.advance(hours=9, minutes=1)
    assert disp.dispatch_due() == 0 and net.posts == []


# ---- over HTTP, and the account going ------------------------------------------------------------


@pytest.fixture
def pair(settings: Settings, clock: FakeClock) -> Iterator[tuple[TestClient, TestClient]]:
    app = create_app(settings)
    app.state.clock, app.state.rng = clock, random.Random(1)
    with SignedInClient(app) as sam:
        yield sam, make_user(sam, "jo")


def test_the_plan_routes(pair, clock: FakeClock) -> None:
    sam, jo = pair
    assert sam.get(f"{V1}/plans/next").json() is None
    assert sam.delete(f"{V1}/plans/next").status_code == 204
    r = sam.put(f"{V1}/plans/next", json={"hour": 21, "break_id": "cold-water"})
    assert r.status_code == 200, r.text
    plan = r.json()
    assert plan["break"]["id"] == "cold-water" and plan["when"] == "today"
    assert datetime.fromisoformat(plan["due_at"]) - clock() == timedelta(hours=9)
    assert sam.put(f"{V1}/plans/next", json={"hour": 24}).status_code == 422
    assert jo.get(f"{V1}/plans/next").json() is None
    for action in ("seen", "calm", "start"):
        assert jo.post(f"{V1}/plans/{plan['id']}/{action}").status_code == 404
    assert sam.post(f"{V1}/plans/{plan['id']}/seen").status_code == 204
    started = sam.post(f"{V1}/plans/{plan['id']}/start")
    assert started.status_code == 201
    assert started.json()["active_break"]["pick"] == "planned"
    again = sam.post(f"{V1}/plans/{plan['id']}/start")
    assert again.status_code == 409 and again.json()["code"] == "conflict"
    # Nothing about plans reaches the history but the wave itself.
    [item] = sam.get(f"{V1}/sessions").json()["items"]
    assert "plan" not in str(item)


def test_deleting_an_account_takes_its_plans_and_choices(pair, settings: Settings) -> None:
    sam, jo = pair
    jo.put(f"{V1}/plans/next", json={"hour": 21})
    jo.patch(f"{V1}/reports/settings", json={"first_break_id": "hunger-check"})
    who = next(u for u in sam.get(f"{V1}/users").json() if u["username"] == "jo")
    assert sam.delete(f"{V1}/users/{who['id']}").status_code == 204
    from crest.db import make_engine, make_session_factory
    from crest.models.report_settings import ReportSettings

    engine = make_engine(settings)
    with make_session_factory(engine)() as db:
        assert db.scalars(select(WavePlan)).all() == []
        assert db.scalars(select(ReportSettings)).all() == []
    engine.dispose()


def test_no_plan_is_sent_while_a_wave_is_open(world, who: User) -> None:
    db, clock, _, plans, _, disp = world
    sessions = SessionService(db, clock, user_id=who.id)
    sessions.start(SessionStart(entry=SessionEntry.CRAVING, is_test=True))  # a test wave: ignored
    sid = sessions.start(SessionStart(entry=SessionEntry.CRAVING)).id
    clock.advance(hours=9, minutes=1)
    disp.dispatch_due()  # the wave's own check-back, if one is due
    assert not [d for d in db.scalars(select(NotificationDelivery)) if d.plan_id]
    assert [p.status for p in rows(db)] == [CheckBackStatus.PENDING]
    assert rows(db)[0].dispatched_at is None
    assert plans.current() is not None
    # The wave ends inside the window: it can still go.
    sessions.update(sid, SessionUpdate(outcome=SessionOutcome.RODE_IT_OUT))
    assert disp.dispatch_due() == 1
    assert rows(db)[0].dispatched_at is not None


def test_a_test_wave_does_not_hold_a_plan_back(world, who: User) -> None:
    db, clock, _, _, _, disp = world
    SessionService(db, clock, user_id=who.id).start(
        SessionStart(entry=SessionEntry.CRAVING, is_test=True)
    )
    clock.advance(hours=9, minutes=1)
    disp.dispatch_due()
    assert rows(db)[0].dispatched_at is not None
