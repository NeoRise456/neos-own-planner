# Server setup — VPS, Dokploy, Postgres, PowerSync, API (phase 7)

Step-by-step guide to put the NeoPlanner server on our VPS (Linux, 4 GB RAM, Dokploy with
Docker + Traefik) under `neomaticlabs.com`. Written 2026-12-17 for PLAN.md §14 steps 7.3–7.5.
Architecture and decisions: PLAN.md §7 and §7a. Account edge cases: EDGE-CASES.md.

**Markers used below**

- ✅ **checked** against the current Dokploy / PowerSync / Better Auth docs (Context7, 2026-12-17)
  or against our own code in `apps/server`.
- ⚠️ **assumption**: reasonable, not confirmed. Check it on the first deploy.
- ⏳ **pending**: not done yet.

**What exists today:** `apps/server` (accounts, the app's tables, `/api/upload`, the reminder
scheduler, the PowerSync config) and the production compose file `docker-compose.prod.yml` at the
repo root, with everything in it. The setup goes in **two stages**:

| Stage | When | What goes live |
|---|---|---|
| **1. Accounts** | live since 2026-12-27 (7.3 + 7.4) | Postgres + the API: sign in, JWT, JWKS. No sync yet |
| **2. Sync** | live since 2026-12-27 (7.5) | PowerSync: three variables, one deploy and its domain (§6.2) |

```
                     internet (HTTPS, Let's Encrypt)
                               │
                       Traefik (Dokploy's)
                ┌──────────────┴───────────────┐
   api.planner.neomaticlabs.com    sync.planner.neomaticlabs.com   (stage 2)
                │ :3000                        │ :8080
          ┌─────▼──────┐   GET /api/auth/jwks  ┌─▼──────────┐
          │ api        │◀──────────────────────│ powersync  │
          │ Hono +     │   (internal network)  │ Service    │
          │ Better Auth│                       └─────┬──────┘
          └─────┬──────┘                             │ logical replication (read only)
                │ reads/writes                       │ + its own storage database
          ┌─────▼────────────────────────────────────▼─┐
          │ postgres   (never published)               │
          │   planner            ← app data + accounts │
          │   powersync_storage  ← PowerSync's own     │
          └────────────────────────────────────────────┘
```

---

## 1. DNS

Hostnames (confirmed 2026-12-26):

| Hostname | Points to | Used by |
|---|---|---|
| `api.planner.neomaticlabs.com` | the API (port 3000 inside) | sign-in, `/api/auth/token`, `/api/upload` (7.5), the reminder WebSocket (7.6) |
| `sync.planner.neomaticlabs.com` | the PowerSync Service (port 8080 inside) | the app's sync stream (stage 2) |

The domain's DNS is at **Hostinger**. Create two **A records** pointing to the VPS's public IPv4
✅ (Dokploy: "Domains → Others": A record to the server IP, then the domain in Dokploy):

1. Hostinger hPanel → **Domains** → `neomaticlabs.com` → **DNS / Nameservers** → **DNS records** ⚠️
   (menu names from memory; the zone editor is the part that lists A, CNAME and MX records).
2. Add: type **A**, name **`api.planner`**, points to **the VPS IP**, TTL **300** (5 minutes, so a
   mistake is quick to fix; the default is fine too).
3. Add the same with name **`sync.planner`**. Nothing answers on it until stage 2.
4. Hostinger completes the name: `api.planner` becomes `api.planner.neomaticlabs.com`. Don't type
   the whole hostname in the name field.

- ⚠️ If the VPS also has IPv6 and you add AAAA records, make sure Traefik answers on IPv6 too;
  otherwise leave IPv6 out. A records alone are enough.
- Hostinger's DNS doesn't proxy traffic (unlike Cloudflare's orange cloud), so the API sees each
  visitor's real IP and the login limit (5 tries per IP per minute) counts per visitor.
- Check from your PC after a few minutes: `nslookup api.planner.neomaticlabs.com` → the VPS IP.

The address the app connects to is fixed when the app is built (EDGE-CASES.md H19), so pick names
you won't want to change.

## 2. The VPS itself

- The firewall only needs **22** (SSH), **80** and **443** (Traefik) open, plus Dokploy's panel
  until the panel has its own domain.
- **Never publish Postgres' port.** A port published by Docker (`ports:`) bypasses the host
  firewall (ufw), so `5432:5432` would be open to the internet whatever ufw says. In our compose
  only Traefik reaches the API and PowerSync; nothing has `ports:`.
- The API must also have **no published port**: the login limit reads the client IP from
  `X-Forwarded-For`, which only Traefik may set (✅ `apps/server/README.md`).

## 3. Dokploy: one Compose app

### 3.1 Create it

Menu names follow Dokploy's docs as of 2026-12-27 (the version with the project canvas) ✅.

1. In the project (`Planner`), pick **Compose** ("a multi-container stack from a compose file").
   Name: `server`. Leave the internal name Dokploy generates.
2. **Type: Docker Compose**, not Swarm (the docs call it *Stack*). Swarm mode ignores `build`, and
   our API image is built from the repo ✅.
3. **Settings → Source:** the Git repository `https://github.com/NeoRise456/neos-own-planner.git`
   (public, so the GitHub provider or plain Git both work), branch `main`. Dokploy builds what is
   **pushed** to GitHub, not what is on your PC.
4. **Compose path:** `./docker-compose.prod.yml` (the file below, at the **repo root**).
   It sits at the root because the API image builds from the repo root.
5. **Networks: nothing to set.** ✅ *Isolated Deployments* is deprecated and no longer offered for
   new services. Dokploy adds only the services that have a domain to `dokploy-network` and keeps
   them on the app's own network too, so `planner-postgres` stays private. Services on
   `dokploy-network` see every other app's services there by name, which is why ours are called
   `planner-…`. Leave **Attach to dokploy-network without a domain** off for `planner-postgres`.
6. **Environment:** the variables from §4, with **Create .env file** on. ✅ Dokploy writes them to a
   `.env` next to the compose file but does **not** inject them into containers by itself: the
   compose file references each one with `${NAME}`.
7. **Settings → Networking → Domains** (after the first deploy, see §6): for each hostname choose
   the service and the port, **HTTPS on**, certificate **Let's Encrypt**. ✅ Dokploy adds the
   Traefik labels at deploy time (check with **Preview Compose**), so **redeploy after adding a
   domain**.

| Domain | Service | Container port | Stage |
|---|---|---|---|
| `api.planner.neomaticlabs.com` | `planner-api` | 3000 | 1 |
| `sync.planner.neomaticlabs.com` | `planner-powersync` | 8080 | 2 |

### 3.2 The compose file (`docker-compose.prod.yml` at the repo root)

| Service | What it is |
|---|---|
| `planner-postgres` | The database. Never published |
| `planner-api` | The API. On start it makes or updates the tables, then serves |
| `planner-sync-setup` | The API's image, run **once per deploy** as the superuser (`scripts/sync-setup.ts`): PowerSync's roles and their passwords, what it may read, the publication, the `powersync_storage` database. Then it stops: **`Exited (0)` is its normal state** |
| `planner-powersync` | The PowerSync Service with our config inside its image (`apps/server/powersync/Dockerfile`) |

The order is postgres → api (healthy) → sync-setup (finished without errors) → powersync. If
sync-setup fails, the deploy says so, the API stays up, and its log in **Containers** has the reason.

Notes:

- ✅ PowerSync: `wal_level=logical` is required; `start -r unified` (the default) runs the API and
  replication in one process and applies its storage migrations on start; `/probes/liveness`
  answers 200 when alive; pin a version tag (`latest` can jump major versions).
- ✅ PowerSync's source and storage databases may live on the **same Postgres server** from
  version 14 on (separate databases, as here).
- ⚠️ `max_slot_wal_keep_size=2GB` is our choice, not a PowerSync default. PowerSync's docs say to
  keep it at half the disk or less; if the slot is ever dropped, PowerSync replicates again from
  scratch, which is quick for one person's planner. Lower it if the VPS disk is small.
- ✅ The API image copies `packages/core` and `packages/data` too (the upload rules live there) and
  installs with `--filter server...`.
- ✅ Dokploy: files from the repo can't be mounted with `./…` paths (each deploy re-clones the
  repo and the mounts go empty). That's why the PowerSync config is copied into an image instead.
- The three stage-2 variables and `POWERSYNC_AUDIENCE` are required (`${VAR:?…}`): without one of
  them the deploy stops with its name, before touching what's running.

## 4. Environment variables

Set in Dokploy → the compose → **Environment**. Never commit real values; generate each secret
with `openssl rand -hex 32` (Git Bash has `openssl`) and **keep a copy of all of them in your
password manager**. Use hex (only `0–9 a–f`), not base64: the database passwords go inside
connection URLs (`DATABASE_URL`, `PS_SOURCE_URI`), where `/`, `+`, `@` or `=` would break them. Names and meanings come from `apps/server/.env.example` ✅.

| Variable | Used by | Value | Notes |
|---|---|---|---|
| `POSTGRES_USER` | postgres | `postgres` | The superuser, only for setup and backups |
| `POSTGRES_PASSWORD` | postgres | random | Set before the **first** deploy: Postgres only reads it when the volume is empty |
| `PLANNER_API_PASSWORD` | api (`DATABASE_URL`) | random | Password of the `planner_api` role (§6) |
| `BETTER_AUTH_SECRET` | api | random, 32+ chars | Signs sessions and encrypts the JWT signing keys (`jwks` table). Changing it signs everyone out and needs the `jwks` rows deleted |
| `BETTER_AUTH_URL` | api | `https://api.planner.neomaticlabs.com` | Public URL; also the JWT issuer |
| `POWERSYNC_AUDIENCE` | api | `https://sync.planner.neomaticlabs.com` | The JWT `aud`. Must be **exactly** the value in PowerSync's `client_auth.audience` |
| `TRUSTED_ORIGINS` | api | leave empty (default `http://tauri.localhost,http://localhost:1420`) | Only matters for requests from the webview. Sign-in is planned to go through Rust (PLAN.md 7.4), where CORS doesn't apply |
| `TRUSTED_PROXIES` | api | leave empty | ⚠️ Traefik is the only proxy and replaces any `X-Forwarded-For` a visitor sends. Confirm with the rate-limit test in §8 |
| `SIGN_IN_PER_MINUTE` | api | `5` (default) | Login tries per IP per minute |
| `FCM_SERVICE_ACCOUNT` | api | the key file in base64, on one line (§6.3) | **Secret.** Google's credential for the phone's reminders. Empty or malformed: the server runs without them, and its log says why. Not the plain JSON: Dokploy's `.env` changes any `$` in it |
| `POWERSYNC_REPL_PASSWORD` | sync-setup, powersync | random, hex only | Password of `powersync_role`. To change it: edit it here and deploy |
| `POWERSYNC_STORAGE_PASSWORD` | sync-setup, powersync | random, hex only | Password of `powersync_storage_user`. Same |
| `POWERSYNC_ADMIN_TOKEN` | powersync | random | Opens PowerSync's diagnostics API (§7.2). Only in Dokploy's Environment |

`PORT` is fixed to 3000 in the compose file. ✅ PowerSync's `!env` tag only substitutes variables
whose names start with `PS_`, which is why the compose file passes everything to it as `PS_…`.

## 5. PowerSync (stage 2)

### 5.1 How it checks the app's JWT ✅

1. The app signs in at the API and keeps the session token (bearer).
2. The app's Rust connector asks `GET /api/auth/token` (with the bearer) for a JWT: EdDSA, 10 min,
   `sub` = user id, `aud` = `POWERSYNC_AUDIENCE`, no email or name (`apps/server/src/auth.ts`).
3. The app connects to `https://sync.planner.neomaticlabs.com` with that JWT.
4. PowerSync fetches the public keys from `client_auth.jwks_uri` (the API's `/api/auth/jwks`,
   through the internal network), checks the signature with the key whose `kid` matches, checks
   that `aud` is in `client_auth.audience` and that `iat`/`exp` are present (it refuses tokens
   older than 60 minutes; ours last 10).
5. `auth.user_id()` in the sync streams is the JWT's `sub`, so each user gets only rows whose
   `owner_id` is their id. The device never chooses its own filter.

Writes never go through PowerSync: the app uploads its queue to the API's `/api/upload` (7.5),
which stamps `owner_id` from the session and applies the rules (PLAN.md §7 "Write policy").

### 5.2 The config file (`apps/server/powersync/powersync.yaml`)

`apps/server/powersync/Dockerfile` copies it into the PowerSync image, so a change to it goes live
with a normal push and deploy. What differs between machines, and every secret, comes from the
`PS_…` variables in the compose file.

- ✅ Format (`replication`, `storage`, `sync_config`, `client_auth.jwks_uri` / `audience`,
  `api.tokens`, `telemetry`), `config: edition: 3`, `auto_subscribe` inside each stream, several
  `queries` in one stream, `auth.user_id()` = the JWT `sub`.
- `PS_JWKS_URI` is `http://planner-api:3000/…`, over the app's own network. PowerSync 1.32.4
  accepts it ✅ (2026-12-27, this compose file on a local Docker). If a later version refuses an
  internal address, set `client_auth.block_local_jwks: false` or point it at
  `https://api.planner.neomaticlabs.com/api/auth/jwks`.
- **A new synced table** goes in `packages/data`'s schema, a migration, and this file. The
  publication and the grants follow the schema on the next deploy; a test fails if this file and
  the schema don't list the same tables.
- A changed sync config makes PowerSync process the data again, while the old config keeps
  serving until that's done ✅.

## 6. First start

### 6.1 Stage 1 — accounts

1. **DNS** records from §1.
2. **Dokploy:** the compose app from §3.1 with all the variables from §4. **Deploy.** This first
   one stops with `planner-api is unhealthy`: the role it connects as doesn't exist until step 3
   (its log says `password authentication failed for user "planner_api"`).
3. **Create the API's database role.** Dokploy → the compose → **Containers** →
   the `planner-postgres` container's menu → **Terminal** (or `docker exec -it <postgres container> sh` over SSH), then
   `psql -U postgres -d planner`:
   ```sql
   CREATE ROLE planner_api LOGIN PASSWORD '<PLANNER_API_PASSWORD>';
   ALTER DATABASE planner OWNER TO planner_api;
   ```
   In Postgres 15+ the `public` schema belongs to the database owner, so `planner_api` can create
   tables there: Better Auth's and the app's ✅ (this order rehearsed locally with this compose
   file, 2026-12-26).
4. **Deploy again.** On start `planner-api` runs `migrate` (Better Auth's tables: `user`,
   `session`, `account`, `verification`, `jwks`, `rateLimit`; then the app's, from
   `apps/server/migrations/`), then the server ✅ (`Dockerfile`). The first time, the log shows
   `create table …` and `ran 001_synced_tables.sql`; after that, `tables up to date`.
5. **Domain** `api.planner.neomaticlabs.com` → service `planner-api`, port 3000, HTTPS, Let's Encrypt.
   Redeploy. Give Traefik about 10 seconds to get the certificate ✅.
6. **Your account.** Dokploy → **Containers** → `planner-api`'s menu → **Terminal**:
   ```sh
   cd /repo/apps/server   # Dokploy's terminal opens at /, where `tsx` isn't found
   node --import tsx scripts/create-user.ts --username neo --email <your email>
   ```
   It asks for the password at a hidden prompt (6–128 characters) ✅ (`apps/server/README.md`).
   Usernames: 3–30 characters, `a–z 0–9 . -`, stored lowercase ✅ (`apps/server/src/username.ts`).
   A forgotten password: `node --import tsx scripts/set-password.ts --username neo` (also signs out
   every device). A lost or lent PC: `node --import tsx scripts/sign-out.ts --username neo` signs
   the account out everywhere and keeps the password.
7. Run the stage-1 checks in §8.

### 6.2 Stage 2 — sync

No SQL, no File Mount: the deploy does it (§3.2). It doesn't matter if some of it was already done
by hand; it's brought to the same state, passwords included.

1. **Environment:** add `POWERSYNC_REPL_PASSWORD`, `POWERSYNC_STORAGE_PASSWORD` and
   `POWERSYNC_ADMIN_TOKEN` (§4), each with its own `openssl rand -hex 32`. Save.
2. **Deploy.** `planner-sync-setup` ends as `Exited (0)` with `PowerSync can read: tasks, tags, …`
   in its log; `planner-powersync` turns healthy.
3. **Domain** `sync.planner.neomaticlabs.com` → service `planner-powersync`, port 8080, HTTPS, Let's
   Encrypt. **Deploy** again.
4. Run the stage-2 checks in §8.

If `planner-sync-setup` ends with an error:

| Its log says | What to do |
|---|---|
| `password authentication failed for user "postgres"` | `POSTGRES_PASSWORD` isn't the one the volume was made with (Postgres only reads it the first time). In `planner-postgres`' terminal: `psql -U postgres -d planner`, then `\password postgres`, and type the value from Environment |
| `POWERSYNC_… can only have letters and digits` | Make that one again with `openssl rand -hex 32` |

### 6.3 Reminders on the phones

Two deploys, so that if something fails it's clear which part did. Nothing changes for the desktop.

1. **Deploy** without `FCM_SERVICE_ACCOUNT`. `planner-api`'s log says `ran 003_push_devices.sql` and `ran 004_reminder_sent_again.sql`, then
   `Phone reminders off: FCM_SERVICE_ACCOUNT isn't set`. The signed-in desktops stay signed in. The
   version before this one also works on the new tables, so going back needs nothing else.
2. **The key** (MOBILE.md "Firebase, once"), in PowerShell:
   ```powershell
   [Convert]::ToBase64String([IO.File]::ReadAllBytes("$HOME\.neoplanner\fcm-service-account.json")) | Set-Clipboard
   ```
   Paste it as `FCM_SERVICE_ACCOUNT` in **Environment**, save and **Deploy**. The log says
   `Phone reminders on (Firebase project …)`.
3. **Try it**, once the phone's app is signed in and its notifications allowed. In `planner-api`'s terminal:
   ```sh
   cd /repo/apps/server && node --import tsx scripts/push-try.ts --username neo
   ```

| What it says | What to do |
|---|---|
| In the log: `PHONE REMINDERS ARE OFF: FCM_SERVICE_ACCOUNT isn't…` or `has…` | It was copied badly. Everything else works meanwhile: copy the key again and deploy |
| In the log, once: `Phone reminders aren't going out: Google refuses FCM_SERVICE_ACCOUNT (…)` | The reason is in the brackets: see the two rows about the credential and `403 PERMISSION_DENIED` |
| `has no phone` | Open the app on the phone, signed in |
| `it has no address` | Allow notifications: the app's Settings → Reminders |
| `Google didn't accept the credential` | The key was deleted in Google's console: make another |
| `403 PERMISSION_DENIED` | `planner-push` lacks the role **Firebase Cloud Messaging API Admin** |
| `403 SENDER_ID_MISMATCH` | The app was built with another project's `google-services.json` |
| `Google accepted it`, and nothing on the screen | It's the phone: signal, battery limits, the app's notifications in Android's settings |

## 7. Backups, monitoring, updates

### 7.1 Backups

- **Our setup (decided 2026-12-26):** Dokploy's own Postgres backups for a database inside a
  compose ✅, sent to an **S3-compatible store that runs on this same VPS**. First add it in
  **Settings → S3 Destinations** (its endpoint, bucket, access key, secret key), then the compose →
  **Backups**: database type PostgreSQL, service `planner-postgres`, user `postgres`, database `planner`, schedule
  `0 3 * * *` (daily, server time = UTC), **keep the latest** 14.
- ⚠️ **A store on the same VPS protects against mistakes, not against losing the VPS.** A deleted
  task, a bad migration or a broken Postgres volume can be restored from it; a dead disk, a
  hacked server or a closed hosting account takes the backups too. Until there's a second
  server, **download a backup to your PC now and then** (once a month, and before big changes
  like stage 2). Moving the destination to another machine later is only a change in
  **Settings → S3 Destinations**.
- Back up only `planner`. `powersync_storage` is rebuilt by PowerSync from `planner`.
- Without S3: a daily `pg_dump` from **Schedule Jobs** to a folder on the VPS works, but it dies
  with the VPS. Copy it off the server regularly.
- **Try a restore once** before relying on it ⚠️ (into a scratch database: `createdb` + `psql` or
  `pg_restore`, depending on the file Dokploy writes).
- Keep `BETTER_AUTH_SECRET` and the other secrets in your password manager. Without the secret,
  the data is fine, but every session and the stored signing keys are lost.
- Dokploy can also back up itself (its settings) to the same destination: **Web Server → Backups**.

### 7.2 Health and certificates (EDGE-CASES.md H19)

- **An uptime monitor outside the VPS** (a hosted free one, or Uptime Kuma on another machine; one
  on the same VPS goes down with it):
  - `https://api.planner.neomaticlabs.com/health` → 200 and `{"ok":true}` (503 = Postgres down) ✅;
  - stage 2: `https://sync.planner.neomaticlabs.com/probes/liveness` → 200 ✅ (reachable
    through the domain because probes are on the same port);
  - **certificate expiry** on both hostnames, warning at 14 days left. Traefik renews Let's
    Encrypt certificates by itself ⚠️ (about 30 days before expiry); the monitor catches a renewal
    that silently fails. Let's Encrypt no longer emails expiry warnings ⚠️.
- **Dokploy notifications** ✅ (Telegram, Discord, email, ntfy…): App Build Error, Database Backup,
  Docker Cleanup, Server Threshold. Set a memory threshold, e.g. 85%, in **Monitoring** ✅ (the
  thresholds are for the whole server, not per service).
- **Disk:** Dokploy's Docker cleanup keeps old images from filling the disk; with
  `max_slot_wal_keep_size` a stopped PowerSync can't either.
- Stage 2: PowerSync's diagnostics endpoint shows replication state and errors ✅:
  `curl -X POST https://sync.planner.neomaticlabs.com/api/admin/v1/diagnostics -H "Authorization: Bearer <POWERSYNC_ADMIN_TOKEN>" -H "content-type: application/json" -d "{}"`.

### 7.3 Updates

- **The API:** push to `main`, then **Deploy** in Dokploy (or turn on Autodeploy). The container
  migrates on start ✅. A few seconds of downtime are fine: the app works offline and uploads later.
- **PowerSync:** change the pinned tag on purpose after reading its release notes (in
  `apps/server/powersync/Dockerfile` and the development compose), then deploy ✅ (stable tags like `1.23.0`; `latest` is for development only). Like the Tauri plugin, never
  automatically.
- **Postgres:** `postgres:17` gets minor updates on redeploy. **Never change the major version**
  (17 → 18) without a dump + restore: the data folder isn't compatible.
- ⏳ Compaction: PowerSync's storage grows with every change; the image's `compact` command
  compacts it ✅, and the docs suggest a schedule (hourly on storage version 4). For one person's
  planner it can wait. When needed: a Dokploy Schedule Job that runs `compact` with the same
  image and config ⚠️ (exact command to settle in 7.5).

## 8. Checking it works before connecting the app

From your PC (PowerShell: use `curl.exe`, not the `curl` alias). Replace `<…>`.

**Stage 1**

| Check | Command | Expected |
|---|---|---|
| DNS | `nslookup api.planner.neomaticlabs.com` | the VPS IP |
| Health + HTTPS | `curl.exe -i https://api.planner.neomaticlabs.com/health` | `200`, `{"ok":true}`, no certificate error |
| Postgres closed | `Test-NetConnection <VPS IP> -Port 5432` | `TcpTestSucceeded : False` |
| API only through Traefik | `Test-NetConnection <VPS IP> -Port 3000` | `False` (unless Dokploy's panel is still on 3000; then the panel answers, not the API) |
| Sign-up closed | `curl.exe -i -X POST https://api.planner.neomaticlabs.com/api/auth/sign-up/email -H "content-type: application/json" -d "{\"email\":\"x@example.com\",\"password\":\"aaaaaaaaaaaa\",\"name\":\"x\"}"` | `400`, `EMAIL_PASSWORD_SIGN_UP_DISABLED` |
| Sign in | `curl.exe -i -X POST https://api.planner.neomaticlabs.com/api/auth/sign-in/username -H "content-type: application/json" -d "{\"username\":\"neo\",\"password\":\"<password>\"}"` | `200` and a `set-auth-token` header |
| PowerSync JWT | `curl.exe https://api.planner.neomaticlabs.com/api/auth/token -H "authorization: Bearer <session token>"` | `{"token":"ey…"}`. Its middle part (base64) has `sub` = your user id, `aud` = `https://sync.planner.neomaticlabs.com`, `exp` 10 min after `iat` |
| Public keys | `curl.exe https://api.planner.neomaticlabs.com/api/auth/jwks` | `{"keys":[{"kty":"OKP","crv":"Ed25519","kid":…}]}` |
| Login limit | 6 sign-ins with a wrong password within a minute | the 6th gets `429`. Then a sign-in from **another network** (phone hotspot) still works: the limit counts per visitor, not for everyone (this confirms `TRUSTED_PROXIES` can stay empty) |
| Sign out | `curl.exe -i -X POST https://api.planner.neomaticlabs.com/api/auth/sign-out -H "authorization: Bearer <session token>"`, then the JWT command again | the JWT command now gets `401` |

**Stage 2**

| Check | How | Expected |
|---|---|---|
| PowerSync alive | `curl.exe -i https://sync.planner.neomaticlabs.com/probes/liveness` | `200` |
| Replication | the diagnostics command in §7.2, and the `planner-powersync` logs in Dokploy | the connection is up, the six tables are listed, no errors in `active_sync_rules` |
| A real user's data | get a JWT as above, open PowerSync's **Sync Diagnostics Client** (`https://diagnostics-app.powersync.com`, a hosted page that runs in your browser) ✅, enter the JWT and `https://sync.planner.neomaticlabs.com` | it connects and shows only your rows. Insert a row with your `owner_id` in Postgres: it appears within seconds |
| Another user sees nothing | make a second account, take its JWT, repeat | none of your rows |
| Upload path | `/api/upload` tests from 7.5 (repeat-safe, owner from the token, rejected changes reported per change) | as the 7.5 tests say |

Only after all of this passes, connect the desktop app (7.5). Mind EDGE-CASES.md C7/C9 first:
`planner-dev.db` is a copy of `planner.db` with the same rows and PowerSync `client_id`, so never
sign both in to the same account.

## 9. Decided (2026-12-26)

- **Hostnames:** `api.planner.neomaticlabs.com` and `sync.planner.neomaticlabs.com`.
- **DNS:** Hostinger (§1). No proxy in front, so nothing extra for the client IP.
- **Backups:** an S3-compatible store on the same VPS, plus a copy downloaded to the PC now and
  then (§7.1). A second server later.
- **The VPS runs other apps too.** Dokploy retired Isolated Deployments, so apps with a domain
  share `dokploy-network`. Our services carry a `planner-` prefix so their names can't clash with
  another app's (2026-12-27).

**Memory (estimate, no official figures ⚠️):** Dokploy itself (panel, its Postgres, Redis,
Traefik) ~0.7–1 GB, Postgres ~150–300 MB, PowerSync ~200–400 MB, the API ~100–150 MB: about
1.5–2 GB for Dokploy plus NeoPlanner. With one user, Postgres and PowerSync stay near the low
end. The other apps share the remaining ~2 GB: check Dokploy → **Monitoring** after stage 1 and
again after stage 2, and keep the 85% memory alert (§7.2).
