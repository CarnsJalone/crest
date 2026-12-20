# syntax=docker/dockerfile:1

# Build context is the REPO ROOT: `docker build -t crest:<version> .`

# ---- web stage: compile the Angular app to static files (it ships inside the Python wheel) ----
FROM node:22-bookworm-slim AS web
WORKDIR /build/src/client
COPY src/client/package.json src/client/package-lock.json ./
RUN npm ci
COPY src/client/ ./
# angular.json writes the build to ../api/crest/spa. Fail the image if the API types drifted.
RUN npm run api:check && npm run build

# ---- build stage: deps + project into a self-contained venv, then gate on config validity ----
FROM ghcr.io/astral-sh/uv:python3.12-bookworm-slim AS builder

ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PYTHON_DOWNLOADS=never

WORKDIR /app

# Dependencies first so this layer caches across source-only changes.
COPY src/api/pyproject.toml src/api/uv.lock ./
RUN uv sync --locked --no-install-project --no-dev

COPY src/api/ .
COPY --from=web /build/src/api/crest/spa/ crest/spa/
# Legacy-UI CSS (pinned Tailwind CLI; removed with the Jinja UI), then the first-load budget gate.
RUN python tools/tailwind.py build && python tools/check_budget.py 
RUN uv sync --locked --no-dev --no-editable

# Build gates: a stale schema or an invalid example config fails the image build.
# (The personal config is never in the image; it is validated at app startup.)
RUN /app/.venv/bin/crest schema --check schema \
 && /app/.venv/bin/crest validate examples/config

# ---- runtime stage: slim, non-root, read-only rootfs friendly ----
FROM python:3.12-slim-bookworm AS runtime

# Numeric UID/GID so runtimes that enforce non-root (e.g. Kubernetes runAsNonRoot) can verify it from the image.
RUN groupadd --system --gid 999 app && useradd --system --uid 999 --gid app --no-create-home app

WORKDIR /app

# --no-editable above means the package lives inside the venv; only data files are copied besides.
COPY --from=builder --chown=app:app /app/.venv /app/.venv
COPY --from=builder --chown=app:app /app/schema /app/schema
COPY --from=builder --chown=app:app /app/examples /app/examples

ENV PATH="/app/.venv/bin:$PATH" \
    PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    HOST=0.0.0.0 \
    PORT=8000 \
    CREST_ENV=prod \
    CREST_LOG_LEVEL=info \
    CREST_DATABASE_PATH=/data/crest.db \
    CREST_BACKUP_DIR=/data/backups \
    CREST_CONFIG_DIR=/config \
    CREST_CONFIG_EXAMPLE_DIR=/app/examples/config

USER 999
EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD ["python", "-c", "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=3).status == 200 else 1)"]

CMD ["sh", "-c", "exec uvicorn crest.main:create_app --factory --host \"$HOST\" --port \"$PORT\" --log-level \"$CREST_LOG_LEVEL\" --proxy-headers --forwarded-allow-ips='*'"]
