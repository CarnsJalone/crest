# Accounts and sign-in

crest has its own accounts. Everyone signs in, and every `/api/v1` route needs an account (or an
admin) except the few that make signing in possible: `/auth/status`, `/auth/setup`, `/auth/login`
and the two OIDC redirects. There are two roles:

- **Member**: logs waves, sees their own reports, check-backs, push subscriptions and notification
  services. Another person's data is invisible (a 404, never a 403).
- **Admin**: everything a member can do, plus the shared library (swells, breaks, principles,
  greetings, Settings › General), users, and sign-in settings.

## First run

On a new install, `/setup` makes the first admin (username, name, password). Anything already in
the database (waves, push subscriptions, notification services from before accounts existed) is
claimed by that first account. Setup works once; after that `/auth/setup` answers 409.

To skip the page (containers, automation), set `CREST_ADMIN_USERNAME` and `CREST_ADMIN_PASSWORD`.
The account is made at startup if there are no accounts yet, and never touched again.

## Local accounts

Passwords are hashed with Argon2id (8 to 256 characters, no composition rules). A session is an
opaque token in an `HttpOnly`, `SameSite=Lax` cookie (`crest_session`, 90 days, sliding; set
`CREST_SESSION_DAYS`). Only a hash of the token is stored, a new token is made at every sign-in, and
changing a password signs out the other devices. After 10 failed tries in 15 minutes for a username
or an address, sign-in answers 429 with `Retry-After`.

Admins add people in Settings › Users (with a password, or none for someone who will use a provider),
switch accounts off, reset passwords, and sign people out. There is always at least one active admin.

Locked out? On the machine that runs crest:

```bash
uv run crest users list
uv run crest users create NAME --admin  # asks for a password
uv run crest users reset-password NAME
uv run crest auth local-login on     # if password sign-in was switched off and the provider is down
```

## Providers (OIDC)

Settings › Integrations › Authentication adds any OpenID Connect provider: Authelia, Authentik,
Keycloak, Pocket ID, or anything that publishes a discovery document. The form shows the redirect
address (`<your address>/api/v1/auth/oidc/<id>/callback`) to register at the provider first. crest
uses the authorization-code flow with PKCE and checks the ID token (signature from the provider's
keys, issuer, audience, expiry, nonce).

Rules, in the order they apply when someone signs in:

1. An account already connected to this provider's subject signs in.
2. If **Match by email** is on and the provider says the email is verified and one account has it,
   that account is connected. Off by default; turn it on only for a provider you trust.
3. An account an admin added without a password, with no connection yet, takes the first sign-in
   whose username matches.
4. Otherwise, if **Add people when they first sign in** is on, an account is made from the claims.
   It never takes over an existing username.
5. Otherwise the sign-in is refused, with a reason on the sign-in page.

**Allowed groups** (if set) must include one of the person's groups. **Admin groups** make members
admins on every sign-in (and remove it when they leave the group, except the last admin). The groups
claim may be a dotted path, such as `realm_access.roles` on Keycloak.

One provider can be defined by the environment instead (`CREST_OIDC_ISSUER`, `CREST_OIDC_CLIENT_ID`,
`CREST_OIDC_CLIENT_SECRET`, and optionally `CREST_OIDC_ID`, `_NAME`, `_SCOPES`, `_GROUPS_CLAIM`,
`_ALLOWED_GROUPS`, `_ADMIN_GROUPS`, `_AUTO_REGISTER`). It shows as locked in the app. Removing the
variables switches it off rather than deleting it, so people stay connected.

Turning off the last provider switches password sign-in back on, and password sign-in cannot be
switched off while no provider is enabled. You cannot lock everyone out from the app.

Behind a reverse proxy, set `CREST_PUBLIC_URL` to the address people use, and make the proxy pass
`Host` and `X-Forwarded-Proto` unchanged. The redirect address and the "Secure" cookie rule come from
it.

## Safety notes

- Cross-site writes are refused: a `POST/PUT/PATCH/DELETE` under `/api/` whose `Sec-Fetch-Site` is
  `cross-site`, or whose `Origin` is not this site, answers 403 `cross_site`.
- Sign-in errors never say which of the username or password was wrong, and unknown usernames cost
  the same time as known ones.
- API tokens are not built yet. `current_user` in `crest/api/v1/deps.py` is the one place that turns
  a request into a person, so a token check would be added there.
