from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from crest.integrations.base import REDACTED, IntegrationError
from crest.models.check_back import CheckBack
from crest.models.enums.check_back_status import CheckBackStatus
from crest.models.enums.session_entry import SessionEntry
from crest.models.notification_delivery import NotificationDelivery
from crest.schemas.sessions.session_start import SessionStart
from crest.schemas.sessions.session_update import SessionUpdate
from crest.services.notify import Dispatcher
from crest.services.sessions import SessionService
from tests.conftest import FakeClock, owner_of
from tests.test_api import V1, client  # noqa: F401  (the `client` fixture)

URL = "http://apprise.test:8000"
CFG = {"base_url": URL, "key": "mykey", "password": "hunter2"}


class Calls:
    """Stands in for the network: records posts and can fail on demand."""

    def __init__(self) -> None:
        self.posts: list[tuple[str, dict[str, Any]]] = []
        self.fail: Exception | None = None
        self.fail_first = 0  # fail this many calls, then succeed
        self.status = 200

    def __call__(self, url: str, payload: dict[str, Any], **kw: Any) -> int:
        self.posts.append((url, payload))
        if self.fail_first > 0:
            self.fail_first -= 1
            raise IntegrationError("down")
        if self.fail:
            raise self.fail
        return self.status


@pytest.fixture
def net(monkeypatch: pytest.MonkeyPatch) -> Calls:
    calls = Calls()
    monkeypatch.setattr("crest.integrations.http.post_json", calls)
    monkeypatch.setattr("crest.integrations.apprise.http.post_json", calls)
    return calls


def make(client: TestClient, **over: Any) -> dict[str, Any]:  # noqa: F811
    body = {"kind": "apprise", "name": "Phone", "config": CFG} | over
    r = client.post(f"{V1}/integrations", json=body)
    assert r.status_code == 201, r.text
    return r.json()


def test_the_catalog_lists_apprise_with_its_secrets(client: TestClient) -> None:  # noqa: F811
    [kind] = client.get(f"{V1}/integrations/catalog").json()
    assert (kind["kind"], kind["category"]) == ("apprise", "notifications")
    assert set(kind["secrets"]) == {"key", "urls", "password"}
    assert "base_url" in kind["config_schema"]["properties"]


def test_secrets_are_never_returned_and_are_kept_on_update(client: TestClient) -> None:  # noqa: F811
    made = make(client)
    assert made["config"]["key"] == REDACTED and made["config"]["password"] == REDACTED
    assert "hunter2" not in client.get(f"{V1}/integrations").text
    r = client.patch(
        f"{V1}/integrations/{made['id']}",
        json={"config": {**CFG, "key": REDACTED, "password": REDACTED, "tag": "phone"}},
    )
    assert r.status_code == 200 and r.json()["config"]["tag"] == "phone"


@pytest.mark.parametrize(
    "config",
    [
        {"base_url": URL},  # neither key nor urls
        {"base_url": URL, "key": "a", "urls": ["json://x"]},  # both
        {"base_url": "ftp://nope", "key": "a"},
        {"base_url": URL, "key": "bad key!"},
    ],
)
def test_bad_apprise_settings_are_rejected(client: TestClient, config: dict) -> None:  # noqa: F811
    r = client.post(f"{V1}/integrations", json={"kind": "apprise", "name": "x", "config": config})
    assert r.status_code == 422


def test_an_unknown_kind_is_rejected(client: TestClient) -> None:  # noqa: F811
    r = client.post(
        f"{V1}/integrations", json={"kind": "carrier-pigeon", "name": "x", "config": {}}
    )
    assert r.status_code == 422


def test_test_reports_ok_and_failure_as_results(client: TestClient, net: Calls) -> None:  # noqa: F811
    made = make(client)
    assert client.post(f"{V1}/integrations/{made['id']}/test").json() == {"ok": True, "error": None}
    assert net.posts and net.posts[0][0].startswith(URL)
    net.fail = IntegrationError("could not reach the server")
    r = client.post(f"{V1}/integrations/{made['id']}/test")
    assert r.status_code == 200 and r.json()["ok"] is False
    assert client.get(f"{V1}/integrations/{made['id']}").json()["last_error"]


def test_delete_and_missing(client: TestClient) -> None:  # noqa: F811
    made = make(client)
    assert client.delete(f"{V1}/integrations/{made['id']}").status_code == 204
    assert client.get(f"{V1}/integrations/{made['id']}").status_code == 404


# ---- the dispatcher ---------------------------------------------------------------------------


@pytest.fixture
def world(db: Session, clock: FakeClock, net: Calls):
    from crest.schemas.integrations import IntegrationCreate
    from crest.services.integrations import IntegrationService

    svc = IntegrationService(db, clock, user_id=owner_of(db).id)
    svc.create(IntegrationCreate(kind="apprise", name="One", config=CFG))
    sessions = SessionService(db, clock, user_id=owner_of(db).id)
    sid = sessions.start(SessionStart(entry=SessionEntry.CRAVING)).id
    sessions.update(sid, SessionUpdate(swell_id="bored"))
    disp = Dispatcher(db, clock, grace_seconds=20, public_url="https://crest.example.org/")
    return db, clock, net, svc, sessions, sid, disp


def test_a_due_unseen_check_back_is_sent_once(world) -> None:
    db, clock, net, _, _, sid, disp = world
    assert disp.dispatch_due() == 0  # not due yet
    clock.advance(minutes=20, seconds=21)
    assert disp.dispatch_due() == 1
    assert disp.dispatch_due() == 0  # claimed: never twice
    [(_, payload)] = net.posts
    assert payload["title"] == "crest" and payload["body"].startswith("How's the water?")
    assert f"https://crest.example.org/s/{sid}/close" in str(payload)
    [d] = db.scalars(select(NotificationDelivery))
    assert (d.channel, d.ok) == ("apprise", True)


def test_the_grace_period_and_seen_hold_it_back(world) -> None:
    _, clock, net, _, sessions, _, disp = world
    clock.advance(minutes=20, seconds=5)  # due, but inside the grace period
    assert disp.dispatch_due() == 0
    [cb] = sessions.check_backs.pending()
    sessions.check_backs.seen(cb.id)  # the app showed it
    clock.advance(seconds=30)
    assert disp.dispatch_due() == 0 and net.posts == []


def test_a_very_old_check_back_is_dropped_not_sent(world) -> None:
    db, clock, net, _, _, _, disp = world
    clock.advance(hours=3)
    assert disp.dispatch_due() == 0 and net.posts == []
    assert db.scalars(select(CheckBack.status)).all() == [CheckBackStatus.CANCELLED]


def test_one_failing_service_does_not_stop_the_others(world) -> None:
    from crest.schemas.integrations import IntegrationCreate

    db, clock, net, svc, _, _, disp = world
    svc.create(IntegrationCreate(kind="apprise", name="Two", config=CFG))
    net.fail_first = 1
    clock.advance(minutes=21)
    assert disp.dispatch_due() == 1
    oks = sorted(d.ok for d in db.scalars(select(NotificationDelivery)))
    assert oks == [False, True]


def test_a_disabled_service_is_skipped(world) -> None:
    from crest.schemas.integrations import IntegrationUpdate

    db, clock, net, svc, _, _, disp = world
    [row] = svc.items()
    svc.update(row.id, IntegrationUpdate(enabled=False))
    clock.advance(minutes=21)
    assert disp.dispatch_due() == 1 and net.posts == []
    assert db.scalars(select(NotificationDelivery)).all() == []
