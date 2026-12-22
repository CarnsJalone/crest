#!/usr/bin/env bash
# Build the web app and run crest the way production does: one FastAPI process serving the
# compiled Angular app, with CREST_ENV=prod. Bash equivalent of prod-build.ps1.
#
#   1. Installs client packages if node_modules is missing (npm ci).
#   2. Compiles the Angular app. `ng build` writes straight into the API's static dir
#      (src/api/crest/spa, set in angular.json); the script checks that it landed there.
#   3. Syncs the Python environment (uv sync) and starts uvicorn without --reload.
#
# Prod mode differs from dev: it refuses to start without a built web app, it never falls back to
# the example config (without your own config it runs with what is made in the app), and the
# service worker is active, so browser notifications can be tried on http://localhost:<port>.
# Settings come from src/api/.env and CREST_* environment variables as usual.
#
# Usage:
#   ./.dev/prod-build.sh
#   ./.dev/prod-build.sh --port 8080 --listen-all   # reachable from other devices on your network
#   ./.dev/prod-build.sh --skip-build               # reuse the last build
#   ./.dev/prod-build.sh --clean-install            # run `npm ci` even when node_modules exists

set -euo pipefail

port=8000
listen_all=0
skip_build=0
clean_install=0

usage() { sed -n '2,/^$/p' "$0" | sed 's/^# \{0,1\}//'; }

while [ $# -gt 0 ]; do
    case "$1" in
        -p|--port)
            [ $# -ge 2 ] || { echo "$1 needs a value" >&2; exit 2; }
            port="$2"; shift 2 ;;
        --port=*) port="${1#*=}"; shift ;;
        --listen-all) listen_all=1; shift ;;
        --skip-build) skip_build=1; shift ;;
        --clean-install) clean_install=1; shift ;;
        -h|--help) usage; exit 0 ;;
        *) echo "unknown option: $1" >&2; usage >&2; exit 2 ;;
    esac
done

case "$port" in
    ''|*[!0-9]*) echo "port must be a number, got '$port'" >&2; exit 2 ;;
esac

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
client="$root/src/client"
api="$root/src/api"
spa="$api/crest/spa"

step() { printf '\n\033[36m==> %s\033[0m\n' "$1"; }

for tool in npm uv; do
    command -v "$tool" >/dev/null 2>&1 || {
        echo "$tool is not on PATH. See README.md, Local development." >&2
        exit 1
    }
done

if [ "$skip_build" -eq 0 ]; then
    cd "$client"
    if [ "$clean_install" -eq 1 ] || [ ! -d node_modules ]; then
        step 'Installing client packages (npm ci)'
        npm ci
    fi
    step 'Compiling the web app (npm run build)'
    npm run build
fi

if [ ! -f "$spa/index.html" ]; then
    echo "No built web app in $spa. Run without --skip-build." >&2
    exit 1
fi
if [ ! -f "$spa/ngsw-worker.js" ]; then
    printf '\033[33mWARNING: the build has no service worker (ngsw-worker.js): browser notifications will not work.\033[0m\n' >&2
fi
printf '\033[32mWeb app is in %s\033[0m\n' "$spa"

cd "$api"
step 'Syncing the Python environment (uv sync)'
uv sync

bind=127.0.0.1
[ "$listen_all" -eq 1 ] && bind=0.0.0.0

step "Starting crest in prod mode on http://localhost:$port (Ctrl+C to stop)"
printf '    Browser notifications work as is. Set CREST_PUBLIC_URL when deployed behind HTTPS.\n'

# CREST_ENV is set for this command only, so nothing leaks into the caller's shell.
CREST_ENV=prod exec uv run uvicorn crest.main:create_app --factory --host "$bind" --port "$port" --proxy-headers
