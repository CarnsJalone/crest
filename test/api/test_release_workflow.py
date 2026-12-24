"""The shell steps of release.yml that pick, guard and tag a version, run on real repositories."""

import os
import shutil
import subprocess
from pathlib import Path

import pytest
import yaml

REPO = Path(__file__).resolve().parents[2]
JOBS = yaml.safe_load((REPO / ".github/workflows/release.yml").read_text())["jobs"]
FILES = (
    ".dev/version_bump.py",
    "src/version.json",
    "src/api/pyproject.toml",
    "src/api/uv.lock",
    "src/api/crest/main.py",
    "src/client/openapi.json",
    "src/client/package.json",
    "src/client/package-lock.json",
)

pytestmark = pytest.mark.skipif(
    os.name == "nt" or not shutil.which("jq"), reason="the steps run on Linux, with jq"
)


def step(job: str, name: str) -> str:
    return next(s["run"] for s in JOBS[job]["steps"] if s.get("name") == name)


def git(root: Path, *args: str) -> str:
    done = subprocess.run(["git", *args], cwd=root, check=True, capture_output=True, text=True)
    return done.stdout.strip()


def run(root: Path, script: str, **env: str) -> int:
    # The flags GitHub uses for a `shell: bash` step.
    command = ["bash", "-eo", "pipefail", "-c", script]
    return subprocess.run(command, cwd=root, env=os.environ | env, capture_output=True).returncode


def merge(root: Path) -> None:
    """A pull request reaches main."""
    git(root, "checkout", "main")
    git(root, "commit", "--allow-empty", "-m", "merged work")
    git(root, "push", "origin", "main")


@pytest.fixture
def repo(tmp_path: Path) -> Path:
    """main at version 1.2.3, not tagged, with a bare origin."""
    root = tmp_path / "repo"
    for name in FILES:
        (root / name).parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(REPO / name, root / name)
    subprocess.run(["python3", ".dev/version_bump.py", "--set", "1.2.3"], cwd=root, check=True)
    git(tmp_path, "init", "--bare", "origin.git")
    git(root, "init", "-b", "main")
    for key, value in (("user.name", "t"), ("user.email", "t@example.com")):
        git(root, "config", key, value)
    for key in ("commit.gpgsign", "tag.gpgsign"):
        git(root, "config", key, "false")
    git(root, "add", "-A")
    git(root, "commit", "-m", "start")
    git(root, "remote", "add", "origin", str(tmp_path / "origin.git"))
    git(root, "push", "origin", "main")
    return root


def plan(root: Path, ref_type: str = "branch", ref_name: str = "main") -> dict[str, str] | None:
    """The step's outputs, or None if it failed."""
    git(root, "fetch", "--tags", "origin")  # the job's checkout has every tag
    output = root.parent / "output"
    output.write_text("")
    env = {"GITHUB_REF_TYPE": ref_type, "GITHUB_REF_NAME": ref_name, "GITHUB_OUTPUT": str(output)}
    if run(root, step("plan", "Decide what to release"), **env):
        assert not output.read_text()
        return None
    return dict(line.split("=", 1) for line in output.read_text().splitlines())


def push_tag(root: Path, version: str) -> int:
    script = step("release", "Bump every version and push the tag")
    return run(root, script, VERSION=version, TAG=f"v{version}")


def releases(version: str) -> dict[str, str]:
    return {"version": version, "tag": f"v{version}", "release": "true"}


NOTHING = {"version": "", "tag": "", "release": "false"}


def test_every_merge_is_the_next_patch_without_touching_main(repo: Path) -> None:
    origin = repo.parent / "origin.git"
    for version in ("1.2.3", "1.2.4", "1.2.5"):
        merge(repo)
        main = git(repo, "rev-parse", "HEAD")
        assert plan(repo) == releases(version)
        assert push_tag(repo, version) == 0
        assert f'"{version}"' in git(origin, "show", f"v{version}:src/version.json")
        assert f'"{version}"' in git(origin, "show", f"v{version}:src/api/pyproject.toml")
        assert git(origin, "rev-parse", "main") == main
        git(repo, "checkout", "--detach", main)
        assert plan(repo) == NOTHING  # a second run of the same commit


def test_pushing_the_tag_again_is_harmless(repo: Path) -> None:
    main = git(repo, "rev-parse", "HEAD")
    assert push_tag(repo, "1.2.4") == 0
    git(repo, "checkout", "--detach", main)
    assert push_tag(repo, "1.2.4") == 0


@pytest.mark.parametrize("newer", ["1.2.4", "1.3.0"])
def test_an_old_run_cannot_publish_after_a_newer_release(repo: Path, newer: str) -> None:
    guard = step("image", "Refuse an outdated version")
    assert push_tag(repo, "1.2.3") == 0
    merge(repo)
    old = git(repo, "rev-parse", "HEAD")
    git(repo, "fetch", "--tags", "origin")
    assert run(repo, guard, VERSION="1.2.4", TAG="v1.2.4") == 0
    merge(repo)
    assert push_tag(repo, newer) == 0
    git(repo, "fetch", "--tags", "origin")
    git(repo, "checkout", "--detach", old)
    assert run(repo, guard, VERSION="1.2.4", TAG="v1.2.4") != 0


def test_a_matching_tag_releases(repo: Path) -> None:
    git(repo, "tag", "v1.2.3")
    assert plan(repo, "tag", "v1.2.3") == releases("1.2.3")


def test_it_fails_rather_than_guess(repo: Path) -> None:
    assert plan(repo, "tag", "v9.0.0") is None
    file = repo / "src/api/pyproject.toml"
    file.write_text(file.read_text().replace('version = "1.2.3"', 'version = "1.0.0"', 1))
    assert plan(repo) is None


@pytest.mark.parametrize("job", ["plan", "image"])
def test_jobs_that_pick_a_version_fetch_the_tags(job: str) -> None:
    assert JOBS[job]["steps"][0]["with"]["fetch-depth"] == 0
