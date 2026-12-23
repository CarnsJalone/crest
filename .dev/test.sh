#!/usr/bin/env bash
# Run every test in the app:
#
#   1. API tests (pytest, test/api).
#   2. Client unit and component tests (vitest, test/client).
#   3. The games' quality standard (vitest).
#   4. Builds the web app, then the browser tests (Playwright, test/e2e) with the full device x
#      theme matrix, which includes the everyday run, the @slow tests and the screenshot diffs.
#
# Every suite runs even when an earlier one fails; the summary lists each result and the exit code
# is non-zero if any failed. Lint and type checks are not tests: see docs/dev.md, Checks.
# The browser tests use Chrome (CREST_E2E_CHROMIUM=1 uses Playwright's own Chromium).
#
# Usage:
#   ./.dev/run.sh

set -euo pipefail

usage() { sed -n '2,/^$/p' "$0" | sed 's/^# \{0,1\}//'; }

case "${1:-}" in
    '') ;;
    -h|--help) usage; exit 0 ;;
    *) echo "unknown option: $1" >&2; usage >&2; exit 2 ;;
esac

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
client="$root/src/client"
api="$root/src/api"

step() { printf '\n\033[36m==> %s\033[0m\n' "$1"; }

for tool in npm uv; do
    command -v "$tool" >/dev/null 2>&1 || {
        echo "$tool is not on PATH. See README.md, Local development." >&2
        exit 1
    }
done

step 'Syncing the Python environment (uv sync)'
(cd "$api" && uv sync)

cd "$client"
if [ ! -d node_modules ]; then
    step 'Installing client packages (npm ci)'
    npm ci
fi
# Makes test/node_modules, which an install from before the tests moved does not have.
npm run --silent postinstall

results=()
failed=0

# suite <name> <dir> <command...>
suite() {
    local name="$1" dir="$2"
    shift 2
    step "$name"
    if (cd "$dir" && "$@"); then
        results+=("passed  $name")
    else
        results+=("FAILED  $name")
        failed=1
        return 1
    fi
}

suite 'API tests' "$api" uv run pytest || true
suite 'Client unit tests' "$client" npm test || true
suite 'Game quality tests' "$client" npm run test:quality || true
if suite 'Web app build' "$client" npm run build; then
    suite 'Browser tests (full matrix)' "$client" npm run e2e:matrix || true
else
    results+=('skipped Browser tests (the build failed)')
fi

step 'Summary'
printf '%s\n' "${results[@]}"
exit "$failed"
