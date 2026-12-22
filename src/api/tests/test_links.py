"""Links made in the app: where each one is written, how it comes off, and how it exports."""

import io
import shutil
import zipfile
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
import yaml
from fastapi.testclient import TestClient

from crest.config.builtin import load_builtin
from crest.config.effective import LINK_KIND, AppItem, link_id, merge
from crest.main import create_app
from crest.models.config_item import ConfigItem
from crest.settings import Settings
from tests.conftest import SignedInClient, patch, put
from tests.test_side_by_side import V1, breaks_of, item, post, stored

LOCKED_BREAK = "stretch"  # built into crest, not in the fixture files


def boot_client(settings: Settings) -> TestClient:
    return SignedInClient(create_app(settings))


@pytest.fixture
def files_settings(settings: Settings, config_dir: Path) -> Settings:
    return settings.model_copy(update={"config_dir": config_dir})


@pytest.fixture
def client(files_settings: Settings) -> Iterator[TestClient]:
    with boot_client(files_settings) as c:
        yield c


def link(c: TestClient, owner: str, target: str) -> Any:
    return c.post(f"{V1}/shape/links", json={"from": owner, "to": target})


def unlink(c: TestClient, owner: str, target: str) -> Any:
    return c.delete(f"{V1}/shape/links", params={"from": owner, "to": target})


def link_rows(c: TestClient) -> list[tuple[str, dict[str, Any]]]:
    with c.app.state.session_factory() as db:  # type: ignore[attr-defined]
        return [(r.id, r.data) for r in db.query(ConfigItem).filter(ConfigItem.kind == LINK_KIND)]


# ---- where a link is written -----------------------------------------------------------------


def test_two_locked_items_are_joined_by_an_app_link_row(client: TestClient) -> None:
    before = breaks_of(client, "bored")
    res = link(client, "swell:bored", f"break:{LOCKED_BREAK}")
    assert res.status_code == 201
    body = res.json()
    assert body["id"] == "bored" and body["links"][-1] == f"break:{LOCKED_BREAK}"
    assert body["removable"] == [f"break:{LOCKED_BREAK}"]
    assert breaks_of(client, "bored") == [*before, LOCKED_BREAK]
    rows = link_rows(client)
    assert rows == [
        (
            link_id("swell:bored", f"break:{LOCKED_BREAK}"),
            {"from": "swell:bored", "to": f"break:{LOCKED_BREAK}"},
        )
    ]
    assert rows[0][0].startswith("lnk-") and len(rows[0][0]) <= 64
    assert unlink(client, "swell:bored", f"break:{LOCKED_BREAK}").status_code == 204
    assert breaks_of(client, "bored") == before and link_rows(client) == []


def test_an_app_swell_keeps_its_own_links_in_its_breaks(client: TestClient) -> None:
    post(client, "swell", {"id": "mine", "name": "Mine", "breaks": [{"id": "short-walk"}]})
    assert link(client, "swell:mine", f"break:{LOCKED_BREAK}").status_code == 201
    assert [r["id"] for r in stored(client, "swell", "mine")["breaks"]] == [
        "short-walk",
        LOCKED_BREAK,
    ]
    assert link_rows(client) == []
    mine = item(client, "swell", "mine")
    assert mine["removable"] == ["break:short-walk", f"break:{LOCKED_BREAK}"]
    assert unlink(client, "swell:mine", f"break:{LOCKED_BREAK}").status_code == 204
    assert [r["id"] for r in stored(client, "swell", "mine")["breaks"]] == ["short-walk"]
    # the last break cannot come off: a swell needs one
    assert unlink(client, "swell:mine", "break:short-walk").status_code == 422


def test_a_locked_swell_and_an_app_break_use_the_breaks_swells(client: TestClient) -> None:
    post(client, "break", {"id": "porch", "name": "Porch"})
    assert link(client, "swell:bored", "break:porch").status_code == 201
    assert stored(client, "break", "porch")["swells"] == [{"id": "bored"}]
    assert link_rows(client) == []
    assert "break:porch" in item(client, "swell", "bored")["removable"]
    assert unlink(client, "swell:bored", "break:porch").status_code == 204
    assert (
        "swells" not in stored(client, "break", "porch")
        or not stored(client, "break", "porch")["swells"]
    )
    assert "porch" not in breaks_of(client, "bored")


def test_a_principle_joins_a_break_the_same_ways(client: TestClient) -> None:
    assert link(client, "break:short-walk", "principle:just-this-wave").status_code == 201
    assert len(link_rows(client)) == 1  # both ends are locked
    post(client, "principle", {"id": "mine", "name": "Mine"})
    assert link(client, "break:short-walk", "principle:mine").status_code == 201
    assert stored(client, "principle", "mine")["breaks"] == [{"id": "short-walk"}]
    walk = item(client, "break", "short-walk")
    assert walk["links"][-2:] == ["principle:mine", "principle:just-this-wave"]
    assert unlink(client, "break:short-walk", "principle:mine").status_code == 204
    assert unlink(client, "break:short-walk", "principle:just-this-wave").status_code == 204
    assert link_rows(client) == []


def test_a_link_written_in_a_file_cannot_be_removed(client: TestClient) -> None:
    first = breaks_of(client, "bored")[0]
    res = unlink(client, "swell:bored", f"break:{first}")
    assert res.status_code == 409 and res.json()["code"] == "read_only"
    assert "config files" in res.json()["detail"]
    assert item(client, "swell", "bored")["removable"] == []
    # a built-in swell's own link is the same
    lonely = next(s for s in load_builtin().swells if s.id == "lonely")
    res = unlink(client, "swell:lonely", f"break:{lonely.breaks[0].id}")
    assert res.status_code == 409 and res.json()["code"] == "read_only"


def test_link_errors(client: TestClient) -> None:
    first = breaks_of(client, "bored")[0]
    again = link(client, "swell:bored", f"break:{first}")
    assert again.status_code == 409 and "already here" in again.json()["detail"]
    assert link(client, "swell:bored", f"break:{LOCKED_BREAK}").status_code == 201
    assert link(client, "swell:bored", f"break:{LOCKED_BREAK}").status_code == 409
    assert link(client, "swell:bored", "principle:urges-pass").status_code == 422
    assert link(client, "swell:bored", "nonsense").status_code == 422
    assert link(client, "swell:nope", f"break:{LOCKED_BREAK}").status_code == 404
    assert link(client, "swell:bored", "break:nope").status_code == 404
    assert unlink(client, "swell:bored", "break:nope").status_code == 404
    assert unlink(client, "swell:lonely", f"break:{LOCKED_BREAK}").status_code == 404  # not linked


def test_links_come_after_joiners_in_creation_order(client: TestClient) -> None:
    before = breaks_of(client, "bored")
    link(client, "swell:bored", f"break:{LOCKED_BREAK}")
    post(client, "break", {"id": "joiner", "name": "Joiner", "swells": [{"id": "bored"}]})
    link(client, "swell:bored", "break:surf-the-urge")
    assert breaks_of(client, "bored") == [*before, "joiner", LOCKED_BREAK, "surf-the-urge"]
    bored = item(client, "swell", "bored")
    assert bored["joined"] == ["break:joiner", f"break:{LOCKED_BREAK}", "break:surf-the-urge"]


# ---- merge: links that no longer add anything ------------------------------------------------


def test_a_link_that_a_builtin_already_holds_is_left_out_with_a_warning() -> None:
    built = load_builtin()
    lonely = next(s for s in built.swells if s.id == "lonely")
    held = f"break:{lonely.breaks[0].id}"
    row = AppItem(LINK_KIND, "x", 0, {"from": "swell:lonely", "to": held})
    eff = merge(None, [row], require_swell=True, builtin=built)
    assert eff.bundle is not None and eff.bundle.links == []
    assert [i.where for i in eff.issues if "adds nothing" in i.message] == ["link:x"]


def test_a_link_to_a_gone_item_is_left_out_and_returns_with_it(
    files_settings: Settings, config_dir: Path
) -> None:
    put(config_dir, "break", "extra", {"name": "Extra"})
    with boot_client(files_settings) as c:
        assert link(c, "swell:lonely", "break:extra").status_code == 201
        assert "break:extra" in item(c, "swell", "lonely")["links"]
    gone = config_dir / "breaks/extra.break.yaml"
    text = gone.read_text()
    gone.unlink()
    with boot_client(files_settings) as c:
        assert "break:extra" not in item(c, "swell", "lonely")["links"]
        issues = c.get(f"{V1}/shape").json()["issues"]
        assert any(i["item"].startswith("link:") and "is gone" in i["message"] for i in issues)
        assert len(link_rows(c)) == 1  # kept, not deleted
    gone.write_text(text)
    with boot_client(files_settings) as c:
        assert "break:extra" in item(c, "swell", "lonely")["links"]


def test_a_file_that_now_holds_the_link_adopts_it(
    files_settings: Settings, config_dir: Path
) -> None:
    with boot_client(files_settings) as c:
        link(c, "swell:bored", f"break:{LOCKED_BREAK}")
        assert len(link_rows(c)) == 1
    patch(
        config_dir / "swells/10.bored.swell.yaml",
        lambda d: d["breaks"].append({"id": LOCKED_BREAK}),
    )
    with boot_client(files_settings) as c:
        assert link_rows(c) == []
        assert breaks_of(c, "bored").count(LOCKED_BREAK) == 1
        assert item(c, "swell", "bored")["removable"] == []


def test_deleting_an_app_item_takes_its_app_links_with_it(client: TestClient) -> None:
    post(client, "principle", {"id": "everywhere", "name": "E", "scope": "global"})
    assert link(client, "break:short-walk", "principle:everywhere").status_code == 201
    assert len(link_rows(client)) == 1  # a global principle cannot name a break: a row it is
    assert client.delete(f"{V1}/shape/principle/everywhere").status_code == 204
    assert link_rows(client) == []


# ---- export ----------------------------------------------------------------------------------


def unzipped(c: TestClient, scope: str) -> dict[str, str]:
    z = zipfile.ZipFile(io.BytesIO(c.get(f"{V1}/shape/export.zip?scope={scope}").content))
    return {n: z.read(n).decode() for n in z.namelist()}


def reboot_on(c: TestClient, files: dict[str, str], config_dir: Path, tmp: Path) -> TestClient:
    merged = tmp / "merged"
    shutil.copytree(config_dir, merged)
    for name, text in files.items():
        (merged / name).write_text(text)
    other = c.app.state.settings.model_copy(  # type: ignore[attr-defined]
        update={"config_dir": merged, "database_path": tmp / "fresh.db"}
    )
    return boot_client(other)


def test_scope_all_folds_links_into_owners_and_overrides_a_builtin(client: TestClient) -> None:
    link(client, "swell:bored", f"break:{LOCKED_BREAK}")
    link(client, "swell:lonely", f"break:{LOCKED_BREAK}")  # a built-in owner
    files = unzipped(client, "all")
    bored = yaml.safe_load(files["swells/10.bored.swell.yaml"])
    assert bored["breaks"][-1] == {"id": LOCKED_BREAK}
    override = next(v for k, v in files.items() if k.endswith(".lonely.swell.yaml"))
    assert yaml.safe_load(override)["breaks"][-1] == {"id": LOCKED_BREAK}


def test_scope_app_replaces_the_file_owner_and_overrides_a_builtin(
    client: TestClient, config_dir: Path, tmp_path: Path
) -> None:
    link(client, "swell:bored", f"break:{LOCKED_BREAK}")
    link(client, "swell:lonely", f"break:{LOCKED_BREAK}")
    body = client.get(f"{V1}/shape/export", params={"scope": "app"}).json()
    paths = [f["path"] for f in body["files"]]
    assert "swells/10.bored.swell.yaml" in paths  # the existing path
    assert any(p.endswith(".lonely.swell.yaml") for p in paths)  # a new override file
    assert any(
        "This replaces swells/10.bored.swell.yaml" in d and "links you added" in d
        for d in body["directions"]
    )
    before = {s: breaks_of(client, s) for s in ("bored", "lonely")}
    files = {f["path"]: f["yaml"] for f in body["files"]}
    with reboot_on(client, files, config_dir, tmp_path) as c2:
        assert link_rows(c2) == []  # a fresh database: no app links, the files hold them
        assert {s: breaks_of(c2, s) for s in ("bored", "lonely")} == before
        assert item(c2, "swell", "bored")["origin"] == "file"


def test_scope_app_folds_into_the_app_end_when_there_is_one(
    client: TestClient, config_dir: Path, tmp_path: Path
) -> None:
    post(client, "break", {"id": "porch", "name": "Porch"})
    link(client, "swell:bored", "break:porch")
    body = client.get(f"{V1}/shape/export", params={"scope": "app"}).json()
    paths = [f["path"] for f in body["files"]]
    assert not any("bored" in p for p in paths)  # no file is replaced
    porch = yaml.safe_load(next(f["yaml"] for f in body["files"] if "porch" in f["path"]))
    assert porch["swells"] == [{"id": "bored"}]
    assert not any("This replaces" in d for d in body["directions"])
    before = breaks_of(client, "bored")
    files = {f["path"]: f["yaml"] for f in body["files"]}
    with reboot_on(client, files, config_dir, tmp_path) as c2:
        assert breaks_of(c2, "bored") == before
