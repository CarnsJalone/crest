"""Every knob a dev is likely to turn works, and a wrong one says what is wrong."""

from collections.abc import Mapping
from pathlib import Path

import pytest
from conftest import ADMIN, Containers, known_gap, mountable
from podman import Client, Container

ADMIN_ENV = {
    "CREST_ADMIN_USERNAME": ADMIN["username"],
    "CREST_ADMIN_PASSWORD": ADMIN["password"],
}


def admin(box: Container) -> Client:
    client = box.client()
    reply = client.post("/api/v1/auth/login", ADMIN)
    assert reply.status == 200, reply.text
    return client


def read_only(folder: Path) -> list[str]:
    return ["--volume", f"{folder}:/config:ro,Z"]


def test_admin_from_the_environment(crest: Containers) -> None:
    box = crest(env=ADMIN_ENV)
    assert box.client().get("/api/v1/auth/status").json()["setup_required"] is False
    assert admin(box).get("/api/v1/auth/me").json()["role"] == "admin"
    assert ADMIN["username"] in box.exec("crest", "users", "list")


def test_config_files(crest: Containers, config_dir: Path) -> None:
    box = crest(env=ADMIN_ENV, args=read_only(config_dir))
    overview = admin(box).get("/api/v1/shape").json()
    from_files = {s["id"] for s in overview["items"]["swells"] if s["origin"] == "file"}
    assert from_files == {"bored", "late-night", "stressed", "caught-off-guard"}
    breaks = {b["id"]: b["origin"] for b in overview["items"]["breaks"]}
    assert breaks["tidy-one-thing"] == "file"
    assert "8 breaks" in box.exec("crest", "validate", "/config")


def test_editor_writes_can_be_switched_off(crest: Containers) -> None:
    box = crest(env={**ADMIN_ENV, "CREST_EDITOR_WRITES": "false"})
    reply = admin(box).post("/api/v1/shape/swell", {"id": "rainy-day", "name": "Rainy day"})
    assert reply.status == 409 and reply.json()["code"] == "read_only", reply.text


def test_another_port(crest: Containers) -> None:
    box = crest(env={"PORT": "9000"}, port=9000)
    assert box.client().get("/health").status == 200


def test_debug_logging(crest: Containers) -> None:
    crest(env={"CREST_LOG_LEVEL": "debug"})


def test_database_path(crest: Containers) -> None:
    box = crest(env={"CREST_DATABASE_PATH": "/data/elsewhere/other.db"})
    box.exec("sh", "-c", "test -f /data/elsewhere/other.db && test ! -e /data/crest.db")


@pytest.mark.parametrize(
    ("env", "named"),
    [
        pytest.param({"CREST_CONFIG_MODE": "files"}, ["/config"], id="files-mode-without-files"),
        pytest.param(
            {"CREST_PUBLIC_URL": "crest.example.org"}, ["CREST_PUBLIC_URL"], id="public-url"
        ),
        pytest.param(
            {"CREST_ADMIN_USERNAME": "sam"},
            ["CREST_ADMIN_USERNAME", "CREST_ADMIN_PASSWORD"],
            id="admin-without-password",
        ),
    ],
)
def test_bad_setting_is_named(crest: Containers, env: Mapping[str, str], named: list[str]) -> None:
    box = crest(env=env, ready=False)
    assert box.wait_exit() != 0
    logs = box.logs()
    for name in named:
        assert name in logs


def test_bad_config_file_is_named(crest: Containers, config_dir: Path) -> None:
    (config_dir / "swells" / "typo.swell.yaml").write_text(
        "id: typo\nname: A typo\nbrakes: []\n", encoding="utf-8"
    )
    box = crest(args=read_only(mountable(config_dir)), ready=False)
    assert box.wait_exit() != 0
    logs = box.logs()
    assert "typo.swell.yaml" in logs and "brakes" in logs


# ---- setup mistakes a newcomer makes (releases up to 0.2.2 handle these badly) -------------------


def assert_explains_data_volume(box: Container) -> None:
    assert box.wait_exit() != 0
    last = "\n".join(box.logs().strip().splitlines()[-5:]).lower()
    # Words a person would write; a traceback that only holds the path has neither of the last two.
    assert all(word in last for word in ("/data", "volume", "writ")), last


@known_gap("no /data mount ends in a PermissionError traceback")
def test_missing_data_volume_is_explained(crest: Containers) -> None:
    assert_explains_data_volume(crest(volume=False, ready=False))


@known_gap("an unwritable /data ends in an SQLAlchemy traceback")
def test_unwritable_data_volume_is_explained(crest: Containers, tmp_path: Path) -> None:
    # A host folder with no user mapping: uid 999 in the container cannot write it.
    data = tmp_path / "data"
    data.mkdir()
    box = crest(volume=False, args=["--volume", f"{mountable(data)}:/data:Z"], ready=False)
    assert_explains_data_volume(box)


@known_gap("uvicorn rejects an upper-case level without naming CREST_LOG_LEVEL")
def test_upper_case_log_level(crest: Containers) -> None:
    crest(env={"CREST_LOG_LEVEL": "WARNING"})
