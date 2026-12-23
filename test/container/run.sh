#!/usr/bin/env bash
# Pull a published crest image and run the container tests against exactly that image.
# Must stay runnable on macOS's bash 3.2.
set -euo pipefail

usage() {
  cat <<'TEXT'
usage: run.sh --<tag> [pytest args...]

  run.sh --0.2.2              test the image tagged 0.2.2 (a git tag like v0.2.2 works too)
  run.sh --latest -k config   extra arguments go to pytest

The image is ghcr.io/<owner>/<repo>, read from `git remote get-url origin`.
Set CREST_IMAGE (no tag) to test another repository.
TEXT
}

die() {
  echo "run.sh: $1" >&2
  exit "${2:-1}"
}

bad_usage() {
  echo "run.sh: $1" >&2
  usage >&2
  exit 2
}

case "${1-}" in
  --help | -h)
    usage
    exit 0
    ;;
  '') bad_usage "which tag?" ;;
  --*) tag=${1#--} ;;
  *) bad_usage "the first argument must be --<tag>" ;;
esac
shift

# Release git tags carry a `v`, image tags do not.
case "$tag" in v[0-9]*) tag=${tag#v} ;; esac
[[ $tag =~ ^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$ ]] || bad_usage "not an image tag: '$tag'"

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
root=$(cd "$here/../.." && pwd)

image=${CREST_IMAGE-}
if [[ -z $image ]]; then
  origin=$(git -C "$root" remote get-url origin 2>/dev/null) || origin=''
  origin=${origin%/}
  origin=${origin%.git}
  # https://host/owner/repo, ssh://git@host/owner/repo and git@host:owner/repo
  pattern='^((https?|ssh)://[^/]+/|[^/:]+@[^/:]+:)([^/]+/[^/]+)$'
  [[ $origin =~ $pattern ]] ||
    die "cannot tell the image from the git origin; set CREST_IMAGE, like ghcr.io/OWNER/crest"
  image=ghcr.io/$(printf '%s' "${BASH_REMATCH[3]}" | tr '[:upper:]' '[:lower:]')
fi

command -v podman >/dev/null || die "podman is not installed"
command -v uv >/dev/null || die "uv is not installed"
podman info >/dev/null 2>&1 || die "podman does not answer; on macOS or Windows try: podman machine start"

ref=$image:$tag
podman pull --platform linux/amd64 "$ref" >/dev/null ||
  die "could not pull $ref. List the tags with: podman search --list-tags $image"

# Test the image ID, so a tag that moves mid-run changes nothing.
id=$(podman image inspect --format '{{.Id}}' "$ref")
version=$(podman image inspect --format '{{index .Labels "org.opencontainers.image.version"}}' "$ref")
digest=$(podman image inspect --format '{{.Digest}}' "$ref")
echo "testing tag $tag, version ${version:-unlabelled}, digest $digest"

# -c: the API project's pytest settings apply wherever this is run from. The later -n wins.
exec uv run --project "$root/src/api" pytest -c "$root/src/api/pyproject.toml" --rootdir "$root" \
  "$here" --image "$id" -n 4 --dist load -rxX ${1+"$@"}
