"""run.sh itself, with a fake podman, uv and git on PATH: no network, no containers."""

import os
import subprocess
import sys
from dataclasses import dataclass
from pathlib import Path

import pytest

pytestmark = pytest.mark.skipif(sys.platform == "win32", reason="run.sh needs bash")

SCRIPT = Path(__file__).resolve().parent / "run.sh"
ORIGIN = "https://github.com/Some-Owner/Some-Repo.git"


@dataclass
class Run:
    code: int
    out: str
    err: str
    calls: list[str]  # "<tool> <args>", in order


def run(tmp_path: Path, *args: str, origin: str = ORIGIN, env: dict[str, str] | None = None) -> Run:
    log = tmp_path / "calls"
    log.write_text("")
    for tool in ("podman", "uv", "git"):
        fake = tmp_path / tool
        body = f'#!/bin/sh\necho "{tool} $*" >>"{log}"\n'
        if tool == "git":
            body += 'echo "$FAKE_ORIGIN"\n'
        if tool == "podman":
            body += 'case "$1" in pull) exit "${FAKE_PULL:-0}" ;; image) echo abc123 ;; esac\n'
        fake.write_text(body)
        fake.chmod(0o755)
    clean = {k: v for k, v in os.environ.items() if not k.startswith("CREST_")}
    clean |= {"PATH": f"{tmp_path}{os.pathsep}{clean['PATH']}", "FAKE_ORIGIN": origin}
    done = subprocess.run(
        [str(SCRIPT), *args],
        capture_output=True,
        text=True,
        cwd=tmp_path,
        env=clean | (env or {}),
        timeout=30,
    )
    return Run(done.returncode, done.stdout, done.stderr, log.read_text().splitlines())


def pulled(result: Run) -> str:
    return next(c for c in result.calls if c.startswith("podman pull")).split()[-1]


@pytest.mark.parametrize("flag", ["--help", "-h"])
def test_help(tmp_path: Path, flag: str) -> None:
    result = run(tmp_path, flag)
    assert result.code == 0 and "usage:" in result.out and result.calls == []


@pytest.mark.parametrize(
    "args", [(), ("0.2.2",), ("-k", "config"), ("--",), ("--.hidden",), ("--a/b",), ("--a b",)]
)
def test_bad_usage_never_touches_podman(tmp_path: Path, args: tuple[str, ...]) -> None:
    result = run(tmp_path, *args)
    assert result.code == 2 and "usage:" in result.err and result.calls == []


def test_too_long_a_tag(tmp_path: Path) -> None:
    assert run(tmp_path, "--" + "a" * 129).code == 2


@pytest.mark.parametrize(
    ("arg", "tag"), [("--0.2.2", "0.2.2"), ("--v0.2.2", "0.2.2"), ("--vnext", "vnext")]
)
def test_tag(tmp_path: Path, arg: str, tag: str) -> None:
    result = run(tmp_path, arg)
    assert result.code == 0, result.err
    assert pulled(result) == f"ghcr.io/some-owner/some-repo:{tag}"


@pytest.mark.parametrize(
    "origin",
    [
        "https://github.com/Some-Owner/Some-Repo",
        "git@github.com:Some-Owner/Some-Repo.git",
        "ssh://git@github.com/Some-Owner/Some-Repo.git",
    ],
)
def test_image_from_the_git_origin(tmp_path: Path, origin: str) -> None:
    assert pulled(run(tmp_path, "--latest", origin=origin)) == "ghcr.io/some-owner/some-repo:latest"


def test_image_from_the_environment(tmp_path: Path) -> None:
    result = run(tmp_path, "--dev", env={"CREST_IMAGE": "registry.example.org/crest"})
    assert pulled(result) == "registry.example.org/crest:dev"


def test_unreadable_origin_asks_for_the_image(tmp_path: Path) -> None:
    result = run(tmp_path, "--latest", origin="/somewhere/on/disk")
    assert result.code == 1 and "CREST_IMAGE" in result.err
    assert not any(c.startswith("podman") for c in result.calls)


def test_failed_pull_says_how_to_list_tags(tmp_path: Path) -> None:
    result = run(tmp_path, "--nope", env={"FAKE_PULL": "1"})
    assert result.code == 1
    assert "podman search --list-tags ghcr.io/some-owner/some-repo" in result.err
    assert not any(c.startswith("uv") for c in result.calls)


def test_hands_the_image_id_and_extra_args_to_pytest(tmp_path: Path) -> None:
    result = run(tmp_path, "--0.2.2", "-k", "config")
    handover = result.calls[-1]
    assert handover.startswith("uv run ")
    assert "--image abc123 -n 4 --dist load" in handover
    assert handover.endswith(" -k config")
