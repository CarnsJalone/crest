# How notifications work

crest sends notifications for two things: a check-back, the gentle "how did it go?" that follows a
wave, and a planned check-in that you asked for. Below is where each comes from, how it reaches you,
and what to set up for each way it can arrive.

## Check-backs

Each account has its own check-backs, browser subscriptions and notification services: a check-back
is only ever sent to the services of the person whose wave it is.

A check-back is a row in the database with a time on it. The server creates one in two cases:

- A wave is still open after your check-back time (`check_back_minutes` in `crest.yaml`). You
  started riding something out and never said how it ended.
- A break's timer ran out. Every break is timed (its own `minutes`, else `break_minutes` in
  `crest.yaml`). Starting a break makes its timer the only question on that wave; the wave's other
  pending check-back steps aside.

The server owns the clock, and every way of asking reads the same row, so you are never asked
twice. Once a check-back has been answered or shown, nothing else asks about it.

You can snooze a wave check-back up to three times; each snooze schedules a new one for later.

A break timer works differently. Adding time (+1, +3, +5 or +10 minutes on the break page, up to 120
minutes from the start) moves the break's end and replaces its check-back, and snoozing a break-timer
check-back does exactly that. Pressing Done resolves the timer and schedules a fresh wave check-back
(after `check_back_minutes`), so a wave left on the "How's the wave now?" step still gets asked about.
"I'm still riding" keeps that check-back (the wave stays open); starting the next break cancels it
as usual. Closing the wave resolves everything.

A break started by **I'm about to capsize** has the same timer check-back. **Try a different one**
resolves it and starts the new break's.

A break-timer notification opens the break page (where Done and more time live), not the close page.

## Planned check-ins

In **Reports › Patterns**, once one part of the day stands out, you can ask crest to check on you at
its hour ("Plan for tonight"), with a break ready or with none. Each account has one plan at a time;
setting another replaces it, and **Change › Cancel this plan** removes it.

A plan is not a check-back: it exists before any wave does. The hour is read in your own time zone.
When it comes, the card shows on any page, home included, with **Start it now** (or **There's a wave
swelling** when no break was picked) and **Waters are calm**. A due check-back is asked first, and a
plan waits while a wave is open. Four hours after its time, an unanswered plan is gone.

It is sent like a check-back: an open app shows it first, then every destination gets the same neutral
line. Tapping it opens home. Nothing is sent while you have a wave open (test waves aside): that wave's
own check-backs do the asking. The plan stays pending, so it is still sent if the wave ends within 30
minutes of its time, and the app shows it afterwards either way. A plan that could not be sent within 30 minutes is not sent late; the app
still shows it until it expires. Plans are left out of events, stats, history and logs.

## The open app always goes first

If crest is open on any device when a check-back comes due, the app shows it right there and
marks it as seen. Nothing is sent anywhere else. The break page only counts as showing it when the
page is open and visible, so a phone in a pocket still gets the notification.

Only a check-back that stays unseen gets sent out. The server waits a short grace period after it
comes due (20 seconds by default) to give an open app the chance to show it. After that, a
background worker inside the crest process sends it everywhere you have set up. It checks every
15 seconds and sends each check-back once. If one is still unsent 30 minutes after it came due
(because crest was down, for example), it is dropped instead of arriving hours late.

## What the message says

Every notification is the same neutral line:

> **crest**: How's the water?

It never names the habit or anything you wrote, because a notification can show up on a lock
screen or a shared computer. Tapping it opens the page where you close the wave.

## Where it can go

There are two kinds of destination, and you can use both at once. One that fails never stops the
others.

### Browser notifications

This is the built-in option and needs no outside service. You turn it on per browser in
**Integrations › Notifications › This browser**. After that, check-backs arrive as ordinary system
notifications, even when crest is closed.

Under the hood this is Web Push, the standard every modern browser supports:

1. When you turn it on, the browser asks its vendor's push service (Google for Chrome and Edge,
   Mozilla for Firefox, Apple for Safari) for a private delivery address and hands it to crest.
2. When a check-back is due, crest sends a short encrypted message to that address.
3. The push service wakes the browser, and crest's service worker inside it shows the
   notification.

crest signs every message with its own key pair so the push services know it is really crest.
The server makes this pair the first time it needs it and keeps it in the database. You never
type it. If the database is replaced, or you change the key, every browser has to turn
notifications on again.

Push services also ask each sender for a contact, in case something goes wrong. crest gives them
its own address (`CREST_PUBLIC_URL`) when that address is https. No email is ever sent, and
nothing personal is shared. Without an https address, crest uses a built-in placeholder that
Google, Mozilla and Microsoft accept. Apple refuses the placeholder, so Safari needs crest to run
on https.

Where they arrive depends on the device:

| Device | When it works |
|---|---|
| Android | Always, even with the browser closed |
| iPhone and iPad (iOS 16.4+) | Only from the Home Screen: in Safari, Share › Add to Home Screen, open crest from that icon, then turn notifications on |
| Windows, Mac, Linux | While the browser is running (on a Mac, closing its windows is fine) |

If the push service reports that a browser is gone, or a browser fails five times in a row, crest
forgets it. The page subscribes again the next time you open it in that browser.

### Notification services (Apprise)

For email, chat apps and everything else, crest talks to
[Apprise](https://github.com/caronc/apprise-api), a small self-hosted server that forwards one
message to almost any service: email, Telegram, Signal, Discord, ntfy, Pushover and many more.
crest hands the message to Apprise, which knows how to reach each one.

Add it in **Integrations › Notifications › Add Apprise**. Give the address where your Apprise server
runs, plus either a saved Apprise config key or a list of Apprise service URLs. Email is set up
there too, as an Apprise URL with your provider's mail server details.

Passwords, keys and service URLs are treated as secrets. The API never sends them back; the page
shows `********`, and saving that unchanged keeps the stored value. Each delivery attempt is
logged without the message text.

## Setting it up

### On your own computer

Browser notifications work on `localhost` with no settings at all, because browsers treat
localhost as secure.

- While developing, run the API and `npm start`, then open `http://localhost:4200`. The dev
  server includes a push-only service worker. It caches nothing, so live reload still shows your
  latest code.
- To run it the way production does, use `./.dev/prod-build.sh` (or `prod-build.ps1` on Windows), then open
  `http://localhost:8000`. This build's service worker also keeps an offline copy of the app.

Then go to **Integrations › Notifications › This browser**, switch **Notify me here** on, allow notifications, and press
**Send a test**. To see a real check-back arrive, start a wave and close the crest tab, leaving the
browser running.

A phone can't use your laptop's crest over plain `http://` on your home network: browsers only
allow push on a secure address.

### When crest is deployed

Put crest behind HTTPS (a reverse proxy with a certificate, or a tunnel), then tell it its
address:

```env
CREST_PUBLIC_URL=https://crest.example.org
```

The push services see this address as crest's contact, and notifications use it to link back to
the right page. Give just the address, as above: http or https, a host, an optional port, and no
path. crest refuses to start with anything else.

Two more things matter for a deployment:

- Keep the database on persistent storage. The signing keys live there.
- The server needs outbound HTTPS to the push services. This only matters if your network
  restricts outgoing traffic.

## Settings

| Setting | Default | What it does |
|---|---|---|
| `CREST_PUBLIC_URL` | none | Where crest is reached from outside. Used for links in notifications and as the push contact. |
| `CREST_VAPID_SUBJECT` | none | Overrides the push contact with a `mailto:` address or an https URL. Rarely needed: mainly for testing Safari against localhost. |
| `CREST_VAPID_PRIVATE_KEY` | none | Your own signing key (P-256, PEM form) instead of the one crest makes. |
| `CREST_CHECK_BACK_GRACE_SECONDS` | 20 | How long an open app gets to show a check-back before it is sent out. |
| `CREST_SCHEDULER_INTERVAL_SECONDS` | 15 | How often the background worker looks for due check-backs. |
| `CREST_SCHEDULER_ENABLED` | true | Set to false to stop sending anything outside the app. |

## When something doesn't work

The app has a live checklist in **Integrations › Notifications › Setup and troubleshooting**. It checks
the server, the secure address, the service worker, the browser's permission and the subscription,
and says what to fix for each one.

## API

For anyone scripting against crest, all under `/api/v1`:

- Planned check-ins: `GET`, `PUT` and `DELETE /plans/next`, `POST /plans/{id}/seen`,
  `POST /plans/{id}/calm`, `POST /plans/{id}/start`
- Check-backs: `GET /check-backs/pending`, `POST /check-backs/{id}/seen`,
  `POST /check-backs/{id}/snooze`
- Browser push: `GET /push/config`, `GET` and `POST /push/subscriptions`,
  `DELETE /push/subscriptions/{id}`, `POST /push/subscriptions/{id}/test`
- Notification services: `GET /integrations/catalog`, `GET` and `POST /integrations`,
  `GET`, `PATCH` and `DELETE /integrations/{id}`, `POST /integrations/{id}/test`

The full schema is at `/api/docs` on a running server.
