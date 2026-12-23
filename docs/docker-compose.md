# Self-hosting with Docker Compose

The short version is in the [README](../README.md#self-host-with-docker-compose). This page is the
full set of knobs. crest is one container with one SQLite file, so it is small to run.

## The full compose file

```yaml
services:
  crest:
    image: ghcr.io/carnsjalone/crest:latest
    restart: unless-stopped
    ports:
      - "8000:8000"
    volumes:
      - crest-data:/data                 # database and backups: keep this
      # - ./config:/config:ro            # optional: swells, breaks and principles as files
    environment:
      # Core
      CREST_LOG_LEVEL: info              # debug | info | warning | error
      # Where crest is reached from outside. Notifications link back to it, and browser push uses
      # it as its contact address. Not needed on localhost.
      # CREST_PUBLIC_URL: https://crest.example.org

      # Config (see config.md). Defaults suit the image: /config, mode auto.
      # CREST_CONFIG_MODE: auto          # auto | files | app
      # CREST_EDITOR_WRITES: "false"     # make a file-driven setup strictly read-only in the app

      # Notifications and the worker (see notifications.md)
      # CREST_SCHEDULER_ENABLED: "true"
      # CREST_SCHEDULER_INTERVAL_SECONDS: "15"
      # CREST_CHECK_BACK_GRACE_SECONDS: "20"
      # CREST_VAPID_SUBJECT: mailto:you@example.org     # override the browser push contact
      # CREST_VAPID_PRIVATE_KEY: ...                    # bring your own push key (PEM)

      # Backups: a nightly copy of the database
      # CREST_BACKUP_KEEP: "14"

      # Accounts and sign-in (see auth.md)
      # CREST_SESSION_DAYS: "90"
      # CREST_ADMIN_USERNAME: admin                     # first-run admin, ignored once any account exists
      # CREST_ADMIN_PASSWORD: change-me-on-first-run
      # CREST_OIDC_ISSUER: https://id.example.org
      # CREST_OIDC_CLIENT_ID: crest
      # CREST_OIDC_CLIENT_SECRET: ...
      # CREST_OIDC_NAME: SSO
      # CREST_OIDC_SCOPES: openid profile email groups
      # CREST_OIDC_ALLOWED_GROUPS: ""
      # CREST_OIDC_ADMIN_GROUPS: ""
      # CREST_OIDC_AUTO_REGISTER: "true"

volumes:
  crest-data:
```

Every setting is a `CREST_*` environment variable, read by `src/api/crest/settings.py`. Sign-in
settings, provider rules and recovery commands are in [auth.md](auth.md).

## With podman

The same image runs under podman, without compose. A named volume needs no setup:

```bash
podman run -d --name crest -p 8000:8000 -v crest-data:/data \
  --health-cmd="python -c \"import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health')\"" \
  ghcr.io/carnsjalone/crest:latest
```

podman ignores the image's own health check, so pass `--health-cmd` as above if you want one.

To keep the database in a folder of your own (rootless podman), map your user onto the image's user
(uid 999), or crest cannot write there:

```bash
mkdir -p crest-data
podman run -d --name crest -p 8000:8000 \
  --userns=keep-id:uid=999,gid=999 -v ./crest-data:/data:Z \
  ghcr.io/carnsjalone/crest:latest
```

The files then belong to you. `:Z` is for SELinux hosts and relabels the folder, so give crest a
folder of its own. `/data` is required in both forms. Releases up to 0.2.2 also need `CREST_LOG_LEVEL` in lower case.

## Volumes

| Mount | What | Notes |
|---|---|---|
| `/data` | the SQLite database and the nightly backups | persistent; back it up |
| `/config` | your swells, breaks and principles as YAML files | optional, mount **read-only** |

The config folder is never baked into the image, so a private config never ships in a public image.
Without `/config`, crest runs on its built-in items plus whatever you make in the app (Shape). See
[config.md](config.md).

## Behind a reverse proxy

The image already starts uvicorn with `--proxy-headers`, so `X-Forwarded-For` and
`X-Forwarded-Proto` are honoured. Terminate TLS at the proxy, forward to port 8000, and set
`CREST_PUBLIC_URL` to the public address. Browser push and installing the app both need HTTPS.

## Health checks

- `GET /health` answers while the process is up (the image's own `HEALTHCHECK` uses it).
- `GET /ready` answers once the database and config are loaded.

## Backups

crest copies the database nightly into `CREST_BACKUP_DIR` (`/data/backups` in the image) and keeps
the newest `CREST_BACKUP_KEEP` copies (14 by default). Because the folder is inside the `/data`
volume, back the volume up too if you want a copy off the machine.

## Upgrading

```bash
docker compose pull
docker compose up -d
```

Database migrations run at startup. Run **one instance only**: SQLite is the database, and the
worker that sends check-backs lives in the same process.

## Building the image yourself

```bash
docker build -t crest:$(grep -m1 '^version' src/api/pyproject.toml | cut -d'"' -f2) .   # context = repo root
```

The build compiles the Angular app first. It fails if the API types, a schema or the example config
is stale or invalid, or the first-load budget is exceeded. With `CREST_ENV=prod` (the image
default), a missing or invalid config stops startup.
