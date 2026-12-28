# crest

crest helps you ride out a craving when it hits, and keeps a private journal of every wave, so you
can watch them get smaller. It is warm, never shaming, and made to be used one-handed on a phone,
mid-craving.

## Why it exists

**Urges are waves.** A craving rises, peaks and falls, usually within minutes, if you neither act on
it nor fight it. Marlatt called learning to watch it pass *urge surfing*, from his work on relapse
prevention. A brief urge-surfing instruction helped people cut down in Bowen & Marlatt (2009),
*Surfing the urge: brief mindfulness-based intervention for college student smokers*, Psychology of
Addictive Behaviors 23(4), 666-671.

**Waves ridden, not a streak.** A broken streak invites the "I've blown it anyway" spiral that
relapse prevention calls the abstinence violation effect (Marlatt & Gordon, *Relapse Prevention*,
1985). So crest counts the waves you ride. Every one stays counted. A slip is logged, with no reset
and no scolding.

**Something for your hands and eyes.** Visual puzzles compete with craving imagery in your head:
three minutes of Tetris cut craving strength by about 13 points on a 0-100 scale (Skorka-Brown,
Andrade & May, 2015). crest has short games for that. They help the wave pass while you play; they
don't stop urges. More in [docs/psychology/](docs/psychology/game-depth-and-craving-science.md).

**Noticing what stirs it.** What makes a wave rise (a *swell*) and what helps (a *break*) is how you
learn your own patterns. Reports show them back to you: waves ridden, day by day, what eases them,
and when they rise, with a check-in you can plan for that hour.

crest is a companion, not treatment. If you are in crisis, call or text 988 (US). The app keeps
that line one tap away.

## How it works

1. Tap **There's a wave swelling**.
2. Pick what's stirring it: the **swell**.
3. Rate it, if you like. Skipping is fine.
4. Pick a **break**, or tap **I can't decide** and let crest choose.
5. The break is timed. When it ends, rate the wave again.
6. Say how it went: *I rode it out*, *I'm still riding* (pick another break), or *I slipped*.
7. Leave mid-wave and crest checks back with you later.

Home has two more buttons:

- **I'm about to capsize** starts a random break in one tap. How strong the wave was, how strong it
  is now and what stirred it are asked afterwards, and every question can be skipped.
- **Waters are calm right now** logs a check-in.

Save a few trusted contacts under **Support** and reaching out to one becomes a break: one tap
opens a text on your phone. Only you press Send ([docs/support.md](docs/support.md)).
After a wave you can leave yourself a note, and it comes back the next time the same swell does.

A **swell** is what makes a wave rise. A **break** is what a wave breaks on, like a reef or a
jetty: one thing that helps. A **principle** is an idea to keep in mind along the way. They ship
with crest, and you can make your own in the app or as files ([docs/config.md](docs/config.md)).

Each person who signs in keeps a private journal. Nobody else sees your waves.

## Self-host with Docker Compose

Save as `compose.yaml`, then `docker compose up -d`.

```yaml
services:
  crest:
    image: ghcr.io/carnsjalone/crest:latest
    restart: unless-stopped
    ports:
      - "8000:8000"
    volumes:
      - crest-data:/data
      # - ./config:/config:ro        # optional: your own swells, breaks and principles as files
    # environment:
    #   CREST_PUBLIC_URL: https://crest.example.org   # where you reach it from outside

volumes:
  crest-data:
```

Open `http://localhost:8000`. The first visit creates the admin account. More options, reverse
proxy, backups and upgrades: [docs/docker-compose.md](docs/docker-compose.md).

## Run it locally

```bash
cd src/api && uv sync && uv run uvicorn crest.main:create_app --factory --reload   # API on :8000
cd src/client && npm ci && npm start                                               # app on :4200
```

You need [uv](https://docs.astral.sh/uv/) and Node 22+. Everything else (checks, e2e, the
production-style build) is in [docs/dev.md](docs/dev.md).

## AI

Yes, this project was built using the help of Anthropic LLMs.
Yes, a humans mind still guided the solution architecture.
Yes, the quality of source code is much higher because of LLMs than otherwise acheivable by a single human contributor.

## More

- [docs/config.md](docs/config.md): your own swells, breaks and principles, and the editor in the app
- [docs/docker-compose.md](docs/docker-compose.md): self-hosting in full
- [docs/dev.md](docs/dev.md): developing, checks and privacy tooling
- [docs/auth.md](docs/auth.md): accounts and sign-in providers
- [docs/notifications.md](docs/notifications.md): check-backs, push and other channels
- [docs/games.md](docs/games.md): the games
- [docs/support.md](docs/support.md): trusted contacts and returning notes
- [docs/psychology/](docs/psychology/game-depth-and-craving-science.md): the research behind them

MIT licensed ([LICENSE](LICENSE)).
