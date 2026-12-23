"""The step of release.yml that decides whether a push releases, run against a real repository."""

import os
import shutil
import subprocess
from pathlib import Path

import pytest
import yaml

REPO = Path(__file__).resolve().parents[2]
WORKFLOW = yaml.safe_load((REPO / ".github/workflows/release.yml").read_text())
SCRIPT = WORKFLOW["jobs"]["plan"]["steps"][-1]["run"]

pytestmark = pytest.mark.skipif(
    os.name == "nt" or not shutil.which("jq"), reason="the step runs on Linux, with jq"
)


def git(root: Path, *args: str) -> None:
    subprocess.run(["git", *args], cwd=root, check=True, capture_output=True)


def plan(
    tmp_path: Path,
    ref_type: str = "branch",
    ref_name: str = "main",
    tags: tuple[str, ...] = (),
    package: str = "1.2.3",
    origin: bool = True,
) -> tuple[int, dict[str, str]]:
    root = tmp_path / "repo"
    (root / "src/api").mkdir(parents=True)
    (root / "src/version.json").write_text('{"version": "1.2.3"}')
    (root / "src/api/pyproject.toml").write_text(f'[project]\nversion = "{package}"\n')
    git(root, "init", "-b", "main")
    git(root, "add", "-A")
    git(root, "-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-m", "x",
        "--no-gpg-sign")  # fmt: skip
    for tag in tags:
        git(root, "tag", "--no-sign", tag)
    git(root, "remote", "add", "origin", str(root if origin else tmp_path / "nowhere"))
    output = tmp_path / "output"
    output.touch()
    env = os.environ | {
        "GITHUB_REF_TYPE": ref_type,
        "GITHUB_REF_NAME": ref_name,
        "GITHUB_OUTPUT": str(output),
    }
    # The same flags GitHub uses for a `shell: bash` step.
    done = subprocess.run(
        ["bash", "-eo", "pipefail", "-c", SCRIPT], cwd=root, env=env, capture_output=True
    )
    return done.returncode, dict(line.split("=", 1) for line in output.read_text().splitlines())


def test_a_new_version_on_main_releases(tmp_path: Path) -> None:
    assert plan(tmp_path, tags=("v1.2.2",)) == (0, {"tag": "v1.2.3", "release": "true"})


def test_a_tagged_version_on_main_does_not(tmp_path: Path) -> None:
    assert plan(tmp_path, tags=("v1.2.3",)) == (0, {"tag": "v1.2.3", "release": "false"})


def test_a_matching_tag_releases(tmp_path: Path) -> None:
    got = plan(tmp_path, ref_type="tag", ref_name="v1.2.3", tags=("v1.2.3",))
    assert got == (0, {"tag": "v1.2.3", "release": "true"})


@pytest.mark.parametrize(
    "case",
    [
        {"ref_type": "tag", "ref_name": "v9.0.0"},
        {"package": "1.0.0"},
        {"origin": False},
    ],
    ids=["wrong tag", "versions disagree", "tags unreadable"],
)
def test_it_fails_rather_than_guess(tmp_path: Path, case: dict) -> None:
    code, outputs = plan(tmp_path, **case)
    assert code != 0 and not outputs
