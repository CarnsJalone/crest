# syntax=docker/dockerfile:1

# ---- build stage: deps + project into a self-contained venv, then gate on config validity ----
FROM ghcr.io/astral-sh/uv:python3.12-bookworm-slim AS builder

ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PYTHON_DOWNLOADS=never

WORKDIR /app

# Dependencies first so this layer caches across source-only changes.
COPY pyproject.toml uv.lock ./
RUN uv sync --locked --no-install-project --no-dev

COPY . .
# CSS first (pinned Tailwind standalone CLI, checksum-verified) so the wheel ships it.
RUN python tools/tailwind.py build && python tools/check_budget.py
RUN uv sync --locked --no-dev --no-editable

# Build gates: a stale schema or an invalid example flow fails the image build.
# (The personal flow is never in the image; it is validated at app startup.)
RUN /app/.venv/bin/crest schema --check schema/flow.schema.json \
 && /app/.venv/bin/crest validate examples/flow.example.json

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
    CREST_FLOW_PATH=/config/flow.json \
    CREST_FLOW_EXAMPLE_PATH=/app/examples/flow.example.json

USER 999
EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD ["python", "-c", "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=3).status == 200 else 1)"]

CMD ["sh", "-c", "exec uvicorn crest.main:create_app --factory --host \"$HOST\" --port \"$PORT\" --log-level \"$CREST_LOG_LEVEL\" --proxy-headers --forwarded-allow-ips='*'"]
