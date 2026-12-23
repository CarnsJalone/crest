"""The image runs locked down, and carries nothing it should not."""

from conftest import Containers
from podman import Container


def test_runs_as_an_unprivileged_user(ready: Container) -> None:
    status = ready.exec("cat", "/proc/1/status")
    uid = next(line for line in status.splitlines() if line.startswith("Uid:"))
    assert uid.split()[1:] == ["999"] * 4


def test_read_only_with_no_capabilities(crest: Containers) -> None:
    crest(args=["--read-only", "--cap-drop=all", "--security-opt=no-new-privileges"])


def test_any_user_id(crest: Containers) -> None:
    box = crest(args=["--user", "1234:1234"])
    assert box.exec("id", "-u").strip() == "1234"


def test_no_config_secrets_or_database_baked_in(crest: Containers) -> None:
    look = (
        "for p in /config /app/config /data; do [ ! -e $p ] || echo $p; done; "
        "find / -xdev \\( -name .env -o -name '*.db' -o -name '*.sqlite*' \\) -print"
    )
    box = crest(volume=False, args=["--user", "0"], command=["sh", "-c", look], ready=False)
    assert box.wait_exit() == 0, box.logs()
    assert box.logs().strip() == ""
