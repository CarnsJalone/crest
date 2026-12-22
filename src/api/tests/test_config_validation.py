import json
from pathlib import Path

import pytest
import yaml

from crest.config.builtin import BUILTIN_DIR
from crest.config.model import KINDS, json_schema
from crest.config.validator import (
    ConfigValidationError,
    Severity,
    validate_dir,
    validate_payload,
)
from tests.conftest import EXAMPLE, FIXTURE, SRC, patch, put


def errors(root: Path) -> list[str]:
    with pytest.raises(ConfigValidationError) as e:
        validate_dir(root)
    return [str(i) for i in e.value.issues]


def test_fixture_is_valid_and_clean() -> None:
    loaded = validate_dir(FIXTURE)
    assert (len(loaded.bundle.swells), len(loaded.bundle.breaks)) == (4, 8)
    assert loaded.warnings == []
    assert any(not s.intensity for s in loaded.bundle.swells)  # one swell turns intensity off
    shared = [
        b
        for b in loaded.bundle.breaks
        if sum(b.id == r.id for s in loaded.bundle.swells for r in s.breaks) > 1
    ]
    assert shared  # at least one break is offered by several swells


def test_numeric_prefix_orders_then_name(config_dir: Path) -> None:
    put(config_dir, "swell", "zeta", {"name": "Z", "breaks": [{"id": "cold-water"}]})
    put(config_dir, "swell", "alpha", {"name": "A", "breaks": [{"id": "cold-water"}]})
    put(config_dir, "swell", "first", {"name": "F", "breaks": [{"id": "cold-water"}]}, prefix=1)
    ids = [s.id for s in validate_dir(config_dir).bundle.swells]
    assert ids[0] == "first" and ids[-2:] == ["alpha", "zeta"]
    assert ids[1:-2] == ["bored", "late-night", "stressed", "caught-off-guard"]


def test_filename_id_mismatch_only_warns(config_dir: Path) -> None:
    (config_dir / "breaks/60.box-breathing.break.yaml").rename(
        config_dir / "breaks/60.box.break.yaml"
    )
    warnings = validate_dir(config_dir).warnings
    assert [w.severity for w in warnings] == [Severity.WARNING]
    assert "filename says 'box'" in str(warnings[0])


def test_duplicate_yaml_keys_rejected(config_dir: Path) -> None:
    path = config_dir / "breaks/50.cold-water.break.yaml"
    path.write_text(path.read_text() + "name: Sneaky second name\n")
    msgs = errors(config_dir)  # the broken file is skipped, so its references dangle too
    assert any("duplicate key 'name'" in m and "50.cold-water.break.yaml" in m for m in msgs)


def test_unknown_keys_and_types_rejected(config_dir: Path) -> None:
    patch(config_dir / "swells/10.bored.swell.yaml", lambda d: d.update(brakes=[]))
    patch(config_dir / "swells/20.late-night.swell.yaml", lambda d: d.update(intensity="maybe"))
    msgs = errors(config_dir)
    assert any("/brakes: Extra inputs" in m for m in msgs)
    assert any("/intensity" in m for m in msgs)


def test_bad_filenames_and_empty_files(config_dir: Path) -> None:
    (config_dir / "swells/notes.txt").write_text("hi")
    (config_dir / "breaks/70.wrong-suffix.swell.yaml").write_text("id: x\n")
    (config_dir / "principles/10.empty.principle.yaml").write_text("")
    (config_dir / "swells/.hidden").write_text("ignored")
    msgs = errors(config_dir)
    assert any("notes.txt: expected [N.]name.swell.yaml" in m for m in msgs)
    assert any("wrong-suffix.swell.yaml: expected [N.]name.break.yaml" in m for m in msgs)
    assert any("empty.principle.yaml: expected a mapping" in m for m in msgs)
    assert not any(".hidden" in m for m in msgs)


def test_reference_errors(config_dir: Path) -> None:
    patch(
        config_dir / "swells/10.bored.swell.yaml",
        lambda d: d["breaks"].extend([{"id": "ghost"}, {"id": "short-walk"}]),
    )
    patch(
        config_dir / "breaks/10.short-walk.break.yaml",
        lambda d: d["principles"].append({"id": "nope"}),
    )
    put(config_dir, "break", "cold-water", {"name": "Duplicate id elsewhere"}, prefix=99)
    msgs = errors(config_dir)
    assert any("/breaks/4/id: unknown break 'ghost'" in m for m in msgs)
    assert any("/breaks/5/id: 'short-walk' is listed twice" in m for m in msgs)
    assert any("unknown principle 'nope'" in m for m in msgs)
    assert any("duplicate break id 'cold-water'" in m for m in msgs)


def test_structure_errors(config_dir: Path) -> None:
    for f in (config_dir / "swells").iterdir():
        f.unlink()
    assert any("at least one swell is required" in m for m in errors(config_dir))
    put(config_dir, "swell", "lonely", {"name": "Lonely", "breaks": []})
    assert any("/breaks:" in m for m in errors(config_dir))
    (config_dir / "crest.yaml").unlink()
    assert any("crest.yaml: missing" in m for m in errors(config_dir))


def test_crest_yaml_rules(config_dir: Path) -> None:
    patch(config_dir / "crest.yaml", lambda d: d["profile"].update(timezone="Mars/Olympus"))
    patch(config_dir / "crest.yaml", lambda d: d.update(greetings=[], check_back_minutes=0))
    msgs = errors(config_dir)
    assert any("unknown IANA timezone" in m for m in msgs)
    assert any("/greetings" in m for m in msgs) and any("/check_back_minutes" in m for m in msgs)


def test_warnings(config_dir: Path) -> None:
    put(
        config_dir,
        "break",
        "unused",
        {"name": "Never offered", "principles": [{"id": "urges-pass"}]},
    )
    put(config_dir, "principle", "orphan", {"name": "Never shown"})
    msgs = [str(w) for w in validate_dir(config_dir).warnings]
    assert any("unused" in m and "never used by any swell" in m for m in msgs)
    assert any("'urges-pass' is global, so it already shows everywhere" in m for m in msgs)
    assert any("orphan" in m and "never shows" in m for m in msgs)


def test_payload_validation_uses_pointers() -> None:
    good = {
        "crest": {"profile": {"name": "A"}, "greetings": ["hi"]},
        "swells": [{"id": "s", "name": "S", "breaks": [{"id": "b"}]}],
        "breaks": [{"id": "b", "name": "B"}],
        "principles": [],
    }
    bundle, issues = validate_payload(good)
    assert bundle is not None and issues == []
    bad = json.loads(json.dumps(good))
    bad["swells"][0]["breaks"].append({"id": "x"})
    bad["breaks"][0]["name"] = ""
    bundle, issues = validate_payload(bad)
    assert bundle is None and issues[0].where == "/breaks/0/name"
    bad["breaks"][0]["name"] = "B"
    _, issues = validate_payload(bad)
    assert issues[0].where == "/swells/0" and "unknown break 'x'" in issues[0].message
    assert validate_payload([])[1][0].message == "expected an object"


def test_sha_changes_with_content_not_with_filenames(config_dir: Path) -> None:
    before = validate_dir(config_dir).sha256
    (config_dir / "breaks/80.name-five-things.break.yaml").rename(
        config_dir / "breaks/81.name-five-things.break.yaml"
    )
    assert validate_dir(config_dir).sha256 == before
    patch(
        config_dir / "breaks/50.cold-water.break.yaml",
        lambda d: d.update(name="Cold water, quickly"),
    )
    assert validate_dir(config_dir).sha256 != before


def test_committed_schemas_are_current() -> None:
    for kind in KINDS:
        committed = json.loads((SRC / "schema" / f"{kind}.schema.json").read_text())
        assert committed == json_schema(kind), f"run: uv run crest schema --write schema ({kind})"


def test_example_files_point_at_their_schema() -> None:
    for path in [*EXAMPLE.rglob("*.yaml"), *BUILTIN_DIR.rglob("*.yaml")]:
        first = path.read_text().splitlines()[0]
        kind = "crest" if path.name == "crest.yaml" else path.name.split(".")[-2]
        assert first.endswith(f"/schema/{kind}.schema.json"), path
        assert yaml.safe_load(path.read_text())  # and it parses
