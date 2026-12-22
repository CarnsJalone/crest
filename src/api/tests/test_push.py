import json
import random
from collections.abc import Iterator
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from crest.integrations import webpush
from crest.integrations.base import IntegrationError, Notification
from crest.main import create_app
from crest.models.check_back import CheckBack
from crest.models.enums.session_entry import SessionEntry
from crest.models.notification_delivery import NotificationDelivery
from crest.models.push_subscription import PushSubscription
from crest.models.vapid_key import VapidKey
from crest.schemas.push import PushKeys, PushSubscribeIn
from crest.schemas.sessions.session_start import SessionStart
from crest.schemas.sessions.session_update import SessionUpdate
from crest.services.notify import Dispatcher
from crest.services.push import FALLBACK_SUBJECT, MAX_FAILURES, PushService, contact_for, label_of
from crest.services.sessions import SessionService
from crest.settings import Settings
from tests.conftest import FakeClock, SignedInClient, owner_of

V1 = "/api/v1"
SUBJECT = "mailto:me@example.org"
SUB = {
    "endpoint": "https://push.example.net/abc",
    "keys": {"p256dh": "pk", "auth": "au"},
    "origin": "https://crest.example.org",
}


class Pushes:
    """Stands in for the browser's push service."""

    def __init__(self) -> None:
        self.sent: list[dict[str, Any]] = []
        self.raises: Exception | None = None

    def __call__(self, sub: webpush.Subscription, note: Notification, **kw: Any) -> int:
        self.sent.append({"endpoint": sub.endpoint, "note": note, **kw})
        if self.raises:
            raise self.raises
        return 201


@pytest.fixture
def pushes(monkeypatch: pytest.MonkeyPatch) -> Pushes:
    fake = Pushes()
    monkeypatch.setattr("crest.integrations.webpush.send", fake)
    return fake


@pytest.fixture
def pclient(settings: Settings, clock: FakeClock) -> Iterator[TestClient]:
    app = create_app(settings)
    app.state.clock, app.state.rng = clock, random.Random(3)
    with SignedInClient(app) as c:
        yield c


def test_push_works_with_no_settings_at_all(settings: Settings) -> None:
    with SignedInClient(create_app(settings)) as c:
        cfg = c.get(f"{V1}/push/config").json()
        assert cfg["available"] is True and cfg["reason"] is None and cfg["public_key"]
        assert c.post(f"{V1}/push/subscriptions", json=SUB).status_code == 201


@pytest.mark.parametrize(
    ("public_url", "override", "expected"),
    [
        ("https://crest.example.org", None, "https://crest.example.org"),
        ("https://crest.example.org/", None, "https://crest.example.org"),
        ("http://localhost:8000", None, FALLBACK_SUBJECT),
        (None, None, FALLBACK_SUBJECT),
        ("https://crest.example.org", SUBJECT, SUBJECT),
        ("https://crest.example.org", "   ", "https://crest.example.org"),
        (None, "  " + SUBJECT + " ", SUBJECT),
    ],
)
def test_the_push_contact_comes_from_the_public_url(
    public_url: str | None, override: str | None, expected: str
) -> None:
    assert contact_for(public_url, override) == expected


def test_a_push_is_signed_with_the_resolved_contact(
    settings: Settings, clock: FakeClock, pushes: Pushes
) -> None:
    app = create_app(settings.model_copy(update={"public_url": "https://crest.example.org"}))
    app.state.clock = clock
    with SignedInClient(app) as c:
        sid = c.post(f"{V1}/push/subscriptions", json=SUB).json()["id"]
        assert c.post(f"{V1}/push/subscriptions/{sid}/test").json()["ok"] is True
    assert pushes.sent[0]["subject"] == "https://crest.example.org"


def test_the_key_pair_is_made_once_and_kept(pclient: TestClient, db: Session) -> None:
    first = pclient.get(f"{V1}/push/config").json()
    assert first["available"] and len(first["public_key"]) == 87  # an uncompressed P-256 point
    assert pclient.get(f"{V1}/push/config").json() == first
    assert len(list(db.scalars(select(VapidKey)))) == 1


def test_a_supplied_key_wins(db: Session) -> None:
    pem, public = webpush.generate_keys()
    svc = PushService(db, subject=SUBJECT, private_key=pem, user_id=owner_of(db).id)
    assert svc.config().public_key == public
    assert db.scalars(select(VapidKey)).first() is None


def test_subscribe_upserts_by_endpoint_and_hides_the_keys(pclient: TestClient) -> None:
    ua = {"user-agent": "Mozilla/5.0 (Windows NT 10.0) Chrome/130 Safari/537"}
    a = pclient.post(f"{V1}/push/subscriptions", json=SUB, headers=ua)
    assert a.status_code == 201 and a.json()["label"] == "Chrome on Windows"
    assert "keys" not in a.json() and "endpoint" not in a.json()
    b = pclient.post(f"{V1}/push/subscriptions", json=SUB | {"label": "My laptop"})
    assert b.json()["id"] == a.json()["id"] and b.json()["label"] == "My laptop"
    assert len(pclient.get(f"{V1}/push/subscriptions").json()) == 1
    assert pclient.delete(f"{V1}/push/subscriptions/{a.json()['id']}").status_code == 204
    assert pclient.delete(f"{V1}/push/subscriptions/{a.json()['id']}").status_code == 404


@pytest.mark.parametrize(
    "endpoint",
    [
        "http://push.example.net/a",
        "https://localhost/a",
        "https://127.0.0.1/a",
        "https://169.254.169.254/latest",
        "https://[::1]/a",
        "https://printer.local/a",
        "https://intranet/a",
    ],
)
def test_only_public_push_addresses_are_accepted(pclient: TestClient, endpoint: str) -> None:
    r = pclient.post(f"{V1}/push/subscriptions", json=SUB | {"endpoint": endpoint})
    assert r.status_code == 422


def test_the_origin_is_kept_only_if_the_browser_agrees(pclient: TestClient, db: Session) -> None:
    host = SUB["origin"].split("://", 1)[1]
    # No Origin header (not a browser): the origin in the body is not believed.
    pclient.post(f"{V1}/push/subscriptions", json=SUB)
    assert db.scalars(select(PushSubscription)).one().origin is None
    # A foreign Origin is refused before it gets here.
    r = pclient.post(f"{V1}/push/subscriptions", json=SUB, headers={"origin": "https://evil.test"})
    assert r.status_code == 403 and r.json()["code"] == "cross_site"
    # The page's own origin agrees with the body.
    pclient.post(
        f"{V1}/push/subscriptions", json=SUB, headers={"origin": SUB["origin"], "host": host}
    )
    db.expire_all()
    assert db.scalars(select(PushSubscription)).one().origin == SUB["origin"]


def test_the_test_button_reports_results(pclient: TestClient, pushes: Pushes) -> None:
    sid = pclient.post(f"{V1}/push/subscriptions", json=SUB).json()["id"]
    assert pclient.post(f"{V1}/push/subscriptions/{sid}/test").json() == {"ok": True, "error": None}
    pushes.raises = IntegrationError("push service refused it (500)")
    r = pclient.post(f"{V1}/push/subscriptions/{sid}/test").json()
    assert r["ok"] is False and "500" in r["error"]


def test_the_payload_has_one_neutral_shape() -> None:
    note = Notification("crest", "How's the water?", path="/s/abc/close")
    body = json.loads(webpush.payload(note, "https://crest.example.org/"))
    assert body == {
        "web_push": 8030,
        "notification": {
            "title": "crest",
            "body": "How's the water?",
            "tag": "check-back",
            "renotify": True,
            "navigate": "https://crest.example.org/s/abc/close",
            "data": {
                "onActionClick": {
                    "default": {"operation": "navigateLastFocusedOrOpen", "url": "/s/abc/close"}
                }
            },
        },
    }
    assert "navigate" not in json.loads(webpush.payload(note, None))["notification"]


def test_labels_from_user_agents() -> None:
    assert (
        label_of("Mozilla/5.0 (iPhone; CPU iPhone OS 18) AppleWebKit Safari/605")
        == "Safari on iPhone"
    )
    assert label_of("Mozilla/5.0 (X11; Linux x86_64) Firefox/130") == "Firefox on Linux"
    assert label_of(None) == "Browser"


# ---- the dispatcher and the books --------------------------------------------------------------


@pytest.fixture
def world(db: Session, clock: FakeClock, pushes: Pushes):
    svc = PushService(db, clock, subject=SUBJECT, user_id=owner_of(db).id)
    sub = svc.subscribe(
        PushSubscribeIn(endpoint=SUB["endpoint"], keys=PushKeys(p256dh="pk", auth="au"))
    )
    sessions = SessionService(db, clock, user_id=owner_of(db).id)
    sid = sessions.start(SessionStart(entry=SessionEntry.CRAVING)).id
    sessions.update(sid, SessionUpdate(swell_id="bored"))
    disp = Dispatcher(
        db, clock, grace_seconds=20, public_url="https://crest.example.org", vapid_subject=SUBJECT
    )
    return db, clock, pushes, svc, sub, sid, disp


def test_a_due_check_back_goes_to_each_browser_once(world) -> None:
    db, clock, pushes, _, sub, sid, disp = world
    clock.advance(minutes=20, seconds=21)
    assert disp.dispatch_due() == 1 and disp.dispatch_due() == 0
    [sent] = pushes.sent
    assert sent["note"].path == f"/s/{sid}/close" and sent["base"] == "https://crest.example.org"
    assert len(sent["topic"]) == 32
    [d] = db.scalars(select(NotificationDelivery))
    assert (d.channel, d.target_id, d.ok) == ("web-push", sub.id, True)
    assert db.get(PushSubscription, sub.id).last_ok_at is not None  # type: ignore[union-attr]


def test_a_gone_browser_is_forgotten(world) -> None:
    db, clock, pushes, _, sub, _, disp = world
    pushes.raises = webpush.SubscriptionGone("gone")
    clock.advance(minutes=20, seconds=21)
    disp.dispatch_due()
    assert db.get(PushSubscription, sub.id) is None
    [d] = db.scalars(select(NotificationDelivery))
    assert d.ok is False and "removed" in (d.error or "")


def test_a_browser_that_keeps_failing_is_dropped(world) -> None:
    db, _, pushes, svc, sub, _, _ = world
    pushes.raises = IntegrationError("down")
    for _ in range(MAX_FAILURES):
        assert db.get(PushSubscription, sub.id) is not None
        with pytest.raises(IntegrationError):
            svc.deliver(sub.id, Notification("crest", "x"), base=None)
    assert db.get(PushSubscription, sub.id) is None


def test_push_does_not_stop_other_channels(db: Session, clock: FakeClock, pushes: Pushes) -> None:
    PushService(db, clock, subject=SUBJECT, user_id=owner_of(db).id).subscribe(
        PushSubscribeIn(endpoint=SUB["endpoint"], keys=PushKeys(p256dh="pk", auth="au"))
    )
    SessionService(db, clock, user_id=owner_of(db).id).start(
        SessionStart(entry=SessionEntry.CRAVING)
    )
    cb = db.scalars(select(CheckBack)).one()
    assert [t.kind for t in Dispatcher(db, clock, vapid_subject=SUBJECT).targets(cb)] == [
        "web-push"
    ]
    assert [t.kind for t in Dispatcher(db, clock).targets(cb)] == ["web-push"]  # needs no setting
