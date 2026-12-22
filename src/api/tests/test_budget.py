"""The size gates: first load (110 KB) and each game (16 KB), on synthetic builds."""

import os
from pathlib import Path

from crest.models.enums.game_id import GameId
from tools import check_budget

INDEX = '<script src="main-AAA.js" type="module"></script><link rel="stylesheet" href="s-BBB.css">'


def build(tmp: Path, *, games: dict[str, str] | None = None, main: str = "var a=1;") -> Path:
    """A fake built app. `games` maps a game id to its chunk's source."""
    (tmp / "index.html").write_text(INDEX)
    (tmp / "main-AAA.js").write_text(main)
    (tmp / "s-BBB.css").write_text("a{}")
    (tmp / "kit-CCC.js").write_text("export const kit=1;" * 50)
    for game in GameId if games is None else []:
        (tmp / f"{game.value}.game-HASH.js").write_text('import{kit}from"./kit-CCC.js";var x=1;')
    for game, source in (games or {}).items():
        (tmp / f"{game}.game-HASH.js").write_text(source)
    return tmp


def test_game_ids_come_from_the_api_enum() -> None:
    assert check_budget.game_ids() == [g.value for g in GameId]


def test_a_game_counts_its_own_chunk_and_what_it_imports_but_not_the_first_load(
    tmp_path: Path,
) -> None:
    build(tmp_path, main="var a=1;")
    (tmp_path / "current.game-HASH.js").write_text(
        'import{a}from"./main-AAA.js";import"./kit-CCC.js";import("./lazy-DDD.js");var x=1;'
    )
    (tmp_path / "lazy-DDD.js").write_text("var never=1;")
    rows, problems = check_budget.measure_games(tmp_path, ["current"])
    assert problems == []
    ((game, size, files),) = rows
    assert game == "current" and size > 0
    assert files == ["current.game-HASH.js", "kit-CCC.js"]  # not main, not the dynamic import


def test_a_missing_game_chunk_is_a_problem(tmp_path: Path) -> None:
    build(tmp_path, games={"current": 'import"./kit-CCC.js";'})
    _, problems = check_budget.measure_games(tmp_path, ["current", "tidepool"])
    assert any("tidepool" in p and "found 0" in p for p in problems)


def test_a_game_in_the_first_load_is_a_problem(tmp_path: Path) -> None:
    build(tmp_path, main='import"./current.game-HASH.js";var a=1;')
    _, problems = check_budget.measure_games(tmp_path, ["current"])
    assert any("current.game-HASH.js is part of the first load" in p for p in problems)


def test_a_game_over_its_budget_fails_the_build(tmp_path: Path) -> None:
    build(tmp_path)
    assert check_budget.main(tmp_path) == 0
    # Random bytes do not compress: a heavy game.
    (tmp_path / "current.game-HASH.js").write_bytes(
        b'import"./kit-CCC.js";//' + os.urandom(check_budget.GAME_BUDGET + 4096).hex().encode()
    )
    assert check_budget.main(tmp_path) == 1


def test_a_build_with_every_game_light_and_a_light_first_load_passes(tmp_path: Path) -> None:
    build(tmp_path)
    assert check_budget.main(tmp_path) == 0
