import json
from typing import Any

import pytest

from crest.flow.model import json_schema
from crest.flow.validator import MAX_DEPTH, FlowValidationError, Severity, validate_bytes
from tests.conftest import EXAMPLE, SRC, mutate


def _issues(data: dict[str, Any]) -> list[str]:
    with pytest.raises(FlowValidationError) as exc:
        validate_bytes(json.dumps(data).encode())
    return [f"{i.pointer} {i.message}" for i in exc.value.issues]


def test_committed_schema_matches_model() -> None:
    committed = json.loads((SRC / "schema" / "flow.schema.json").read_text())
    assert committed == json_schema(), "run: uv run crest schema --write schema/flow.schema.json"


def test_example_flow_is_valid() -> None:
    loaded = validate_bytes(EXAMPLE.read_bytes())
    assert loaded.flow.profile.name
    assert len(loaded.sha256) == 64
    assert all(w.severity is Severity.WARNING for w in loaded.warnings)


def test_invalid_json_reports_position() -> None:
    with pytest.raises(FlowValidationError) as exc:
        validate_bytes(b'{"version": 1,,}')
    assert "line 1" in exc.value.issues[0].message


def test_unknown_key_rejected_with_pointer(example_data: dict[str, Any]) -> None:
    bad = mutate(example_data, lambda d: d["nodes"][0].update(childern=[]))
    assert any(i.startswith("/nodes/0/childern") for i in _issues(bad))


def test_bad_slug_and_timezone(example_data: dict[str, Any]) -> None:
    def fn(d: dict[str, Any]) -> None:
        d["nodes"][0]["id"] = "Not A Slug"
        d["profile"]["timezone"] = "Mars/Olympus"

    issues = _issues(mutate(example_data, fn))
    assert any(i.startswith("/nodes/0/id") for i in issues)
    assert any(i.startswith("/profile/timezone") and "Mars" in i for i in issues)


def test_nested_kind_must_be_group_or_action(example_data: dict[str, Any]) -> None:
    bad = mutate(
        example_data,
        lambda d: d["nodes"][0]["children"].append(
            {"id": "x", "kind": "trigger", "title": "t", "children": [{"ref": "halt-check"}]}
        ),
    )
    assert _issues(bad)


def test_semantic_errors_reported_together(example_data: dict[str, Any]) -> None:
    def fn(d: dict[str, Any]) -> None:
        d["nodes"][0]["children"].append({"ref": "nope"})
        d["nodes"][1]["gate"] = {"rule": "missing"}
        d["greetings"].append("Hi {nam}")
        d["shared_actions"].append(dict(d["shared_actions"][0]))
        d["rules"].append(dict(d["rules"][0]))
        d["reasons"].append(dict(d["reasons"][0]))

    issues = " | ".join(_issues(mutate(example_data, fn)))
    for expected in (
        "ref 'nope' does not match",
        "unknown rule 'missing'",
        "unknown placeholder",
        "duplicate id 'halt-check'",
        "duplicate rule id",
        "duplicate reason id",
    ):
        assert expected in issues


def test_ref_to_trigger_rejected(example_data: dict[str, Any]) -> None:
    bad = mutate(
        example_data, lambda d: d["nodes"][0]["children"].append({"ref": "unexpected-cue"})
    )
    assert any("points at a trigger" in i for i in _issues(bad))


def test_reference_cycle_detected(example_data: dict[str, Any]) -> None:
    # gated-urge > basics (group) > ref basics
    bad = mutate(
        example_data, lambda d: d["nodes"][1]["children"][1]["children"].append({"ref": "basics"})
    )
    assert any("reference cycle" in i for i in _issues(bad))


def test_depth_limit(example_data: dict[str, Any]) -> None:
    leaf: dict[str, Any] = {"id": "leaf", "kind": "action", "title": "leaf"}
    node = leaf
    for level in range(MAX_DEPTH):  # trigger + MAX_DEPTH nested levels = one too many
        node = {"id": f"g{level}", "kind": "group", "title": "g", "children": [node]}
    bad = mutate(example_data, lambda d: d["nodes"][0]["children"].append(node))
    assert any(f"limit is {MAX_DEPTH}" in i for i in _issues(bad))


def test_depth_limit_counts_through_refs(example_data: dict[str, Any]) -> None:
    def fn(d: dict[str, Any]) -> None:
        deep = {
            "id": "deep",
            "kind": "group",
            "title": "d",
            "children": [
                {"id": "deeper", "kind": "group", "title": "d", "children": [{"ref": "basics"}]}
            ],
        }
        d["nodes"][0]["children"].append(deep)  # strong-urge > deep > deeper > basics > halt-check

    assert any("limit" in i for i in _issues(mutate(example_data, fn)))


def test_unused_shared_action_is_only_a_warning(example_data: dict[str, Any]) -> None:
    ok = mutate(
        example_data,
        lambda d: d["shared_actions"].append({"id": "spare", "kind": "action", "title": "Spare"}),
    )
    loaded = validate_bytes(json.dumps(ok).encode())
    assert any("spare" in w.message for w in loaded.warnings)
