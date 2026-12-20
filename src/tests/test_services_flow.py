import json
import random
from datetime import datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

import pytest
from sqlalchemy.orm import Session, sessionmaker

from crest.db import session_scope
from crest.flow.sync import sync_flow
from crest.flow.validator import validate_bytes
from crest.models.enums import SessionEntry
from crest.schemas.sessions import SessionStart
from crest.services.errors import Conflict, Invalid, NotFound
from crest.services.flow import FlowService
from crest.services.rules import RuleService
from crest.services.sessions import SessionService
from tests.conftest import FakeClock, mutate


def test_tree_follows_file_order_with_gate_status(db: Session, clock: FakeClock) -> None:
    tree = FlowService(db, clock).tree()
    assert [t.id for t in tree.triggers] == [
        "strong-urge",
        "gated-urge",
        "unexpected-cue",
        "low-battery",
    ]
    gated = tree.triggers[1]
    assert gated.gate is not None and gated.gate.allowed and gated.gate.days_since is None
    assert [c.id for c in gated.children] == ["wait-ten", "basics"]
    assert tree.triggers[0].gate is None


def test_node_actions_are_flat_and_deduplicated(db: Session, clock: FakeClock) -> None:
    detail = FlowService(db, clock).node("gated-urge")
    assert [a.id for a in detail.actions] == [
        "wait-ten",
        "halt-check",
        "box-breathing",
        "cold-water",
    ]
    assert all(a.children == [] for a in detail.actions)
    halt = detail.actions[1]
    assert [p.value for p in halt.prompts] == ["halt", "journal"]


def test_random_action_is_one_of_the_actions(db: Session, clock: FakeClock) -> None:
    svc = FlowService(db, clock, random.Random(7))
    pick = svc.random_action("strong-urge")
    assert pick.candidates == 5
    assert pick.action.id in {a.id for a in svc.node("strong-urge").actions}


def test_unknown_node_is_not_found(db: Session, clock: FakeClock) -> None:
    with pytest.raises(NotFound):
        FlowService(db, clock).node("nope")


def test_greeting_fills_name_and_reasons_are_ordered(db: Session, clock: FakeClock) -> None:
    svc = FlowService(db, clock, random.Random(1))
    assert "friend" in svc.greeting().text and "{name}" not in svc.greeting().text
    assert [r.id for r in svc.reasons()] == ["waves-pass", "values", "kindness"]
    assert svc.profile().default_timer_seconds == 900


def test_validate_reports_errors_and_warnings(example_data: dict[str, Any]) -> None:
    bad = FlowService.validate(mutate(example_data, lambda d: d["nodes"][0].update(childern=[])))
    assert not bad.valid and bad.errors[0].pointer.startswith("/nodes/0")
    spare = {"id": "spare", "kind": "action", "title": "Spare"}
    ok = FlowService.validate(mutate(example_data, lambda d: d["shared_actions"].append(spare)))
    assert ok.valid and any("spare" in w.message for w in ok.warnings)
    assert FlowService.schema()["title"] == "crest flow"


def test_rule_status_counts_calendar_days(db: Session, clock: FakeClock) -> None:
    rules = RuleService(db, clock)
    assert rules.status("interval-rule").allowed
    rules.mark("marked-day")
    clock.advance(days=2)
    st = rules.status("interval-rule")
    assert (st.days_since, st.allowed, st.min_interval_days) == (2, False, 3)
    assert st.next_allowed_on is not None and st.next_allowed_on.isoformat() == "2026-03-05"
    clock.advance(days=1)
    assert rules.status("interval-rule").allowed
    assert [s.rule_id for s in rules.statuses()] == ["interval-rule"]


def test_mark_rejects_bad_times_and_unknown_rule(db: Session, clock: FakeClock) -> None:
    rules = RuleService(db, clock)
    with pytest.raises(Invalid):
        rules.mark("marked-day", ts=clock.t.replace(tzinfo=None))
    with pytest.raises(Invalid):
        rules.mark("marked-day", ts=clock.t + timedelta(days=1))
    with pytest.raises(NotFound):
        rules.status("nope")
    with pytest.raises(NotFound):
        rules.mark("marked-day", session_id="missing")


def test_test_and_closed_sessions_cannot_mark(db: Session, clock: FakeClock) -> None:
    sessions = SessionService(db, clock)
    preview = sessions.start(SessionStart(entry=SessionEntry.CRAVING, is_test=True))
    done = sessions.start(SessionStart(entry=SessionEntry.OK_CHECKIN))
    rules = RuleService(db, clock)
    with pytest.raises(Invalid):
        rules.mark("marked-day", session_id=preview.id)
    with pytest.raises(Conflict):
        rules.mark("marked-day", session_id=done.id)
    assert rules.status("interval-rule").last_mark_at is None


def test_rule_days_follow_local_midnight_across_dst(
    factory: sessionmaker[Session], example_data: dict[str, Any]
) -> None:
    """New York springs forward on 2026-03-08; days still flip at local midnight."""
    data = mutate(example_data, lambda d: d["profile"].update(timezone="America/New_York"))
    with session_scope(factory) as s:
        sync_flow(s, validate_bytes(json.dumps(data).encode()))
    db = factory()
    ny = ZoneInfo("America/New_York")
    clock = FakeClock(datetime(2026, 3, 6, 23, 30, tzinfo=ny))
    rules = RuleService(db, clock)
    rules.mark("marked-day")
    clock.t = datetime(2026, 3, 8, 23, 59, tzinfo=ny)
    st = rules.status("interval-rule")
    assert (st.days_since, st.allowed) == (2, False)
    clock.t = datetime(2026, 3, 9, 0, 1, tzinfo=ny)
    assert rules.status("interval-rule").allowed
    db.close()
