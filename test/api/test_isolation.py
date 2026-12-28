"""Two people share one crest and never see each other's journal."""

# ruff: noqa: F811  (fixtures imported from other test modules)

from collections.abc import Iterator
from datetime import date

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from api.conftest import FakeClock, SignedInClient, make_user
from api.report_helpers import ago, wave
from api.test_integrations import CFG, Calls, net  # noqa: F401  (the `net` fixture)
from api.test_push import Pushes, pushes  # noqa: F401  (the `pushes` fixture)
from crest.auth.passwords import Hasher
from crest.main import create_app
from crest.models.enums.session_entry import SessionEntry
from crest.models.user import User
from crest.schemas.integrations import IntegrationCreate
from crest.schemas.push import PushKeys, PushSubscribeIn
from crest.schemas.sessions.session_start import SessionStart
from crest.schemas.sessions.session_update import SessionUpdate
from crest.services.integrations import IntegrationService
from crest.services.notify import Dispatcher
from crest.services.push import PushService
from crest.services.sessions import SessionService
from crest.services.users import UserService
from crest.settings import Settings

V1 = "/api/v1"
SUB = {
    "endpoint": "https://push.example.net/a",
    "keys": {"p256dh": "pk", "auth": "au"},
}


@pytest.fixture
def pair(settings: Settings, clock: FakeClock) -> Iterator[tuple[TestClient, TestClient]]:
    """Sam (admin) and Jo (member), each in their own browser, on one running app."""
    app = create_app(settings)
    app.state.clock = clock
    with SignedInClient(app) as sam:
        yield sam, make_user(sam, "jo")


def a_wave(c: TestClient) -> str:
    sid = c.post(f"{V1}/sessions", json={"entry": "craving"}).json()["id"]
    c.patch(f"{V1}/sessions/{sid}", json={"swell_id": "bored", "intensity_start": 6})
    return sid


def test_a_wave_made_by_one_is_not_found_by_the_other(pair) -> None:
    sam, jo = pair
    sid = a_wave(sam)
    bid = "short-walk"
    for method, path, body in (
        ("GET", f"/sessions/{sid}", None),
        ("PATCH", f"/sessions/{sid}", {"intensity_end": 3}),
        ("POST", f"/sessions/{sid}/events", {"type": "break_viewed", "break_id": bid}),
        ("POST", f"/sessions/{sid}/breaks/{bid}/start", {}),
        ("POST", f"/sessions/{sid}/breaks/active/extend", {"minutes": 3}),
        ("POST", f"/sessions/{sid}/breaks/active/finish", {}),
        ("POST", f"/sessions/{sid}/still-riding", {}),
        ("POST", f"/sessions/{sid}/capsize", {}),
        ("POST", f"/sessions/{sid}/breaks/active/swap", {}),
        ("POST", f"/sessions/{sid}/slip", {}),
    ):
        r = jo.request(method, V1 + path, json=body)
        assert r.status_code == 404, (method, path, r.status_code, r.text)
        assert r.json()["code"] == "not_found"
    assert sam.get(f"{V1}/sessions/{sid}").status_code == 200  # still Sam's, untouched
    assert sam.get(f"{V1}/sessions/{sid}").json()["intensity_end"] is None


def test_lists_and_open_waves_are_each_persons_own(pair) -> None:
    sam, jo = pair
    a = a_wave(sam)
    b = a_wave(jo)  # Jo starting a wave must not abandon Sam's
    assert sam.get(f"{V1}/sessions/open").json()["session"]["id"] == a
    assert jo.get(f"{V1}/sessions/open").json()["session"]["id"] == b
    assert [s["id"] for s in sam.get(f"{V1}/sessions").json()["items"]] == [a]
    assert [s["id"] for s in jo.get(f"{V1}/sessions").json()["items"]] == [b]
    assert sam.get(f"{V1}/sessions/{a}").json()["outcome"] is None


def test_check_backs_belong_to_the_wave_owner(pair) -> None:
    sam, jo = pair
    a_wave(sam)
    [cb] = sam.get(f"{V1}/check-backs/pending").json()
    assert jo.get(f"{V1}/check-backs/pending").json() == []
    assert jo.post(f"{V1}/check-backs/{cb['id']}/seen").status_code == 404
    assert jo.post(f"{V1}/check-backs/{cb['id']}/snooze", json={"minutes": 5}).status_code == 404
    assert sam.post(f"{V1}/check-backs/{cb['id']}/seen").status_code == 200


def test_stats_count_only_your_own_waves(pair) -> None:
    sam, jo = pair
    for _ in range(2):
        sid = a_wave(sam)
        sam.post(f"{V1}/sessions/{sid}/slip", json={})
    assert sam.get(f"{V1}/stats/summary").json()["slips_total"] == 2
    assert jo.get(f"{V1}/stats/summary").json()["slips_total"] == 0
    assert jo.get(f"{V1}/stats/summary").json()["cravings_total"] == 0
    assert jo.get(f"{V1}/stats/swells").json()["items"] == []
    assert jo.get(f"{V1}/stats/breaks").json()["items"] == []


def test_notification_services_are_private(pair, net: Calls) -> None:
    sam, jo = pair
    made = sam.post(
        f"{V1}/integrations", json={"kind": "apprise", "name": "Phone", "config": CFG}
    ).json()
    assert jo.get(f"{V1}/integrations").json() == []
    for method, path in (
        ("GET", f"/integrations/{made['id']}"),
        ("PATCH", f"/integrations/{made['id']}"),
        ("DELETE", f"/integrations/{made['id']}"),
        ("POST", f"/integrations/{made['id']}/test"),
    ):
        assert jo.request(method, V1 + path, json={}).status_code == 404, (method, path)
    assert [i["id"] for i in sam.get(f"{V1}/integrations").json()] == [made["id"]]
    assert net.posts == []  # Jo's test button sent nothing to Sam's service


def test_push_devices_are_private_and_move_when_resubscribed(pair, pushes: Pushes) -> None:
    sam, jo = pair
    sub = sam.post(f"{V1}/push/subscriptions", json=SUB).json()
    assert jo.get(f"{V1}/push/subscriptions").json() == []
    assert jo.delete(f"{V1}/push/subscriptions/{sub['id']}").status_code == 404
    assert jo.post(f"{V1}/push/subscriptions/{sub['id']}/test").status_code == 404
    assert pushes.sent == []
    # The same browser subscribing as Jo is now Jo's, and no longer Sam's.
    jo.post(f"{V1}/push/subscriptions", json=SUB)
    assert len(jo.get(f"{V1}/push/subscriptions").json()) == 1
    assert sam.get(f"{V1}/push/subscriptions").json() == []


def test_the_greeting_uses_your_own_name(pair) -> None:
    sam, jo = pair
    jo.patch(f"{V1}/auth/me", json={"display_name": "Jo Park"})
    assert sam.get(f"{V1}/auth/me").json()["display_name"] == "Sam"
    texts = {sam.get(f"{V1}/greeting").json()["text"] for _ in range(20)}
    assert not any("Jo" in t for t in texts)


# ---- days follow each person's own clock ------------------------------------------------------


def test_days_are_bucketed_in_each_persons_timezone(pair, clock: FakeClock) -> None:
    sam, jo = pair
    jo.patch(f"{V1}/auth/me", json={"timezone": "Pacific/Auckland"})  # UTC+13 in March
    clock.advance(hours=11)  # Mon 23:00 UTC = Tue 12:00 in Auckland
    for c in (sam, jo):
        a_wave(c)
    sam_day = sam.get(f"{V1}/stats/heatmap", params={"from": "2026-03-02", "to": "2026-03-03"})
    jo_day = jo.get(f"{V1}/stats/heatmap", params={"from": "2026-03-02", "to": "2026-03-03"})
    on = lambda r, d: next(x for x in r.json()["days"] if x["date"] == d)["cravings"]  # noqa: E731
    assert (on(sam_day, "2026-03-02"), on(sam_day, "2026-03-03")) == (1, 0)
    assert (on(jo_day, "2026-03-02"), on(jo_day, "2026-03-03")) == (0, 1)
    assert date(2026, 3, 2).weekday() == 0


# ---- the worker sends each person only their own ----------------------------------------------


def test_a_check_back_goes_only_to_its_owners_targets(
    db: Session,
    clock: FakeClock,
    net: Calls,
    pushes: Pushes,
) -> None:
    hasher = Hasher(fast=True)
    users = UserService(db, clock, hasher)
    sam = users.create("sam", password=None)
    jo = users.create("jo", password=None)
    for user, name in ((sam, "Sam's phone"), (jo, "Jo's phone")):
        IntegrationService(db, clock, user_id=user.id).create(
            IntegrationCreate(kind="apprise", name=name, config=CFG | {"tag": user.username})
        )
        PushService(db, clock, subject="mailto:a@example.org", user_id=user.id).subscribe(
            PushSubscribeIn(
                endpoint=f"https://push.example.net/{user.username}",
                keys=PushKeys(p256dh="pk", auth="au"),
            )
        )
    sessions = SessionService(db, clock, user_id=sam.id)
    sid = sessions.start(SessionStart(entry=SessionEntry.CRAVING)).id
    sessions.update(sid, SessionUpdate(swell_id="bored"))
    clock.advance(minutes=21)
    assert (
        Dispatcher(db, clock, grace_seconds=20, vapid_subject="mailto:a@example.org").dispatch_due()
        == 1
    )
    assert [p[1].get("tag") for p in net.posts] == ["sam"]
    assert [s["endpoint"] for s in pushes.sent] == ["https://push.example.net/sam"]


def test_a_disabled_owner_is_not_notified(db: Session, clock: FakeClock, net: Calls) -> None:
    users = UserService(db, clock, Hasher(fast=True))
    sam = users.create("sam", password=None)
    IntegrationService(db, clock, user_id=sam.id).create(
        IntegrationCreate(kind="apprise", name="Phone", config=CFG)
    )
    sessions = SessionService(db, clock, user_id=sam.id)
    sessions.start(SessionStart(entry=SessionEntry.CRAVING))
    users.update(sam.id, disabled=True)
    clock.advance(minutes=21)
    assert Dispatcher(db, clock, grace_seconds=20).dispatch_due() == 0
    assert net.posts == []


def test_a_wave_with_no_owner_yet_is_not_sent_anywhere(
    db: Session,
    clock: FakeClock,
    net: Calls,
) -> None:
    from crest.models.base import utcnow
    from crest.models.enums.check_back_reason import CheckBackReason
    from crest.models.urge_session import UrgeSession
    from crest.repositories.config import ConfigRepo
    from crest.services.check_backs import CheckBackService

    version = ConfigRepo(db).current_version_id()
    assert version is not None
    old = UrgeSession(entry=SessionEntry.CRAVING, config_version_id=version, started_at=utcnow())
    db.add(old)
    db.flush()
    CheckBackService(db, clock, user_id=None).ask_later(
        old, CheckBackReason.WAVE_OPEN, clock(), clock()
    )
    db.commit()
    clock.advance(minutes=1)
    assert Dispatcher(db, clock, grace_seconds=0).dispatch_due() == 0
    assert net.posts == []


def test_plans_are_each_persons_own(pair) -> None:
    sam, jo = pair
    plan = sam.put(f"{V1}/plans/next", json={"hour": 21}).json()
    assert jo.get(f"{V1}/plans/next").json() is None
    for action in ("seen", "calm", "start"):
        assert jo.post(f"{V1}/plans/{plan['id']}/{action}").status_code == 404
    jo.delete(f"{V1}/plans/next")
    jo.put(f"{V1}/plans/next", json={"hour": 7})  # Jo's plan must not cancel Sam's
    assert sam.get(f"{V1}/plans/next").json()["id"] == plan["id"]


def test_report_choices_over_http_are_each_persons_own(pair) -> None:
    sam, jo = pair
    r = sam.patch(f"{V1}/reports/settings", json={"first_break_id": "hunger-check"})
    assert r.status_code == 200 and r.json()["first_break_id"] == "hunger-check"
    assert jo.get(f"{V1}/reports/settings").json()["first_break_id"] is None
    assert jo.get(f"{V1}/swells/bored").json()["breaks"][0]["id"] == "short-walk"
    assert sam.get(f"{V1}/swells/bored").json()["breaks"][0]["id"] == "hunger-check"
    sam.patch(f"{V1}/reports/settings", json={"show_days_since_slip": True})
    assert sam.get(f"{V1}/reports/settings").json()["first_break_id"] == "hunger-check"
    sam.patch(f"{V1}/reports/settings", json={"first_break_id": None})
    assert sam.get(f"{V1}/reports/settings").json()["first_break_id"] is None
    assert sam.patch(f"{V1}/reports/settings", json={"first_break_id": "x"}).status_code == 422
    for tab in ("overview", "days", "helps", "patterns"):
        assert sam.get(f"{V1}/reports/{tab}").status_code == 200


def test_each_persons_comparison_is_made_of_their_own_waves(pair, settings: Settings) -> None:
    sam, jo = pair
    from crest.db import make_engine, make_session_factory

    engine = make_engine(settings)
    with make_session_factory(engine)() as db:
        # Sam's waves start at 5 both months; Jo's go from 8 to 4.
        for name, before, lately in (("sam", 5, 5), ("jo", 8, 4)):
            who = db.scalars(select(User).where(User.username == name)).one()
            for minute in range(8):
                wave(db, who, ago(35, 8, minute), start=before)
                wave(db, who, ago(5, 8, minute), start=lately)
    engine.dispose()
    said = [c.get(f"{V1}/reports/overview").json()["comparison"] for c in (sam, jo)]
    assert [(c["kind"], c["from"], c["to"]) for c in said] == [
        ("steady", {"avg": 5, "n": 8}, {"avg": 5, "n": 8}),
        ("smaller", {"avg": 8, "n": 8}, {"avg": 4, "n": 8}),
    ]


def test_reports_count_only_your_own_waves(pair) -> None:
    sam, jo = pair
    sid = sam.post(f"{V1}/sessions", json={"entry": "craving"}).json()["id"]
    sam.patch(f"{V1}/sessions/{sid}", json={"outcome": "rode_it_out"})
    assert sam.get(f"{V1}/reports/overview").json()["ridden_total"] == 1
    assert jo.get(f"{V1}/reports/overview").json()["ridden_total"] == 0
    assert jo.get(f"{V1}/reports/patterns").json()["total"] == 0
