"""Game breaks: the config contract, the random pick, and what a run stores and exposes."""

import random
from collections.abc import Iterator
from itertools import pairwise
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker

from crest.breaks import REGISTRY, BreakContext
from crest.config.model import Break as BreakCfg
from crest.config.sync import sync_config
from crest.config.validator import validate_dir
from crest.db import session_scope
from crest.main import create_app
from crest.models.base import utcnow
from crest.models.break_ import Break
from crest.models.enums.break_type import BreakType
from crest.models.enums.game_id import GameId
from crest.settings import Settings
from tests.conftest import FakeClock, SignedInClient, games_config, owner_of
from tests.test_api import V1
from tests.test_break_types import break_errors

# ---- the config contract -------------------------------------------------------------------


def test_a_game_break_is_valid_with_and_without_games() -> None:
    assert BreakCfg(id="g", name="G", type=BreakType.GAME).games == []
    one = BreakCfg(id="g", name="G", type=BreakType.GAME, games=[GameId.CURRENT])
    assert one.games == [GameId.CURRENT]


def test_games_only_apply_to_game_breaks(config_dir: Path) -> None:
    walk = "10.short-walk.break.yaml"
    errors = break_errors(config_dir, walk, lambda d: d.update(games=["current"]))
    assert any("games only apply" in e for e in errors)


def test_unknown_and_repeated_games_are_refused(games_config_dir: Path) -> None:
    pinned = "90.play-current.break.yaml"
    assert break_errors(games_config_dir, pinned, lambda d: d.update(games=["pong"]))
    errors = break_errors(games_config_dir, pinned, lambda d: d.update(games=["current"] * 2))
    assert any("must not repeat" in e for e in errors)


def test_sync_stores_games_and_ignores_stale_ids(
    factory: sessionmaker[Session], games_config_dir: Path
) -> None:
    with session_scope(factory) as s:
        sync_config(s, validate_dir(games_config_dir))
    with factory() as s:
        brk = s.get(Break, "play-tidepool")
        assert brk is not None and brk.type is BreakType.GAME
        assert brk.games == [GameId.TIDEPOOL]
        brk.settings = {"games": ["tidepool", "removed-game"]}
        assert brk.games == [GameId.TIDEPOOL]


# ---- the strategy --------------------------------------------------------------------------


def ctx(games: list[GameId], last: GameId | None, rng: random.Random) -> BreakContext:
    brk = Break(id="g", name="G", type=BreakType.GAME, settings={"games": [g.value for g in games]})
    return BreakContext(
        session=None,  # type: ignore[arg-type]  # the game strategy does not read it
        brk=brk,
        now=utcnow(),
        rng=rng,
        last_game=last,
    )


def test_a_pinned_game_is_always_picked() -> None:
    rng = random.Random(1)
    picks = {
        REGISTRY[BreakType.GAME].start(ctx([GameId.CURRENT], GameId.CURRENT, rng)).game
        for _ in range(30)
    }
    assert picks == {GameId.CURRENT}


def test_a_pool_never_repeats_the_last_game_and_reaches_the_rest() -> None:
    rng = random.Random(2)
    start = REGISTRY[BreakType.GAME].start
    for last in GameId:
        picks = {start(ctx([], last, rng)).game for _ in range(50)}
        assert last not in picks and picks == set(GameId) - {last}


def test_other_types_pick_no_game() -> None:
    brk = Break(id="w", name="W", type=BreakType.BACKGROUND_TASK)
    c = BreakContext(session=None, brk=brk, now=utcnow(), rng=random.Random(), last_game=None)  # type: ignore[arg-type]
    assert REGISTRY[BreakType.BACKGROUND_TASK].start(c).game is None


# ---- the API -------------------------------------------------------------------------------


@pytest.fixture
def games_client(tmp_path: Path, clock: FakeClock) -> Iterator[TestClient]:
    settings = Settings(
        env="test",
        database_path=tmp_path / "crest.db",
        config_dir=games_config(tmp_path / "cfg"),
        backup_dir=tmp_path / "backups",
        scheduler_enabled=False,
    )
    app = create_app(settings)
    app.state.clock, app.state.rng = clock, random.Random(5)
    with SignedInClient(app) as c:
        yield c


def start_wave(c: TestClient) -> str:
    sid = c.post(f"{V1}/sessions", json={"entry": "craving"}).json()["id"]
    c.patch(f"{V1}/sessions/{sid}", json={"swell_id": "playful", "intensity_start": 6})
    return sid


def test_starting_a_game_break_exposes_the_game_everywhere(games_client: TestClient) -> None:
    c = games_client
    detail = c.get(f"{V1}/breaks/play-current").json()["chosen"]
    assert detail["type"] == "game" and detail["games"] == ["current"]
    assert (detail["start_label"], detail["done_label"]) == ("Play", "I'm done")

    sid = start_wave(c)
    run = c.post(f"{V1}/sessions/{sid}/breaks/play-current/start").json()
    assert run["game"] == "current"
    # a reload brings the same game back
    assert c.get(f"{V1}/sessions/{sid}").json()["active_break"]["game"] == "current"
    c.post(f"{V1}/sessions/{sid}/breaks/active/finish", json={"result": "done"})
    assert c.get(f"{V1}/sessions/{sid}").json()["active_break"] is None


def test_other_runs_have_no_game(games_client: TestClient) -> None:
    c = games_client
    sid = c.post(f"{V1}/sessions", json={"entry": "craving"}).json()["id"]
    c.patch(f"{V1}/sessions/{sid}", json={"swell_id": "bored", "intensity_start": 6})
    run = c.post(f"{V1}/sessions/{sid}/breaks/short-walk/start").json()
    assert run["game"] is None


def test_the_started_event_records_the_game(db: Session, clock: FakeClock) -> None:
    from sqlalchemy import select

    from crest.models.enums.session_entry import SessionEntry
    from crest.models.session_event import SessionEvent
    from crest.schemas.sessions.session_start import SessionStart
    from crest.schemas.sessions.session_update import SessionUpdate
    from crest.services.breaks import BreakService
    from crest.services.sessions import SessionService

    brk = Break(id="any-game", name="Any", type=BreakType.GAME, position=99)
    db.add(brk)
    sessions = SessionService(db, clock, user_id=owner_of(db).id)
    sid = sessions.start(SessionStart(entry=SessionEntry.CRAVING)).id
    sessions.update(sid, SessionUpdate(swell_id="bored", intensity_start=5))
    svc = BreakService(db, clock, random.Random(7), user_id=owner_of(db).id)
    svc.config.offers_break = lambda *_a, **_k: True  # type: ignore[method-assign]
    run = svc.start(sid, "any-game")
    assert run.game in {g.value for g in GameId}
    started = [e for e in db.scalars(select(SessionEvent)) if e.payload and "game" in e.payload]
    assert started and started[-1].payload is not None
    assert started[-1].payload["game"] == run.game


def test_the_next_game_differs_from_the_last(db: Session, clock: FakeClock) -> None:
    from crest.models.enums.session_entry import SessionEntry
    from crest.schemas.sessions.break_finish_in import BreakFinishIn
    from crest.schemas.sessions.session_start import SessionStart
    from crest.schemas.sessions.session_update import SessionUpdate
    from crest.services.breaks import BreakService
    from crest.services.sessions import SessionService

    db.add(Break(id="any-game", name="Any", type=BreakType.GAME, position=99))
    sessions = SessionService(db, clock, user_id=owner_of(db).id)
    svc = BreakService(db, clock, random.Random(11), user_id=owner_of(db).id)
    svc.config.offers_break = lambda *_a, **_k: True  # type: ignore[method-assign]
    sid = sessions.start(SessionStart(entry=SessionEntry.CRAVING)).id
    sessions.update(sid, SessionUpdate(swell_id="bored", intensity_start=5))
    seen: list[str | None] = []
    for _ in range(12):
        seen.append(svc.start(sid, "any-game").game)
        clock.advance(seconds=5)
        svc.finish(sid, BreakFinishIn())
    assert all(a != b for a, b in pairwise(seen))


def test_a_run_knows_how_many_times_that_game_was_played_before(
    games_client: TestClient, clock: FakeClock
) -> None:
    c = games_client
    sid = start_wave(c)
    first = c.post(f"{V1}/sessions/{sid}/breaks/play-current/start").json()
    assert first["game_plays"] == 0  # the game opens on its first board
    c.post(f"{V1}/sessions/{sid}/breaks/active/finish", json={"result": "done"})
    clock.advance(seconds=30)
    second = c.post(f"{V1}/sessions/{sid}/breaks/play-current/start").json()
    assert second["game_plays"] == 1
    active = c.get(f"{V1}/sessions/{sid}").json()["active_break"]
    assert active["game_plays"] == 1  # stable on reload
    c.post(f"{V1}/sessions/{sid}/breaks/active/finish", json={"result": "done"})
    clock.advance(seconds=30)
    # another game's runs do not count toward this one
    other = c.post(f"{V1}/sessions/{sid}/breaks/play-tidepool/start").json()
    assert other["game"] == "tidepool" and other["game_plays"] == 0


def test_runs_without_a_game_count_no_plays(games_client: TestClient) -> None:
    c = games_client
    sid = c.post(f"{V1}/sessions", json={"entry": "craving"}).json()["id"]
    c.patch(f"{V1}/sessions/{sid}", json={"swell_id": "bored", "intensity_start": 6})
    assert c.post(f"{V1}/sessions/{sid}/breaks/short-walk/start").json()["game_plays"] == 0
