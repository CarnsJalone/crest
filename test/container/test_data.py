"""What a dev stores is still there after the container is gone."""

from pathlib import Path

import pytest
from conftest import ADMIN, Containers
from podman import podman


def test_account_survives_a_new_container(crest: Containers) -> None:
    first = crest()
    made = first.client().post("/api/v1/auth/setup", ADMIN)
    assert made.status == 201, made.text
    volume = crest.volumes[0]
    first.stop()
    crest.remove(first)

    second = crest(volume=volume)
    reply = second.client().post("/api/v1/auth/login", ADMIN)
    assert reply.status == 200, reply.text


def test_host_folder_with_keep_id(crest: Containers, tmp_path: Path) -> None:
    if podman("info", "--format", "{{.Host.Security.Rootless}}").stdout.strip() != "true":
        pytest.skip("keep-id is for rootless podman")
    data = tmp_path / "data"
    data.mkdir()
    crest(volume=False, args=["--userns=keep-id:uid=999,gid=999", "--volume", f"{data}:/data:Z"])
    database = data / "crest.db"
    assert database.is_file()
    assert database.stat().st_uid == data.stat().st_uid  # the dev's own file, not uid 999's
