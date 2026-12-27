# NeoPlanner server (`apps/server`)

Hono + Better Auth + Postgres. Today: **accounts** (PLAN.md §14, step 7.4). Next:
`/api/upload` for sync (7.5) and the reminder scheduler (7.6).

## Run it locally

Needs Docker Desktop (for Postgres) and Node 24.

```sh
cd apps/server
cp .env.example .env            # then set BETTER_AUTH_SECRET (openssl rand -base64 32)
docker compose up -d            # Postgres 17, wal_level=logical, on 127.0.0.1:5432
pnpm migrate                    # creates Better Auth's tables
pnpm user:create --username neo --email you@example.com   # asks for the password
pnpm dev                        # http://localhost:3000
```

Try it:

```sh
curl -i -X POST localhost:3000/api/auth/sign-in/username \
  -H 'content-type: application/json' -d '{"username":"neo","password":"…"}'
# → header set-auth-token: <session token>
curl localhost:3000/api/auth/token -H 'authorization: Bearer <session token>'
# → {"token":"<JWT for PowerSync>"}
curl localhost:3000/api/auth/jwks
```

`pnpm test` needs no Docker: it runs the real server on PGlite (Postgres in WASM, in memory).

## Endpoints

| Endpoint | What |
|---|---|
| `GET /health` | `{ ok: true }` when Postgres answers, else 503 (Docker / Dokploy health check) |
| `POST /api/auth/sign-in/username` | `{ username, password }` → the session token in the **`set-auth-token`** header and `user.id` / `user.username` in the body. 5 tries per IP per minute, then 429. A username that breaks the rules gets 422, a wrong one or a wrong password 401 |
| `GET /api/auth/get-session` | The signed-in user and session (`Authorization: Bearer <session token>`) |
| `POST /api/auth/sign-out` | Ends the session |
| `GET /api/auth/token` | A **JWT for PowerSync** (EdDSA, 10 min, `sub` = user id, `aud` = `POWERSYNC_AUDIENCE`, nothing else about the user) |
| `GET /api/auth/jwks` | The public keys. PowerSync's `client_auth.jwks_uri` points here |
| `POST /api/auth/sign-up/email` | **Closed** (400 `EMAIL_PASSWORD_SIGN_UP_DISABLED`) |
| `POST /api/auth/sign-in/email`, `/is-username-available` | **Off** (404): one way in, and no way to probe which usernames exist |

## Accounts

Sign-up is closed; accounts are made on the server:

```sh
pnpm user:create --username neo --email you@example.com [--name "Neo"]
pnpm user:password --username neo      # new password + signs out every device
pnpm user:signout --username neo       # signs out every device, keeps the password (lost or lent PC)
```

The password is asked at a hidden prompt, or read from stdin when piped. Never pass it as a flag.
**Usernames** (`src/username.ts`): spaces around are dropped and letters lowercased first
(`" Neo "` signs in as `neo`), then: 3–30 characters, only `a–z`, `0–9`, `.` and `-`, starting
and ending with a letter or digit, never two `.`/`-` in a row. Same rules at sign-in and when an
account is made; a few names are reserved (`admin`, `root`, `api`, …). Passwords: 10–128 characters.
In production, run the same scripts in the server container (Dokploy → Terminal):
`node --import tsx scripts/create-user.ts --username … --email …`.

## Settings

All in `.env.example`. Secrets only in `.env` (git-ignored) or Dokploy's environment.
`BETTER_AUTH_SECRET` also encrypts the JWT signing keys stored in the `jwks` table:
changing it signs everyone out and needs the `jwks` rows deleted (new keys are made).

## Notes for production (step 7.3)

- The server must only be reachable through Traefik (no published port): the login rate
  limit reads the client IP from `X-Forwarded-For`, which Traefik sets.
- The tables Better Auth owns (`user`, `session`, `account`, `verification`, `jwks`,
  `rateLimit`) must **never** be in PowerSync's publication: list only the app's tables.
- `Dockerfile` builds from the monorepo root; it runs `migrate` and then the server.
