"""Files and the app side by side: two-ended links, app items fitting around the files, an optional
crest.yaml, and scoped export."""

import io
import zipfile
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from typer.testing import CliRunner

from crest.bootstrap import ConfigNotFound
from crest.cli import app as cli
from crest.config.builtin import load_builtin
from crest.config.directions import build_directions
from crest.config.validator import ConfigValidationError, validate_dir
from crest.main import create_app
from crest.models.config_item import ConfigItem
from crest.settings import Settings
from tests.conftest import SignedInClient, patch, put
from tests.test_shape import BASE

V1 = "/api/v1"


def boot_client(settings: Settings) -> TestClient:
    return SignedInClient(create_app(settings))


@pytest.fixture
def files_settings(settings: Settings, config_dir: Path) -> Settings:
    return settings.model_copy(update={"config_dir": config_dir})


@pytest.fixture
def client(files_settings: Settings) -> Iterator[TestClient]:
    with boot_client(files_settings) as c:
        yield c


def post(c: TestClient, kind: str, data: dict[str, Any]) -> Any:
    return c.post(f"{V1}/shape/{kind}", json=data)


def overview(c: TestClient) -> dict[str, Any]:
    return c.get(f"{V1}/shape").json()


def item(c: TestClient, kind: str, item_id: str) -> dict[str, Any]:
    return next(i for i in overview(c)["items"][f"{kind}s"] if i["id"] == item_id)


def breaks_of(c: TestClient, swell: str) -> list[str]:
    return [b["id"] for b in c.get(f"{V1}/swells/{swell}").json()["breaks"]]


def stored(c: TestClient, kind: str, item_id: str) -> dict[str, Any]:
    with c.app.state.session_factory() as db:  # type: ignore[attr-defined]
        row = db.get(ConfigItem, (kind, item_id))
        assert row is not None
        return row.data


# ---- two-ended links -------------------------------------------------------------------------


def test_an_app_break_joins_a_file_swell_and_shows_in_a_wave(client: TestClient) -> None:
    before = breaks_of(client, "bored")
    res = post(
        client, "break", {"id": "porch", "name": "Sit on the porch", "swells": [{"id": "bored"}]}
    )
    assert res.status_code == 201
    assert breaks_of(client, "bored") == [*before, "porch"]
    bored = item(client, "swell", "bored")
    assert bored["links"][-1] == "break:porch" and bored["joined"] == ["break:porch"]
    assert bored["data"]["breaks"] and "porch" not in str(bored["data"])  # the file is untouched


def test_a_swell_may_have_no_breaks_when_one_joins_it(client: TestClient) -> None:
    bare = {"id": "bare", "name": "Bare"}
    refused = post(client, "swell", bare)
    assert refused.status_code == 422
    issue = refused.json()["issues"][0]
    assert issue["item"] == "swell:bare" and "needs at least one break" in issue["message"]

    joiner = {"id": "joiner", "name": "Joiner", "swells": [{"id": "bare"}]}
    assert post(client, "break", joiner).status_code == 422  # no such swell yet
    assert post(client, "break", {"id": "other", "name": "Other"}).status_code == 201
    assert post(client, "swell", {**bare, "breaks": [{"id": "other"}]}).status_code == 201
    assert post(client, "break", joiner).status_code == 201
    assert breaks_of(client, "bare") == ["other", "joiner"]


def test_an_app_principle_joins_a_file_break(client: TestClient) -> None:
    res = post(
        client,
        "principle",
        {"id": "slow-down", "name": "Slow down", "breaks": [{"id": "short-walk"}]},
    )
    assert res.status_code == 201
    walk = client.get(f"{V1}/breaks/short-walk").json()
    assert "slow-down" in [p["id"] for p in walk["principles"]]
    assert item(client, "break", "short-walk")["joined"] == ["principle:slow-down"]
    glob = post(
        client,
        "principle",
        {"id": "everywhere", "name": "E", "scope": "global", "breaks": [{"id": "short-walk"}]},
    )
    assert glob.status_code == 422


def test_deleting_an_app_swell_that_a_break_names_is_in_use(client: TestClient) -> None:
    post(client, "break", {"id": "base", "name": "Base"})
    post(client, "swell", {"id": "mine", "name": "Mine", "breaks": [{"id": "base"}]})
    post(client, "break", {"id": "joins", "name": "Joins", "swells": [{"id": "mine"}]})
    refused = client.delete(f"{V1}/shape/swell/mine")
    assert refused.status_code == 409 and refused.json()["code"] == "in_use"
    assert refused.json()["referrers"] == ["break:joins"]
    assert client.delete(f"{V1}/shape/break/joins").status_code == 204
    assert client.delete(f"{V1}/shape/swell/mine").status_code == 204


def test_files_cannot_depend_on_the_app(config_dir: Path) -> None:
    put(config_dir, "break", "file-break", {"name": "F", "swells": [{"id": "app-only"}]})
    with pytest.raises(ConfigValidationError) as e:
        validate_dir(config_dir, load_builtin())
    assert any("unknown swell 'app-only'" in str(i) for i in e.value.issues)


def test_a_file_swell_that_names_an_app_only_break_stops_boot(
    files_settings: Settings, config_dir: Path
) -> None:
    with boot_client(files_settings) as c:
        post(c, "break", {"id": "app-only", "name": "App only"})
    patch(
        config_dir / "swells/10.bored.swell.yaml",
        lambda d: d["breaks"].append({"id": "app-only"}),
    )
    with pytest.raises(ConfigValidationError), boot_client(files_settings):
        pass


# ---- app items fit around the files ----------------------------------------------------------


def seeded(settings: Settings, config_dir: Path) -> None:
    """Files hold break `a` and `b`; the app holds swell `mine` using both."""
    put(config_dir, "break", "a", {"name": "A"})
    put(config_dir, "break", "b", {"name": "B"})
    with boot_client(settings) as c:
        res = post(c, "swell", {"id": "mine", "name": "Mine", "breaks": [{"id": "a"}, {"id": "b"}]})
        assert res.status_code == 201


def test_a_missing_file_break_is_left_out_and_comes_back(
    files_settings: Settings, config_dir: Path
) -> None:
    seeded(files_settings, config_dir)
    gone = config_dir / "breaks/b.break.yaml"
    text = gone.read_text()
    gone.unlink()
    with boot_client(files_settings) as c:  # boots: files did not break the app
        assert breaks_of(c, "mine") == ["a"]
        assert [b["id"] for b in stored(c, "swell", "mine")["breaks"]] == ["a", "b"]
        assert any(
            "is gone" in i["message"] and i["item"] == "swell:mine" for i in overview(c)["issues"]
        )
    gone.write_text(text)
    with boot_client(files_settings) as c:
        assert breaks_of(c, "mine") == ["a", "b"]


def test_an_app_swell_left_without_breaks_is_set_aside_then_returns(
    files_settings: Settings, config_dir: Path
) -> None:
    put(config_dir, "break", "b", {"name": "B"})
    with boot_client(files_settings) as c:
        assert (
            post(c, "swell", {"id": "solo", "name": "Solo", "breaks": [{"id": "b"}]}).status_code
            == 201
        )
    gone = config_dir / "breaks/b.break.yaml"
    text = gone.read_text()
    gone.unlink()
    with boot_client(files_settings) as c:
        solo = item(c, "swell", "solo")
        assert solo["status"] == "set_aside" and solo["links"] == []
        issues = [i for i in overview(c)["issues"] if i["item"] == "swell:solo"]
        assert issues and all(i["severity"] == "error" or "gone" in i["message"] for i in issues)
        assert "solo" not in [s["id"] for s in c.get(f"{V1}/swells").json()["swells"]]
        from crest.models.swell import Swell

        with c.app.state.session_factory() as db:  # type: ignore[attr-defined]
            row = db.get(Swell, "solo")
            assert row is not None and row.archived_at is not None
    gone.write_text(text)
    with boot_client(files_settings) as c:
        assert item(c, "swell", "solo")["status"] == "ok"
        assert breaks_of(c, "solo") == ["b"]
        from crest.models.swell import Swell

        with c.app.state.session_factory() as db:  # type: ignore[attr-defined]
            row = db.get(Swell, "solo")
            assert row is not None and row.archived_at is None


def test_setting_a_swell_aside_loses_the_link_from_a_break_that_joined_it(
    files_settings: Settings,
) -> None:
    with boot_client(files_settings) as c:
        post(c, "swell", {"id": "s", "name": "S", "breaks": [{"id": "short-walk"}]})
        post(c, "break", {"id": "joiner", "name": "J", "swells": [{"id": "s"}]})
        with c.app.state.session_factory() as db:  # type: ignore[attr-defined]
            row = db.get(ConfigItem, ("swell", "s"))
            assert row is not None
            row.data = {**row.data, "icon": "Not An Icon"}  # damaged outside the API
            db.commit()
    with boot_client(files_settings) as c:
        assert item(c, "swell", "s")["status"] == "set_aside"
        joiner = item(c, "break", "joiner")
        assert joiner["status"] == "ok"  # a break needs no swell
        assert stored(c, "break", "joiner")["swells"] == [{"id": "s"}]
        msgs = [i["message"] for i in overview(c)["issues"] if i["item"] == "break:joiner"]
        assert any("swell 's' is gone" in m for m in msgs)


def test_a_bad_write_is_refused_even_while_another_item_is_set_aside(
    files_settings: Settings, config_dir: Path
) -> None:
    put(config_dir, "break", "b", {"name": "B"})
    with boot_client(files_settings) as c:
        post(c, "swell", {"id": "solo", "name": "Solo", "breaks": [{"id": "b"}]})
    (config_dir / "breaks/b.break.yaml").unlink()
    with boot_client(files_settings) as c:
        assert item(c, "swell", "solo")["status"] == "set_aside"
        res = post(c, "swell", {"id": "new", "name": "New", "breaks": [{"id": "nope"}]})
        assert res.status_code == 422 and res.json()["issues"][0]["item"] == "swell:new"
        assert post(c, "break", {"id": "fine", "name": "Fine"}).status_code == 201  # not blocked
        assert item(c, "swell", "solo")["status"] == "set_aside"


def test_a_write_that_would_set_another_item_aside_is_refused(client: TestClient) -> None:
    post(client, "break", {"id": "base", "name": "Base"})
    post(client, "swell", {"id": "thin", "name": "Thin"} | {"breaks": [{"id": "base"}]})
    post(client, "break", {"id": "joins", "name": "J", "swells": [{"id": "thin"}]})
    # take the swell's own link away: only `joins` keeps it alive
    ok = client.put(f"{V1}/shape/swell/thin", json={"id": "thin", "name": "Thin"})
    assert ok.status_code == 200
    # now dropping `joins`' swells would leave `thin` empty
    res = client.put(f"{V1}/shape/break/joins", json={"id": "joins", "name": "J"})
    assert res.status_code == 422 and res.json()["issues"][0]["item"] == "swell:thin"
    assert item(client, "swell", "thin")["status"] == "ok"


# ---- crest.yaml is optional ------------------------------------------------------------------


def items_only_dir(settings: Settings, tmp_path: Path) -> Settings:
    root = tmp_path / "partial"
    root.mkdir(exist_ok=True)
    put(root, "break", "calm", {"name": "Stay calm"})
    put(root, "swell", "tense", {"name": "Tense", "breaks": [{"id": "calm"}]})
    return settings.model_copy(update={"config_dir": root})


def test_a_dir_without_crest_yaml_leaves_the_settings_to_the_app(
    settings: Settings, tmp_path: Path
) -> None:
    with boot_client(items_only_dir(settings, tmp_path)) as c:
        body = overview(c)
        assert body["mode"] == "files" and body["items"]["crest"]["origin"] == "app"
        assert item(c, "swell", "tense")["origin"] == "file"
        data = {
            "greetings": ["Hello {name}."],
            "check_back_minutes": 30,
        }
        assert c.put(f"{V1}/shape/crest/crest", json=data).status_code == 200
        assert c.get(f"{V1}/profile").json()["check_back_minutes"] == 30
    with boot_client(items_only_dir(settings, tmp_path)) as c:  # the app's settings survive a boot
        assert c.get(f"{V1}/profile").json()["check_back_minutes"] == 30
        assert overview(c)["items"]["crest"]["origin"] == "app"


def test_with_crest_yaml_the_settings_stay_locked(client: TestClient) -> None:
    res = client.put(f"{V1}/shape/crest/crest", json=item_crest(client))
    assert res.status_code == 409 and res.json()["code"] == "read_only"


def item_crest(c: TestClient) -> dict[str, Any]:
    return overview(c)["items"]["crest"]["data"]


def test_adding_crest_yaml_later_adopts_the_app_settings(
    settings: Settings, tmp_path: Path
) -> None:
    cfg = items_only_dir(settings, tmp_path)
    with boot_client(cfg) as c:
        c.put(
            f"{V1}/shape/crest/crest",
            json={"greetings": ["Hi."], "check_back_minutes": 30},
        )
    (cfg.config_dir / "crest.yaml").write_text("check_back_minutes: 40\ngreetings:\n  - Hello.\n")
    with boot_client(cfg) as c:
        assert overview(c)["items"]["crest"]["origin"] == "file"
        assert c.get(f"{V1}/profile").json()["check_back_minutes"] == 40
        with c.app.state.session_factory() as db:  # type: ignore[attr-defined]
            assert db.get(ConfigItem, ("crest", "crest")) is None


def test_a_dir_with_only_item_folders_counts_as_found(settings: Settings, tmp_path: Path) -> None:
    from crest.bootstrap import resolve_config_dir

    root = tmp_path / "just-breaks"
    root.mkdir()
    put(root, "break", "calm", {"name": "Stay calm"})
    assert resolve_config_dir(settings.model_copy(update={"config_dir": root})) == root


def test_prod_still_refuses_a_dir_with_nothing_in_it(settings: Settings, tmp_path: Path) -> None:
    (tmp_path / "empty").mkdir()
    prod = settings.model_copy(update={"env": "prod", "config_dir": tmp_path / "empty"})
    prod = prod.model_copy(update={"config_mode": "files"})
    with pytest.raises(ConfigNotFound, match="config not found"), boot_client(prod):
        pass


def test_the_cli_validates_a_dir_without_crest_yaml(settings: Settings, tmp_path: Path) -> None:
    cfg = items_only_dir(settings, tmp_path)
    result = CliRunner().invoke(cli, ["validate", str(cfg.config_dir)])
    assert result.exit_code == 0, result.output
    nothing = CliRunner().invoke(cli, ["validate", str(tmp_path / "nowhere")])
    assert nothing.exit_code == 1


# ---- scoped export ---------------------------------------------------------------------------


def test_export_scope_app_holds_only_what_was_made_here(client: TestClient, tmp_path: Path) -> None:
    post(client, "break", {"id": "porch", "name": "Porch", "swells": [{"id": "bored"}]})
    post(client, "swell", {"id": "mine", "name": "Mine", "breaks": [{"id": "porch"}]})
    body = client.get(f"{V1}/shape/export", params={"scope": "app"}).json()
    assert body["scope"] == "app" and body["zip_url"].endswith("export.zip?scope=app")
    paths = [f["path"] for f in body["files"]]
    assert "crest.yaml" not in paths  # the files own the settings
    assert sorted(p for p in paths if p.startswith("breaks/")) == ["breaks/90.porch.break.yaml"]
    assert [p for p in paths if p.startswith("swells/")] == ["swells/50.mine.swell.yaml"]
    assert "next to the files already there" in " ".join(body["directions"])

    zipped = zipfile.ZipFile(io.BytesIO(client.get(f"{V1}/shape/export.zip?scope=app").content))
    assert sorted(zipped.namelist()) == sorted(paths)

    everything = client.get(f"{V1}/shape/export").json()
    assert "crest.yaml" in [f["path"] for f in everything["files"]] and everything["scope"] == "all"


def test_scope_app_round_trips_next_to_the_files(
    client: TestClient, tmp_path: Path, config_dir: Path
) -> None:
    before = breaks_of(client, "bored")
    post(client, "break", {"id": "porch", "name": "Porch", "swells": [{"id": "bored"}]})
    body = client.get(f"{V1}/shape/export", params={"scope": "app"}).json()
    merged = tmp_path / "merged"
    import shutil

    shutil.copytree(config_dir, merged)
    for f in body["files"]:
        (merged / f["path"]).write_text(f["yaml"])
    loaded = validate_dir(merged, load_builtin())
    assert "porch" in [b.id for b in loaded.bundle.breaks]
    assert [b.id for b in loaded.bundle.breaks][-1] == "porch"  # it sorts after the files
    # a fresh server on the merged dir adopts the app copy and links stay the same
    cfg = client.app.state.settings.model_copy(update={"config_dir": merged})  # type: ignore[attr-defined]
    with boot_client(cfg) as c2:
        assert item(c2, "break", "porch")["origin"] == "file"
        assert breaks_of(c2, "bored") == [*before, "porch"]


def test_scope_app_includes_the_crest_when_the_app_owns_it(
    settings: Settings, tmp_path: Path
) -> None:
    with boot_client(items_only_dir(settings, tmp_path)) as c:
        paths = [
            f["path"] for f in c.get(f"{V1}/shape/export", params={"scope": "app"}).json()["files"]
        ]
        assert paths == ["crest.yaml"]  # nothing else was made here


def test_directions_for_a_partial_export() -> None:
    steps = build_directions(BASE, "app")
    assert "only what you made here" in steps[0]
    assert "next to the files already there" in steps[1] and "replacing" not in steps[1]
    assert "replacing what is there" in build_directions(BASE)[1]
