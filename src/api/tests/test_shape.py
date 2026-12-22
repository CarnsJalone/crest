import io
import zipfile
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from crest.config.builtin import load_builtin
from crest.config.directions import Probe, build_directions
from crest.config.validator import validate_dir
from crest.main import create_app
from crest.models.break_ import Break
from crest.models.config_item import ConfigItem
from crest.settings import Settings
from tests.conftest import SignedInClient

V1 = "/api/v1"

BREAK = {"id": "sway", "name": "Sway side to side", "description": "Two slow minutes."}
SWELL = {
    "id": "restless",
    "name": "Restless legs",
    "breaks": [{"id": "sway"}, {"id": "short-walk"}],  # one made here, one from the files
}


def tree(root: Path) -> dict[str, str]:
    return {str(p.relative_to(root)): p.read_text() for p in sorted(root.rglob("*")) if p.is_file()}


def client_for(settings: Settings) -> TestClient:
    return SignedInClient(create_app(settings))


@pytest.fixture
def files_settings(settings: Settings, config_dir: Path) -> Settings:
    return settings.model_copy(update={"config_dir": config_dir})


@pytest.fixture
def client(files_settings: Settings) -> Iterator[TestClient]:
    with client_for(files_settings) as c:
        yield c


@pytest.fixture
def app_client(settings: Settings, tmp_path: Path) -> Iterator[TestClient]:
    empty = settings.model_copy(update={"config_mode": "app", "config_dir": tmp_path / "mine"})
    with client_for(empty) as c:
        yield c


def post(c: TestClient, kind: str, data: dict[str, Any]) -> Any:
    return c.post(f"{V1}/shape/{kind}", json=data)


def ids(c: TestClient, key: str) -> list[str]:
    return [i["id"] for i in c.get(f"{V1}/shape").json()["items"][key]]


# ---- reading ---------------------------------------------------------------------------------


def test_overview_in_files_mode_marks_files_and_what_ships_with_crest(client: TestClient) -> None:
    body = client.get(f"{V1}/shape").json()
    assert body["mode"] == "files" and body["writable"] is True
    items = [i for k in ("swells", "breaks", "principles") for i in body["items"][k]]
    assert {i["origin"] for i in items} == {"file", "builtin"}
    by_id = {i["id"]: i["origin"] for i in body["items"]["swells"]}
    assert by_id["bored"] == "file"  # a file with a built-in's id replaces it
    assert by_id["riding-high"] == "builtin"
    assert body["items"]["crest"]["origin"] == "file"
    assert list(by_id)[:4] == ["bored", "late-night", "stressed", "caught-off-guard"]  # files first


# ---- writing ---------------------------------------------------------------------------------


def test_made_items_are_live_at_once_and_can_use_file_items(client: TestClient) -> None:
    assert post(client, "break", BREAK).status_code == 201
    made = post(client, "swell", SWELL)
    assert made.status_code == 201 and made.json()["origin"] == "app"

    swells = {s["id"] for s in client.get(f"{V1}/swells").json()["swells"]}
    assert "restless" in swells  # the normal flow sees it immediately
    detail = client.get(f"{V1}/swells/restless").json()
    assert [b["id"] for b in detail["breaks"]] == ["sway", "short-walk"]
    order = ids(client, "swells")
    assert order[4] == "restless"  # after the file swells, before the built-in ones
    assert order[5:] == ["lonely", "worn-out", "riding-high"]


def test_it_cannot_change_what_comes_from_the_files(client: TestClient) -> None:
    file_break = client.get(f"{V1}/shape").json()["items"]["breaks"][0]
    put = client.put(f"{V1}/shape/break/{file_break['id']}", json=file_break["data"])
    assert put.status_code == 409 and put.json()["code"] == "read_only"
    gone = client.delete(f"{V1}/shape/break/{file_break['id']}")
    assert gone.status_code == 409 and gone.json()["code"] == "read_only"
    assert client.put(f"{V1}/shape/crest/crest", json={}).json()["code"] == "read_only"


def test_duplicate_ids_conflict_across_origins(client: TestClient) -> None:
    assert post(client, "break", {**BREAK, "id": "short-walk"}).json()["code"] == "conflict"
    assert post(client, "break", BREAK).status_code == 201
    assert post(client, "break", BREAK).status_code == 409


def test_problems_come_back_per_item_and_field_and_nothing_is_saved(client: TestClient) -> None:
    res = post(client, "swell", {**SWELL, "breaks": [{"id": "nope"}]})
    assert res.status_code == 422 and res.json()["code"] == "invalid"
    issue = res.json()["issues"][0]
    assert issue["item"] == "swell:restless" and issue["field"] == "/breaks/0/id"
    assert "restless" not in ids(client, "swells")

    bad = post(client, "break", {"id": "Bad Id", "name": "x"})
    assert bad.status_code == 422 and bad.json()["issues"][0]["field"] == "/id"


def test_update_keeps_the_id_and_changes_the_rest(client: TestClient) -> None:
    post(client, "break", BREAK)
    ok = client.put(f"{V1}/shape/break/sway", json={**BREAK, "name": "Gentle sway"})
    assert ok.status_code == 200 and ok.json()["data"]["name"] == "Gentle sway"
    saved = next(
        i for i in client.get(f"{V1}/shape").json()["items"]["breaks"] if i["id"] == "sway"
    )
    assert saved["data"]["name"] == "Gentle sway"
    renamed = client.put(f"{V1}/shape/break/sway", json={**BREAK, "id": "other"})
    assert renamed.status_code == 422
    assert (
        client.put(f"{V1}/shape/break/missing", json={**BREAK, "id": "missing"}).status_code == 404
    )


def test_delete_is_refused_while_something_uses_it(client: TestClient) -> None:
    post(client, "break", BREAK)
    post(client, "swell", SWELL)
    refused = client.delete(f"{V1}/shape/break/sway")
    assert refused.status_code == 409 and refused.json()["code"] == "in_use"
    assert refused.json()["referrers"] == ["swell:restless"]

    assert client.delete(f"{V1}/shape/swell/restless").status_code == 204
    assert client.delete(f"{V1}/shape/break/sway").status_code == 204
    assert "restless" not in {s["id"] for s in client.get(f"{V1}/swells").json()["swells"]}


def test_deleting_archives_it_so_history_still_resolves(
    client: TestClient, files_settings: Settings
) -> None:
    post(client, "break", BREAK)
    client.delete(f"{V1}/shape/break/sway")
    with client.app.state.session_factory() as db:  # type: ignore[attr-defined]
        row = db.get(Break, "sway")
        assert row is not None and row.archived_at is not None


def test_reorder_only_moves_what_you_made(client: TestClient) -> None:
    post(client, "break", BREAK)
    post(client, "break", {"id": "hum", "name": "Hum a tune"})
    mine = lambda: [i for i in ids(client, "breaks") if i in ("sway", "hum")]  # noqa: E731
    assert mine() == ["sway", "hum"]
    ok = client.post(f"{V1}/shape/break/order", json={"ids": ["hum", "sway"]})
    assert ok.status_code == 204
    assert mine() == ["hum", "sway"]
    short = client.post(f"{V1}/shape/break/order", json={"ids": ["hum"]})
    assert short.status_code == 422


def test_saving_can_be_turned_off(files_settings: Settings) -> None:
    off = files_settings.model_copy(update={"editor_writes": False})
    with client_for(off) as c:
        res = post(c, "break", BREAK)
        assert res.status_code == 409 and res.json()["code"] == "read_only"
        assert c.get(f"{V1}/shape").json()["writable"] is False


def test_the_config_dir_is_never_written(client: TestClient, config_dir: Path) -> None:
    before = tree(config_dir)
    post(client, "break", BREAK)
    post(client, "swell", SWELL)
    client.get(f"{V1}/shape/export")
    client.get(f"{V1}/shape/export.zip")
    assert tree(config_dir) == before


# ---- preview and export ----------------------------------------------------------------------


def test_preview_shows_the_yaml_and_saves_nothing(client: TestClient) -> None:
    res = client.post(f"{V1}/shape/preview", json={"kind": "break", "data": BREAK}).json()
    assert res["path"].startswith("breaks/") and res["path"].endswith(".sway.break.yaml")
    assert (
        "id: sway" in res["yaml"]
        and "$schema=" in res["yaml"]
        and not [i for i in res["issues"] if i["severity"] == "error"]
    )
    assert "sway" not in ids(client, "breaks")

    bad = client.post(
        f"{V1}/shape/preview", json={"kind": "swell", "data": {**SWELL, "breaks": [{"id": "x"}]}}
    ).json()
    assert bad["issues"] and bad["issues"][0]["field"] == "/breaks/0/id"
    junk = client.post(f"{V1}/shape/preview", json={"kind": "break", "data": {"id": "a"}}).json()
    assert junk["issues"][0]["field"] == "/name"


def test_export_round_trips_through_the_validator(client: TestClient, tmp_path: Path) -> None:
    post(client, "break", BREAK)
    post(client, "swell", SWELL)
    body = client.get(f"{V1}/shape/export").json()
    assert body["status"] == "success" and body["mode"] == "files"
    assert body["zip_url"].endswith("/api/v1/shape/export.zip")
    assert any("Unzip" in step for step in body["directions"])

    out = tmp_path / "exported"
    for f in body["files"]:
        (out / f["path"]).parent.mkdir(parents=True, exist_ok=True)
        (out / f["path"]).write_text(f["yaml"])
    exported = validate_dir(out, load_builtin())
    names = {p.name for p in out.rglob("*.yaml")}
    assert any(n.endswith(".restless.swell.yaml") for n in names)
    assert [s.id for s in exported.bundle.swells][-1] == "restless"
    assert [b.id for b in exported.bundle.breaks][-1] == "sway"
    # and the numbering is 10, 20, 30 ... in order
    assert sorted(p.name[:2] for p in (out / "swells").iterdir()) == ["10", "20", "30", "40", "50"]


def test_export_leaves_out_what_ships_with_crest(client: TestClient) -> None:
    files = {f["path"] for f in client.get(f"{V1}/shape/export").json()["files"]}
    assert any(p.endswith(".bored.swell.yaml") for p in files)  # a file override is exported
    assert not any(p.endswith(".riding-high.swell.yaml") for p in files)
    assert not any(p.endswith(".surf-the-urge.break.yaml") for p in files)


def test_built_in_items_are_read_only_and_their_ids_are_taken(client: TestClient) -> None:
    item = next(
        i for i in client.get(f"{V1}/shape").json()["items"]["swells"] if i["id"] == "lonely"
    )
    assert item["origin"] == "builtin"
    put = client.put(f"{V1}/shape/swell/lonely", json=item["data"])
    assert put.status_code == 409 and put.json()["code"] == "read_only"
    assert "built into crest" in put.json()["detail"]
    gone = client.delete(f"{V1}/shape/swell/lonely")
    assert gone.status_code == 409 and gone.json()["code"] == "read_only"
    clash = post(client, "swell", {**item["data"]})
    assert clash.status_code == 409 and clash.json()["code"] == "conflict"
    assert "built-in" in clash.json()["detail"]


def test_zip_download(client: TestClient) -> None:
    res = client.get(f"{V1}/shape/export.zip")
    assert res.headers["content-type"] == "application/zip"
    assert "crest-config.zip" in res.headers["content-disposition"]
    names = zipfile.ZipFile(io.BytesIO(res.content)).namelist()
    assert "crest.yaml" in names and any(n.startswith("swells/10.") for n in names)


# ---- app mode and adoption -------------------------------------------------------------------


def test_app_mode_starts_empty_and_is_built_from_nothing(app_client: TestClient) -> None:
    body = app_client.get(f"{V1}/shape").json()
    assert body["mode"] == "app" and body["items"]["crest"]["origin"] == "app"
    # Nothing of your own yet: what ships with crest is all there is.
    assert {i["origin"] for i in body["items"]["swells"]} == {"builtin"}

    assert post(app_client, "swell", SWELL).status_code == 422  # no such break yet
    assert post(app_client, "break", BREAK).status_code == 201
    assert post(app_client, "swell", SWELL).status_code == 201  # and it can use a built-in break
    saved = app_client.put(
        f"{V1}/shape/crest/crest",
        json={
            "greetings": ["Hello {name}."],
            "check_back_minutes": 20,
        },
    )
    assert saved.status_code == 200
    assert app_client.get(f"{V1}/profile").json()["check_back_minutes"] == 20
    assert app_client.get(f"{V1}/greeting").json()["text"] == "Hello Sam."


def test_a_file_that_ships_an_app_item_wins_on_the_next_start(
    files_settings: Settings, config_dir: Path
) -> None:
    with client_for(files_settings) as c:
        post(c, "break", BREAK)
    (config_dir / "breaks" / "90.sway.break.yaml").write_text(
        "id: sway\nname: Stretch (from the file)\n"
    )
    with client_for(files_settings) as c:
        item = next(i for i in c.get(f"{V1}/shape").json()["items"]["breaks"] if i["id"] == "sway")
        assert item["origin"] == "file" and item["data"]["name"] == "Stretch (from the file)"
        with c.app.state.session_factory() as db:  # type: ignore[attr-defined]
            assert db.scalars(select(ConfigItem)).all() == []


def test_prod_can_start_without_files_in_auto_but_not_when_files_are_required(
    settings: Settings, tmp_path: Path
) -> None:
    prod = settings.model_copy(update={"env": "prod", "config_dir": tmp_path / "none"})
    from crest.bootstrap import ConfigNotFound
    from crest.web.spa import SpaNotBuilt

    # The web app isn't built in tests, which is what stops prod: the config step passed.
    empty = prod.model_copy(update={"spa_dir": tmp_path / "no-spa"})
    with pytest.raises(SpaNotBuilt), SignedInClient(create_app(empty)):
        pass
    strict = empty.model_copy(update={"config_mode": "files"})
    with pytest.raises(ConfigNotFound), SignedInClient(create_app(strict)):
        pass


# ---- directions ------------------------------------------------------------------------------

BASE = Probe(
    mode="files",
    config_dir="/srv/crest/config",
    config_dir_exists=True,
    using_examples=False,
    in_container=False,
    container_name=None,
    git_root=None,
    git_ignored=False,
    crest_cmd="crest",
)


def text(p: Probe) -> str:
    return "\n".join(build_directions(p))


def test_directions_for_a_plain_install() -> None:
    steps = build_directions(BASE)
    assert steps[0].startswith("Unzip") and "/srv/crest/config" in steps[1]
    assert "crest validate /srv/crest/config" in text(BASE)
    assert "version control" in steps[-1]


def test_directions_for_a_container() -> None:
    p = Probe(**{**BASE.__dict__, "in_container": True, "container_name": "crest-1"})
    t = text(p)
    assert "docker exec crest-1 crest validate" in t and "docker restart crest-1" in t
    assert "-v option" in t


def test_directions_when_running_on_the_example_or_in_app_mode() -> None:
    assert "CREST_CONFIG_DIR" in text(Probe(**{**BASE.__dict__, "using_examples": True}))
    assert "no config files yet" in text(Probe(**{**BASE.__dict__, "mode": "app"}))


def test_directions_for_source_control() -> None:
    ignored = text(Probe(**{**BASE.__dict__, "git_root": "/srv/crest", "git_ignored": True}))
    assert "own private repository" in ignored and "git init" in ignored
    tracked = text(Probe(**{**BASE.__dict__, "git_root": "/srv/crest"}))
    assert "git -C /srv/crest add" in tracked


def test_an_app_game_break_saves_exports_and_keeps_its_games(app_client: TestClient) -> None:
    made = post(
        app_client,
        "break",
        {"id": "pool-time", "name": "Pool time", "type": "game", "games": ["tidepool"]},
    )
    assert made.status_code == 201, made.text
    swell = post(
        app_client, "swell", {"id": "fidgety", "name": "Fidgety", "breaks": [{"id": "pool-time"}]}
    )
    assert swell.status_code == 201, swell.text
    detail = app_client.get(f"{V1}/breaks/pool-time").json()["chosen"]
    assert detail["type"] == "game" and detail["games"] == ["tidepool"]
    exported = app_client.get(f"{V1}/shape/export").json()["files"]
    file = next(f for f in exported if f["path"].endswith("pool-time.break.yaml"))
    assert "type: game" in file["yaml"] and "tidepool" in file["yaml"]
    refused = post(app_client, "break", {"id": "bad", "name": "Bad", "games": ["current"]})
    assert refused.status_code == 422
