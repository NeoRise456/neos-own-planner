# NeoPlanner server (`apps/server`)

Hono + Better Auth + Postgres. The server side of phase 7 (PLAN.md §14): **accounts** (7.4), **sync**
(7.5: `/api/upload` and the PowerSync Service's config) and **reminders** (7.6).

## Run it locally

Needs Docker Desktop (for Postgres and PowerSync) and Node 24.

```sh
cd apps/server
cp .env.example .env            # then set BETTER_AUTH_SECRET (openssl rand -base64 32)
docker compose up -d            # Postgres 17 on 127.0.0.1:5432, PowerSync on 127.0.0.1:8080
pnpm migrate                    # Better Auth's tables, then migrations/*.sql
pnpm sync:setup                 # PowerSync's roles, publication and storage (local only)
pnpm user:create --username neo --email you@example.com   # asks for the password
pnpm dev                        # http://localhost:3000
```

If 5432 or 8080 is taken, set `POSTGRES_PORT` / `POWERSYNC_PORT` in `.env` (and the port in
`DATABASE_URL`). PowerSync restarts on its own until `sync:setup` has run.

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
| `POST /api/upload` | A device's changes, for the signed-in account (below) |
| `GET /api/devices/connect?timeZone=America/Bogota` | A **WebSocket** a desktop keeps open to get reminders (below) |
| `PUT /api/devices/push` | Registers a phone for reminders through Google (below) |

## Uploads

`src/upload.ts`. The device sends its queue in order; the server applies it by core's rules
(PLAN.md §7 "Write policy") and answers only after the commit.

```
POST /api/upload
{ "owner": "<user id>", "changes": [{ "op": "PUT" | "PATCH" | "DELETE", "table": "tasks", "id": "…", "data": { … } }] }
→ 200 { "results": [{ "status": "applied" } | { "status": "ignored" | "rejected", "code": "…" }, …] }
```

- **One result per change, in order.** A rejected one is dropped and doesn't stop the others:
  the device then takes the server's version. Sending the same batch again is safe.
- `owner` is the account the device's data belongs to. It never decides who owns a row (the
  session does); it only stops a device from uploading into the wrong account (409).
- Up to **1000 changes and 10 MB** a request: longer queues are sent in parts, in order.

| Status | Meaning for the device |
|---|---|
| 200 | Done: take the changes off the queue, whatever each result says |
| 401 | No session: keep the queue, sign in again |
| 409 `other_owner` | This data belongs to another account: keep the queue, stop |
| 413 | Too big: send fewer at a time |
| 400 | Malformed request: a bug, not a conflict |
| 5xx | Nothing was written: try again later |

**The synced tables** (`migrations/001_synced_tables.sql`) mirror `packages/data`'s schema plus
`owner_id`. The key is `(owner_id, id)`, because ids are only unique inside an account
(`settings` has the same one everywhere). A new synced table or column needs a new numbered file
in `migrations/` (never edit one that has run); a table also goes in `powersync/powersync.yaml`. The
publication and its grants follow the schema: `pnpm sync:setup` locally, on every deploy in production.

## Reminders

`src/reminders.ts`. At the start of every minute, for each account with a signed-in device, core
decides what's due (PLAN.md §7a, TASK.md "Reminders") and it's sent to the desktops connected then
and to every phone. Each reminder is recorded in `reminders_sent` before it's sent, also when nobody
is connected: never twice, never later. The one exception, for desktops and phones alike: a reminder
changed to a time later than when it last went out (`sent_local`) goes out again.

### Desktop: a WebSocket

A device connects with its session token (`Authorization: Bearer …`) and its computer's IANA time
zone, used while the account's time zone setting is unset (with several devices, that of the last
to connect or register). It reconnects when its zone changes. It only listens; the server sends JSON:

```
{ "type": "reminder", "key": "…", "kind": "start" | "deadline", "taskId": "…", "day": "2026-12-16", "title": "Gym", "body": "Starts 18:00 · in 10m" }
{ "type": "summary", "key": "…", "day": "2026-12-16", "title": "Today", "body": "6 tasks · first at 09:00" }
```

`day` is where to look for the task: a routine task's own day, else its start, else its deadline.
A routine task nobody touched isn't stored, so its id alone finds nothing.

The server pings every 30 s: a device that hears nothing for about 90 s should reconnect.

| Refused with / closed with | Meaning for the device |
|---|---|
| 401 · close 4001 | The session ended (closed within a minute of it): don't reconnect, sign in again |
| 400 | Unknown time zone |
| close 4002 | A newer socket of this same device took its place: don't reconnect |
| close 1012, or anything else | The server restarted or the network dropped: reconnect, waiting longer each time |

One session = one device (`devices`), so signing out removes it. The open sockets live in this
process: run **one** API container.

### Phone: Google's push (FCM)

```
PUT /api/devices/push          (Authorization: Bearer <session token>)
{ "token": "<FCM token>" | null, "timeZone": "America/Bogota" }   → 204
```

The app calls it when it opens signed in, and when the token or the zone changes. `token: null` when
notifications aren't allowed: the phone stays registered, without reminders. A token is in one session
only: the last to register it takes it. 401: the session ended. 400 `malformed` /
`unknown_time_zone`, 413: a bug, don't repeat.

`src/push.ts` decides who and when, `src/fcm.ts` talks to Google (HTTP v1). The message has only
`data`, no `notification`: of several of those waiting for a phone without signal, Google delivers
just the last (docs/MOBILE.md "Messages with only data"). expo-notifications draws it from `title`,
`message`, `channelId` and `tag`, and gives it all to the app when it's tapped. `categoryId` puts the
"Done" button on it; an app that doesn't know it (0.1.0) shows the reminder without one. Google sees this and nothing else about the task:

```
{ "type": "reminder", "taskId": "…", "day": "2026-12-16", "tag": "…", "title": "Gym", "message": "Starts 18:00", "channelId": "reminders", "categoryId": "reminder" }
{ "type": "summary", "day": "2026-12-16", "tag": "…", "title": "Today", "message": "6 tasks · first at 09:00", "channelId": "summary" }
```

The text says nothing that stops being true if it's shown later: no "in 10m", as on the desktop.

- **Expiry:** Google keeps it for a phone without signal until the task's moment, then drops it. A
  reminder at the moment itself and the summary last 5 minutes.
- **`tag`** is the reminder's key (`start:<id>:2026-12-16T18:00`, `deadline:…`, `summary:2026-12-16`;
  `<id>` is the entry's for a routine task). The same reminder sent again replaces the one on screen,
  and the app reads from it what each one is about.
- **Passing failures** (no network, no answer in 10 s, 429, 5xx) are tried again up to 4 times in about
  two and a half minutes, never past the expiry. Each try asks core again: a task ticked, moved or
  deleted meanwhile sends nothing. Tries waiting when the server stops are lost.
- **A dead token** (`UNREGISTERED`) is removed. Any other refusal is logged with Google's code, never
  the token.
- The round doesn't wait for Google, so a slow or broken Google delays nothing else.

`FCM_SERVICE_ACCOUNT` is the credential (docs/MOBILE.md "Firebase, once"). Unset: the server runs
without this part and says so when it starts. Malformed: the same, and the log says what's wrong. If
Google refuses it, the log says so once, until a send works again.

**A reminder doesn't arrive?** `pnpm push:try --username neo` sends a real test one to the account's
phones and says what Google answered for each, why a phone gets none, and the last reminders the
server sent by itself. It changes nothing. `--type summary`, `--task <id>` (a tap opens it),
`--minutes <n>` (its moment, when it expires), `--count <n>`, `--as proxy` (drawn by Google Play services). In production, in the container:
`cd /repo/apps/server && node --import tsx scripts/push-try.ts --username neo`.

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
account is made; a few names are reserved (`admin`, `root`, `api`, …). Passwords: 6–128 characters.
In production, run the same scripts in the server container (Dokploy → Terminal), after
`cd /repo/apps/server` (the terminal opens at `/`):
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
