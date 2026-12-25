"""Support: trusted contacts, and the break that offers to text one of them."""

# ruff: noqa: F811  (fixtures imported from other test modules)

import contextlib
import random
import threading
from collections.abc import Callable, Iterator
from concurrent.futures import ThreadPoolExecutor
from functools import partial

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session, sessionmaker

from api.conftest import FakeClock, make_user, owner_of
from api.test_api import V1, client  # noqa: F401  (the `client` fixture)
from crest.main import create_app
from crest.models.enums.session_entry import SessionEntry
from crest.models.support_settings import SupportSettings
from crest.models.trusted_contact import TrustedContact
from crest.schemas.sessions.break_finish_in import BreakFinishIn
from crest.schemas.sessions.session_start import SessionStart
from crest.schemas.sessions.session_update import SessionUpdate
from crest.schemas.support.contact_in import ContactIn
from crest.schemas.support.contact_update import ContactUpdate
from crest.schemas.support.support_update import SupportUpdate
from crest.services import deployment
from crest.services.breaks import BreakService
from crest.services.config import ConfigService, reach_out_summary
from crest.services.errors import ContactLimit, Invalid, NotFound
from crest.services.sessions import SessionService
from crest.services.support import DEFAULT_MESSAGE, SupportService
from crest.services.users import UserService
from crest.settings import Settings

REACH = "reach-out-to-a-contact"
SAM = {"name": "Ada", "phone": "+1 (555) 010-0199"}


@pytest.fixture
def lib(settings: Settings, factory: sessionmaker[Session]) -> Iterator[Session]:
    """The fixture config over the built-ins, as a started app syncs it."""
    with TestClient(create_app(settings)):
        pass
    s = factory()
    yield s
    s.close()


@pytest.fixture
def rng() -> random.Random:
    return random.Random(3)


@pytest.fixture
def uid(lib: Session) -> str:
    return owner_of(lib).id


@pytest.fixture
def support(lib: Session, clock: FakeClock, uid: str) -> SupportService:
    return SupportService(lib, clock, user_id=uid)


@pytest.fixture
def config(lib: Session, clock: FakeClock, rng: random.Random, uid: str) -> ConfigService:
    return ConfigService(lib, clock, rng, user_id=uid)


@pytest.fixture
def sessions(lib: Session, clock: FakeClock, rng: random.Random, uid: str) -> SessionService:
    return SessionService(lib, clock, rng, user_id=uid)


@pytest.fixture
def breaks(lib: Session, clock: FakeClock, rng: random.Random, uid: str) -> BreakService:
    return BreakService(lib, clock, rng, user_id=uid)


def ready(support: SupportService, *names: str) -> None:
    for name in names or ("Ada",):
        if isinstance(support.now, FakeClock):
            support.now.advance(seconds=1)
        support.add(ContactIn(name=name, phone="555 010 0199"))
    support.update(SupportUpdate(reach_out_enabled=True))


def ids(config: ConfigService, swell: str = "bored") -> list[str]:
    return [b.id for b in config.swell(swell).breaks]


def wave(sessions: SessionService, swell: str = "bored") -> str:
    sid = sessions.start(SessionStart(entry=SessionEntry.CRAVING)).id
    sessions.update(sid, SessionUpdate(swell_id=swell))
    return sid


# ---- the settings and the people ---------------------------------------------------------------


def test_defaults_need_no_row_and_reading_never_writes_one(
    support: SupportService, lib: Session
) -> None:
    got = support.get()
    assert (got.reach_out_enabled, got.prepopulate, got.contacts) == (False, False, [])
    assert got.message == DEFAULT_MESSAGE and got.max_contacts == 3
    assert lib.scalar(select(func.count()).select_from(SupportSettings)) == 0


def test_the_message_saves_and_blank_resets(support: SupportService) -> None:
    assert support.update(SupportUpdate(message="  Ping me? ")).message == "Ping me?"
    assert support.update(SupportUpdate(prepopulate=True)).message == "Ping me?"
    assert support.update(SupportUpdate(message="  ")).message == DEFAULT_MESSAGE
    with pytest.raises(Invalid):
        support.update(SupportUpdate(message="x" * 301))


@pytest.mark.parametrize(
    "phone",
    [
        "123456",
        "1" * 16,
        "555-CALL-NOW",
        "55+5 010 0199",
        "++15550100199",
        "1" + " " * 31 + "234567",
    ],
)
def test_a_bad_number_is_refused(support: SupportService, phone: str) -> None:
    with pytest.raises(Invalid):
        support.add(ContactIn(name="Ada", phone=phone))


@pytest.mark.parametrize("phone", ["5550100", "+1 (555) 010-0199", "555.010.0199", "1" * 15])
def test_a_good_number_is_kept_as_typed(support: SupportService, phone: str) -> None:
    assert support.add(ContactIn(name=" Ada ", phone=f" {phone} ")).phone == phone


def test_the_routes(client: TestClient, clock: FakeClock) -> None:
    made = client.post(f"{V1}/support/contacts", json=SAM)
    assert made.status_code == 201 and made.json()["name"] == "Ada"
    cid = made.json()["id"]
    changed = client.patch(f"{V1}/support/contacts/{cid}", json={"name": "Kit"}).json()
    assert changed == {"id": cid, "name": "Kit", "phone": SAM["phone"]}
    assert client.patch(f"{V1}/support/contacts/{cid}", json={"phone": "12"}).status_code == 422
    assert client.post(f"{V1}/support/contacts", json={**SAM, "name": " "}).status_code == 422
    for name in ("Ola", "Bo"):
        clock.advance(seconds=1)
        client.post(f"{V1}/support/contacts", json={**SAM, "name": name})
    full = client.post(f"{V1}/support/contacts", json=SAM)
    assert full.status_code == 409 and full.json()["code"] == "contact_limit"
    got = client.patch(f"{V1}/support", json={"reach_out_enabled": True}).json()
    assert [c["name"] for c in got["contacts"]] == ["Kit", "Ola", "Bo"]
    assert client.delete(f"{V1}/support/contacts/{cid}").status_code == 204
    assert client.delete(f"{V1}/support/contacts/{cid}").status_code == 404


def test_another_persons_contacts_are_invisible(client: TestClient) -> None:
    cid = client.post(f"{V1}/support/contacts", json=SAM).json()["id"]
    client.patch(f"{V1}/support", json={"reach_out_enabled": True})
    jo = make_user(client, "jo")
    got = jo.get(f"{V1}/support").json()
    assert got["contacts"] == [] and got["reach_out_enabled"] is False
    assert jo.patch(f"{V1}/support/contacts/{cid}", json={"name": "x"}).status_code == 404
    assert jo.delete(f"{V1}/support/contacts/{cid}").status_code == 404
    assert REACH not in [b["id"] for b in jo.get(f"{V1}/swells/bored").json()["breaks"]]
    assert REACH in [b["id"] for b in client.get(f"{V1}/swells/bored").json()["breaks"]]


def test_deleting_a_user_removes_their_contacts_and_settings(lib: Session) -> None:
    users = UserService(lib)
    admin = owner_of(lib)
    jo = users.create("jo")
    ready(SupportService(lib, user_id=jo.id))
    users.delete(jo.id, actor_id=admin.id)
    for model in (TrustedContact, SupportSettings):
        assert lib.scalar(select(func.count()).select_from(model)) == 0


def test_the_shape_editor_does_not_offer_the_type(client: TestClient) -> None:
    types = [t["type"] for t in client.get(f"{V1}/shape").json()["break_types"]]
    assert "guided-instructions" in types and "trusted-contact" not in types


def test_shape_refuses_to_make_one(client: TestClient) -> None:
    body = {"id": "app-text", "name": "App text", "type": "trusted-contact"}
    assert client.post(f"{V1}/shape/break", json=body).status_code == 422


def test_concurrent_writes_keep_both_settings_and_the_limit(
    factory: sessionmaker[Session], lib: Session, uid: str
) -> None:
    def run(*jobs: Callable[[SupportService], object]) -> None:
        start = threading.Barrier(len(jobs))

        def one(job: Callable[[SupportService], object]) -> None:
            with factory() as db:
                start.wait()
                with contextlib.suppress(ContactLimit):
                    job(SupportService(db, user_id=uid))

        with ThreadPoolExecutor(len(jobs)) as pool:
            list(pool.map(one, jobs))

    for _ in range(5):
        lib.execute(delete(SupportSettings))
        lib.execute(delete(TrustedContact))
        lib.commit()
        run(
            lambda s: s.update(SupportUpdate(reach_out_enabled=True)),
            lambda s: s.update(SupportUpdate(prepopulate=True)),
        )
        run(*[lambda s: s.add(ContactIn(name="Ada", phone="5550100199"))] * 6)
        got = SupportService(lib, user_id=uid).get()
        lib.rollback()
        assert got.reach_out_enabled and got.prepopulate and len(got.contacts) == 3


def test_editing_and_removing_one_contact_at_once_is_never_a_crash(
    factory: sessionmaker[Session], lib: Session, uid: str
) -> None:
    def one(start: threading.Barrier, cid: str, remove: bool) -> None:
        with factory() as db:
            svc = SupportService(db, user_id=uid)
            start.wait()
            with contextlib.suppress(NotFound):
                svc.remove(cid) if remove else svc.change(cid, ContactUpdate(name="Kit"))

    for _ in range(20):
        cid = SupportService(lib, user_id=uid).add(ContactIn(name="Ada", phone="5550100199")).id
        start = threading.Barrier(4)
        with ThreadPoolExecutor(4) as pool:
            list(pool.map(partial(one, start, cid), [False, True, True, False]))
        lib.rollback()


# ---- when it is offered ------------------------------------------------------------------------


@pytest.mark.parametrize(("enabled", "names"), [(True, ()), (False, ("Ada",)), (False, ())])
def test_not_ready_without_both_the_switch_and_a_contact(
    support: SupportService,
    config: ConfigService,
    enabled: bool,
    names: tuple[str, ...],
) -> None:
    for n in names:
        support.add(ContactIn(name=n, phone="5550100199"))
    support.update(SupportUpdate(reach_out_enabled=enabled))
    assert REACH not in ids(config) and "call-a-friend" in ids(config)
    assert REACH not in config.break_pool() and "call-a-friend" in config.break_pool()
    assert not config.offers_break("bored", REACH)
    assert config.offers_break("bored", "call-a-friend")


def test_ready_offers_it_everywhere_in_place_of_call_a_friend(
    support: SupportService, config: ConfigService
) -> None:
    ready(support)
    for swell in config.swells().swells:
        assert ids(config, swell.id)[-1] == REACH, swell.id
        assert "call-a-friend" not in ids(config, swell.id)
        assert config.offers_break(swell.id, REACH)
        assert not config.offers_break(swell.id, "call-a-friend")
    assert REACH in config.break_pool() and "call-a-friend" not in config.break_pool()


def test_without_a_user_it_is_never_ready(support: SupportService, lib: Session) -> None:
    ready(support)
    assert REACH not in ids(ConfigService(lib))


def test_the_summary_names_who(support: SupportService, config: ConfigService) -> None:
    assert reach_out_summary(["Sam"]) == "Sam, one tap away."
    assert reach_out_summary(["Sam", "Kit"]) == "Sam or Kit, one tap away."
    assert reach_out_summary(["Sam", "Kit", "Ola"]) == "Sam, Kit or Ola, one tap away."
    assert config.break_(REACH).chosen.summary is None
    ready(support, "Sam", "Kit")
    by_id = {b.id: b for b in config.swell("bored").breaks}
    assert by_id[REACH].summary == "Sam or Kit, one tap away."
    assert by_id[REACH].start_label == "Text" and by_id[REACH].done_label == "I reached out"
    assert all(b.summary is None for i, b in by_id.items() if i != REACH)


def test_capsize_and_swap_can_land_on_it(
    support: SupportService, sessions: SessionService, breaks: BreakService, config: ConfigService
) -> None:
    ready(support)
    others = [i for i in config.break_pool() if i != REACH]
    config.rng.seed(0)
    assert config.random_break_id(avoid=others) == REACH
    sid = sessions.capsize(None).id
    seen = {breaks.active_out(sid).break_id}  # type: ignore[union-attr]
    for _ in range(len(others) + 2):
        seen.add(breaks.swap(sid).break_id)
    assert REACH in seen


def test_it_starts_extends_finishes_and_outlives_the_switch(
    support: SupportService,
    sessions: SessionService,
    breaks: BreakService,
    config: ConfigService,
) -> None:
    ready(support)
    sid = wave(sessions)
    run = breaks.start(sid, REACH)
    assert run.break_id == REACH
    assert breaks.extend(sid, 2).extended_minutes == 2
    support.update(SupportUpdate(reach_out_enabled=False))
    detail = config.break_(REACH)  # a running one must still open
    assert [p.id for p in detail.principles] == ["not-alone"]
    breaks.finish(sid, BreakFinishIn())
    with pytest.raises(Invalid):
        breaks.start(sid, REACH)


# ---- deployment --------------------------------------------------------------------------------


@pytest.mark.parametrize(("inside", "expected"), [(True, "container"), (False, "native")])
def test_deployment_is_detected(
    monkeypatch: pytest.MonkeyPatch, settings: Settings, inside: bool, expected: str
) -> None:
    monkeypatch.setattr(deployment, "in_container", lambda: inside)
    assert deployment.deployment_type(settings) == expected
    told = settings.model_copy(update={"deployment_type": "container"})
    assert deployment.deployment_type(told) == "container"


def test_the_deployment_route(client: TestClient) -> None:
    assert client.get(f"{V1}/deployment").json()["type"] in ("container", "native")
