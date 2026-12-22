import random

import pytest
from sqlalchemy.orm import Session

from crest.models.enums.principle_scope import PrincipleScope
from crest.services.config import ConfigService
from crest.services.errors import NotFound
from tests.conftest import FakeClock


def svc(db: Session, clock: FakeClock, seed: int = 1) -> ConfigService:
    return ConfigService(db, clock, random.Random(seed))


def test_swells_in_file_order(db: Session, clock: FakeClock) -> None:
    out = svc(db, clock).swells()
    assert [s.id for s in out.swells] == ["bored", "late-night", "stressed", "caught-off-guard"]
    assert [s.intensity for s in out.swells] == [True, True, True, False]


def test_swell_detail_lists_its_breaks_in_order(db: Session, clock: FakeClock) -> None:
    detail = svc(db, clock).swell("bored")
    assert [b.id for b in detail.breaks] == [
        "short-walk",
        "call-a-friend",
        "tidy-one-thing",
        "hunger-check",
    ]
    assert detail.swell.name == "Bored and restless"


def test_break_detail_has_its_own_principles(db: Session, clock: FakeClock) -> None:
    detail = svc(db, clock).break_("call-a-friend")
    assert [p.id for p in detail.principles] == ["not-alone"]
    assert svc(db, clock).break_("cold-water").principles == []


def test_global_principles(db: Session, clock: FakeClock) -> None:
    s = svc(db, clock)
    assert [p.id for p in s.principles(PrincipleScope.GLOBAL)] == ["urges-pass", "kind-to-yourself"]
    assert len(s.principles()) == 5


def test_random_break_is_one_of_the_swells_breaks(db: Session, clock: FakeClock) -> None:
    for seed in range(20):
        pick = svc(db, clock, seed).random_break("caught-off-guard")
        assert pick.chosen.id in {"cold-water", "name-five-things"} and pick.candidates == 2
    seen = {svc(db, clock, s).random_break("bored").chosen.id for s in range(40)}
    assert len(seen) > 1  # it really varies


@pytest.mark.parametrize("call", ["swell", "break_", "random_break"])
def test_unknown_ids_are_not_found(db: Session, clock: FakeClock, call: str) -> None:
    with pytest.raises(NotFound):
        getattr(svc(db, clock), call)("nope")


def test_membership_helpers(db: Session, clock: FakeClock) -> None:
    s = svc(db, clock)
    assert s.has_swell("bored") and not s.has_swell("short-walk")
    assert s.offers_break("bored", "short-walk") and not s.offers_break("bored", "cold-water")
    assert s.swell_intensity("bored") and not s.swell_intensity("caught-off-guard")


def test_profile_and_greeting(db: Session, clock: FakeClock) -> None:
    s = svc(db, clock)
    assert s.profile().check_back_minutes == 20 and s.profile().break_minutes == 3
    assert s.greeting("Sam").text in {
        "Hello there. Come on in.",
        "Take a breath. You made it here.",
        "Welcome back. No rush.",
    }


def test_a_greeting_uses_the_name_it_is_given(db: Session, clock: FakeClock) -> None:
    from crest.models.greeting import Greeting

    for g in db.query(Greeting):
        g.text = "Hello {name}."
    db.commit()
    assert svc(db, clock).greeting("Sam").text == "Hello Sam."


def test_schema_and_validate() -> None:
    assert ConfigService.schema("swell")["title"] == "Swell"
    with pytest.raises(NotFound):
        ConfigService.schema("nonsense")
    crest = {"greetings": ["x"]}
    bad = ConfigService.validate(
        {"crest": crest, "swells": [{"id": "s", "name": "S", "breaks": [{"id": "nope"}]}]}
    )
    assert not bad.valid and "unknown break" in bad.errors[0].message
    # No swells of your own is fine: the built-in ones fill in. They can be listed by id, too.
    assert ConfigService.validate({"crest": crest}).valid
    uses_builtin = ConfigService.validate(
        {"crest": crest, "swells": [{"id": "s", "name": "S", "breaks": [{"id": "short-walk"}]}]}
    )
    assert uses_builtin.valid and uses_builtin.errors == []
    ok = ConfigService.validate(
        {
            "crest": {"greetings": ["hi"]},
            "swells": [{"id": "s", "name": "S", "breaks": [{"id": "b"}]}],
            "breaks": [{"id": "b", "name": "B"}],
        }
    )
    assert ok.valid and ok.warnings == []
    old = ConfigService.validate(
        {
            "crest": {"profile": {"name": "A"}, "greetings": ["hi"]},
            "swells": [{"id": "s", "name": "S", "breaks": [{"id": "b"}]}],
            "breaks": [{"id": "b", "name": "B"}],
        }
    )
    assert old.valid and [w.message for w in old.warnings] == [
        "`profile` is deprecated: each account now has its own name and timezone "
        "(the Account page). It only sets the defaults for new accounts."
    ]
