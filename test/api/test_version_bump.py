"""`.dev/version_bump.py`: one version, in src/version.json, repeated by every package."""

import importlib.util
import shutil
import subprocess
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parents[2]
_spec = importlib.util.spec_from_file_location("version_bump", REPO / ".dev" / "version_bump.py")
assert _spec and _spec.loader
bump = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(bump)


def git(root: Path, *args: str) -> str:
    done = subprocess.run(["git", *args], cwd=root, check=True, capture_output=True, text=True)
    return done.stdout.strip()


@pytest.fixture
def repo(tmp_path: Path) -> Path:
    """The real version files in a repository of their own, with a bare origin."""
    root = tmp_path / "repo"
    for name in bump.TARGETS:
        (root / name).parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(REPO / name, root / name)
    bump.write_version(root, "0.1.1")
    (root / "scripts").mkdir()
    (root / "scripts" / "privacy_check.py").write_text("")
    git(tmp_path, "init", "--bare", "origin.git")
    git(root, "init", "-b", "main")
    for key, value in (("user.name", "t"), ("user.email", "t@example.com")):
        git(root, "config", key, value)
    for key in ("commit.gpgsign", "tag.gpgsign", "core.autocrlf"):
        git(root, "config", key, "false")
    git(root, "add", "-A")
    git(root, "commit", "-m", "start")
    git(root, "remote", "add", "origin", str(tmp_path / "origin.git"))
    git(root, "push", "origin", "main")
    return root


def test_every_package_has_the_central_version(tmp_path: Path) -> None:
    for name in bump.TARGETS:
        (tmp_path / name).parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(REPO / name, tmp_path / name)
    bump.write_version(tmp_path, bump.current_version(REPO))
    for name in bump.TARGETS:
        assert (tmp_path / name).read_bytes() == (REPO / name).read_bytes(), name


@pytest.mark.parametrize(
    ("part", "expected"), [("major", "1.0.0"), ("minor", "0.2.0"), ("patch", "0.1.2")]
)
def test_bump_edits_the_files_only(repo: Path, part: str, expected: str) -> None:
    head = git(repo, "rev-parse", "HEAD")
    before = {name: (repo / name).read_text().splitlines() for name in bump.TARGETS}
    assert bump.main([f"--{part}"], repo) == 0
    assert bump.current_version(repo) == expected
    for name, patterns in bump.TARGETS.items():
        after = (repo / name).read_text().splitlines()
        changed = [b for a, b in zip(before[name], after, strict=True) if a != b]
        assert len(changed) == len(patterns), name
        assert all(f'"{expected}"' in line for line in changed), name
    assert git(repo, "rev-parse", "HEAD") == head
    assert not git(repo, "tag")


def test_push_releases(repo: Path) -> None:
    assert bump.main(["--patch", "--push"], repo) == 0
    origin = repo.parent / "origin.git"
    assert git(origin, "rev-parse", "v0.1.2^{commit}") == git(repo, "rev-parse", "HEAD")
    assert git(origin, "rev-parse", "main") == git(repo, "rev-parse", "HEAD")
    assert not git(repo, "status", "--porcelain")


@pytest.mark.parametrize("problem", ["branch", "dirty", "unpushed"])
def test_push_refuses_and_changes_nothing(repo: Path, problem: str) -> None:
    if problem == "branch":
        git(repo, "checkout", "-b", "other")
    elif problem == "dirty":
        (repo / "stray").write_text("x")
    else:
        git(repo, "commit", "--allow-empty", "-m", "local")
    head = git(repo, "rev-parse", "HEAD")
    assert bump.main(["--patch", "--push"], repo) == 1
    assert git(repo, "rev-parse", "HEAD") == head
    assert bump.current_version(repo) == "0.1.1"


def test_a_rejected_push_is_rolled_back(repo: Path) -> None:
    git(repo, "remote", "set-url", "--push", "origin", str(repo.parent / "nowhere.git"))
    head = git(repo, "rev-parse", "HEAD")
    assert bump.main(["--patch", "--push"], repo) == 1
    assert git(repo, "rev-parse", "HEAD") == head
    assert not git(repo, "tag")
    assert not git(repo, "status", "--porcelain")


def test_a_step_by_hand_starts_from_the_newest_tag(repo: Path) -> None:
    git(repo, "tag", "v0.4.10")
    git(repo, "tag", "v0.4.9")
    assert bump.main(["--minor"], repo) == 0
    assert bump.current_version(repo) == "0.5.0"


def test_set_writes_every_file(repo: Path) -> None:
    assert bump.main(["--set", "3.2.1"], repo) == 0
    for name, patterns in bump.TARGETS.items():
        assert (repo / name).read_text().count('"3.2.1"') >= len(patterns), name


@pytest.mark.parametrize("version", ["", "v1.2.3", "1.2"])
def test_set_refuses_what_is_not_a_version(repo: Path, version: str) -> None:
    assert bump.main(["--set", version], repo) == 1
    assert not git(repo, "status", "--porcelain")


@pytest.mark.parametrize(
    ("tags", "expected"),
    [
        ((), "0.1.1"),  # the first release
        (("v0.1.0",), "0.1.1"),  # chosen on a branch, not released yet
        (("v0.1.1",), "0.1.2"),
        (("v0.1.1", "v0.1.9", "v0.1.10"), "0.1.11"),  # the file on main stays behind
        (("v0.1.1", "v9.0.0-rc.1", "vnext"), "0.1.2"),
    ],
)
def test_next_version_to_release(
    repo: Path, capsys: pytest.CaptureFixture[str], tags: tuple[str, ...], expected: str
) -> None:
    for tag in tags:
        git(repo, "tag", tag)
    git(repo, "commit", "--allow-empty", "-m", "merged work")
    assert bump.main(["--next"], repo) == 0
    assert capsys.readouterr().out.strip() == expected


def test_a_released_commit_is_not_released_again(
    repo: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    # As the pipeline does it: the tag is on a commit of its own, on top of main.
    git(repo, "checkout", "--detach")
    git(repo, "commit", "--allow-empty", "-m", "release")
    git(repo, "tag", "v0.1.1")
    git(repo, "checkout", "main")
    assert bump.main(["--next"], repo) == 0
    assert capsys.readouterr().out.strip() == ""


def test_a_chosen_version_older_than_the_latest_is_refused(repo: Path) -> None:
    git(repo, "tag", "v0.2.0")
    git(repo, "commit", "--allow-empty", "-m", "merged work")
    assert bump.main(["--next"], repo) == 1


def test_next_needs_the_full_history(repo: Path) -> None:
    git(repo, "commit", "--allow-empty", "-m", "more")
    git(repo, "push", "origin", "main")
    origin = (repo.parent / "origin.git").as_uri()
    git(repo.parent, "clone", "--depth", "1", "-b", "main", origin, "shallow")
    assert bump.main(["--next"], repo.parent / "shallow") == 1
