"""The swells, breaks and principles that ship inside crest, and how they layer under a config."""

import re
import shutil
from collections.abc import Iterator
from pathlib import Path

import pytest
import yaml
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from api.conftest import SRC, SignedInClient, patch, put
from crest.bootstrap import boot
from crest.config.builtin import BUILTIN_DIR, load_builtin
from crest.config.validator import ConfigValidationError
from crest.db import make_session_factory
from crest.main import create_app
from crest.models.break_ import Break
from crest.models.config_version import ConfigVersion
from crest.models.enums.break_type import BreakType
from crest.models.enums.config_source import ConfigSource
from crest.models.swell import Swell
from crest.settings import Settings

V1 = "/api/v1"
ICON_DIR = SRC.parent / "client/src/app/shared/ui/icon"
BUILTIN_SWELLS = ["bored", "late-night", "stressed", "caught-off-guard", "lonely", "worn-out"]


@pytest.fixture
def bare(settings: Settings, tmp_path: Path) -> Settings:
    """No config files at all: only what ships with crest."""
    return settings.model_copy(update={"config_mode": "app", "config_dir": tmp_path / "mine"})


@pytest.fixture
def bare_client(bare: Settings) -> Iterator[TestClient]:
    with SignedInClient(create_app(bare)) as c:
        yield c


# ---- the files themselves --------------------------------------------------------------------


def test_the_built_ins_are_valid_and_clean() -> None:
    shipped = load_builtin()  # raises on any error, and on any warning
    assert len(shipped.swells) >= 7 and shipped.breaks and shipped.principles


def test_the_built_in_folder_is_items_only_and_stems_match_ids() -> None:
    assert not (BUILTIN_DIR / "crest.yaml").exists()
    for path in BUILTIN_DIR.rglob("*.yaml"):
        stem = path.name.split(".")[-3]
        assert yaml.safe_load(path.read_text())["id"] == stem, path


def test_every_built_in_break_is_offered() -> None:
    shipped = load_builtin()
    offered = {r.id for s in shipped.swells for r in s.breaks}
    # A contact break is offered per person (the Support page), so no swell lists it.
    listed = {b.id for b in shipped.breaks if b.type is not BreakType.TRUSTED_CONTACT}
    assert listed <= offered


def test_every_built_in_icon_can_be_drawn() -> None:
    shipped = load_builtin()
    source = "\n".join((ICON_DIR / f"{n}.ts").read_text() for n in ("icon-set", "choice-icons"))
    available = set(re.findall(r"^  '?([\w-]+)'?:", source, re.M))
    used = {i.icon for i in (*shipped.swells, *shipped.breaks) if i.icon}
    assert used and used <= available, used - available


def test_a_broken_built_in_names_its_file(tmp_path: Path) -> None:
    root = tmp_path / "builtin"
    shutil.copytree(BUILTIN_DIR, root)
    patch(root / "swells/10.bored.swell.yaml", lambda d: d["breaks"].append({"id": "nope"}))
    with pytest.raises(ConfigValidationError) as e:
        load_builtin(root)
    assert "builtin/swells/10.bored.swell.yaml" in str(e.value)


# ---- the first start -------------------------------------------------------------------------


def test_a_first_start_with_no_config_has_everything_ready(bare_client: TestClient) -> None:
    swells = [s["id"] for s in bare_client.get(f"{V1}/swells").json()["swells"]]
    assert swells == [s.id for s in load_builtin().swells]
    picked = bare_client.get(f"{V1}/swells/lonely").json()
    assert [b["id"] for b in picked["breaks"]] == [
        "call-a-friend",
        "surf-the-urge",
        "write-it-down",
    ]
    assert {p["id"] for p in bare_client.get(f"{V1}/principles?scope=global").json()} >= {
        "urges-pass"
    }


def test_boot_syncs_as_builtin_and_is_idempotent(bare: Settings) -> None:
    from crest.db import make_engine

    engine = make_engine(bare)
    factory = make_session_factory(engine)
    first = boot(bare, engine, factory)
    again = boot(bare, engine, factory)
    assert first.sync.created and not again.sync.created
    assert again.sync.archived == {"swells": 0, "breaks": 0, "principles": 0}
    with factory() as s:
        version = s.get(ConfigVersion, first.sync.config_version_id)
        assert version is not None and version.source is ConfigSource.BUILTIN
    engine.dispose()


# ---- layering --------------------------------------------------------------------------------


def files_client(settings: Settings, config_dir: Path) -> TestClient:
    return SignedInClient(create_app(settings.model_copy(update={"config_dir": config_dir})))


def test_a_file_with_a_built_in_id_replaces_it_and_removing_it_brings_it_back(
    settings: Settings, tmp_path: Path
) -> None:
    root = tmp_path / "cfg"
    root.mkdir()
    (root / "crest.yaml").write_text(
        yaml.safe_dump({"profile": {"name": "A"}, "greetings": ["hi"]})
    )
    override = put(root, "break", "cold-water", {"name": "My own splash", "minutes": 1})
    with files_client(settings, root) as c:
        shown = c.get(f"{V1}/breaks/cold-water").json()["chosen"]
        assert shown["name"] == "My own splash"
        shape = c.get(f"{V1}/shape").json()["items"]["breaks"]
        assert [i["origin"] for i in shape if i["id"] == "cold-water"] == ["file"]
    override.unlink()
    with files_client(settings, root) as c:
        assert c.get(f"{V1}/breaks/cold-water").json()["chosen"]["name"] != "My own splash"
        shape = c.get(f"{V1}/shape").json()["items"]["breaks"]
        assert [i["origin"] for i in shape if i["id"] == "cold-water"] == ["builtin"]


def test_file_swells_come_first_and_can_list_built_in_breaks(
    settings: Settings, tmp_path: Path
) -> None:
    root = tmp_path / "cfg"
    root.mkdir()
    (root / "crest.yaml").write_text(
        yaml.safe_dump({"profile": {"name": "A"}, "greetings": ["hi"]})
    )
    put(root, "swell", "mine", {"name": "Mine", "breaks": [{"id": "stretch"}]})
    with files_client(settings, root) as c:
        swells = [s["id"] for s in c.get(f"{V1}/swells").json()["swells"]]
        assert swells[0] == "mine" and "bored" in swells
        assert [b["id"] for b in c.get(f"{V1}/swells/mine").json()["breaks"]] == ["stretch"]


def test_a_changed_built_in_is_a_new_version_and_a_removed_one_is_archived(
    bare: Settings, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from crest.db import make_engine

    root = tmp_path / "shipped"
    shutil.copytree(BUILTIN_DIR, root)
    monkeypatch.setattr("crest.bootstrap.load_builtin", lambda: load_builtin(root))
    engine = make_engine(bare)
    factory = make_session_factory(engine)
    boot(bare, engine, factory)

    patch(
        root / "breaks/50.cold-water.break.yaml", lambda d: d.update(description="Fresher words.")
    )
    changed = boot(bare, engine, factory)
    assert changed.sync.created  # a release that rewords a built-in is a new config version
    with factory() as s:
        assert _break(s, "cold-water").description == "Fresher words."

    (root / "swells/70.riding-high.swell.yaml").unlink()
    (root / "breaks/120.change-rooms.break.yaml").unlink()
    gone = boot(bare, engine, factory)
    assert gone.sync.archived["swells"] == 1 and gone.sync.archived["breaks"] == 1
    with factory() as s:
        riding = s.get(Swell, "riding-high")
        assert riding is not None and riding.archived_at is not None  # history still resolves
    engine.dispose()


def _break(session: Session, break_id: str) -> Break:
    found = session.get(Break, break_id)
    assert found is not None
    return found


def test_the_shipped_example_config_is_valid_on_top_of_the_built_ins() -> None:
    from api.conftest import EXAMPLE
    from crest.config.validator import validate_dir

    loaded = validate_dir(EXAMPLE, load_builtin())
    assert loaded.warnings == []
    assert [s.id for s in loaded.bundle.swells] == ["after-work"]
    # one replaces a built-in; one joins the built-in "bored" swell from its own side
    assert [b.id for b in loaded.bundle.breaks] == ["cold-water", "sit-outside"]


def test_a_dir_that_lists_a_built_in_break_needs_the_built_ins_to_validate(
    tmp_path: Path,
) -> None:
    from api.conftest import EXAMPLE

    root = tmp_path / "cfg"
    shutil.copytree(EXAMPLE, root)
    from crest.config.validator import validate_dir

    with pytest.raises(ConfigValidationError, match="unknown break 'short-walk'"):
        validate_dir(root)  # alone it can't see the built-in break; on top of them it can
    validate_dir(root, load_builtin())


def test_the_validate_endpoint_lets_a_payload_list_a_built_in_break(
    bare_client: TestClient,
) -> None:
    body = {
        "crest": {"profile": {"name": "A"}, "greetings": ["hi"]},
        "swells": [{"id": "mine", "name": "Mine", "breaks": [{"id": "short-walk"}]}],
    }
    res = bare_client.post(f"{V1}/config/validate", json=body)
    assert res.status_code == 200 and res.json()["valid"] is True
    body["swells"][0]["breaks"] = [{"id": "no-such-break"}]  # type: ignore[index]
    assert bare_client.post(f"{V1}/config/validate", json=body).json()["valid"] is False


def test_the_built_in_game_break_is_typed_and_offered() -> None:
    shipped = load_builtin()
    game = next(b for b in shipped.breaks if b.id == "play-a-game")
    assert game.type is BreakType.GAME and game.games == []
    bored = next(s for s in shipped.swells if s.id == "bored")
    assert "play-a-game" in {r.id for r in bored.breaks}
