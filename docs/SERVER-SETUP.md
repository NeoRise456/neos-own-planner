# Server setup — VPS, Dokploy, Postgres, PowerSync, API (phase 7)

Step-by-step guide to put the NeoPlanner server on our VPS (Linux, 4 GB RAM, Dokploy with
Docker + Traefik) under `neomaticlabs.com`. Written 2026-12-17 for PLAN.md §14 steps 7.3–7.5.
Architecture and decisions: PLAN.md §7 and §7a. Account edge cases: EDGE-CASES.md.

**Markers used below**

- ✅ **checked** against the current Dokploy / PowerSync / Better Auth docs (Context7, 2026-12-17)
  or against our own code in `apps/server`.
- ⚠️ **assumption**: reasonable, not confirmed. Check it on the first deploy.
- ⏳ **pending**: not done yet.

**What exists today:** `apps/server` (the server side of 7.4 and 7.5: accounts, the app's tables,
`/api/upload`, the PowerSync config) and the production compose file `docker-compose.prod.yml` at
the repo root (stage 1 active, PowerSync commented out). **What doesn't:** the desktop app's side
of sync and the reminder scheduler (7.6). The setup goes in **two stages**:

| Stage | When | What goes live |
|---|---|---|
| **1. Accounts** | now (7.3 + 7.4) | Postgres + the API: sign in, JWT, JWKS. No sync yet |
| **2. Sync** | 7.5 | The app's tables, the `powersync` publication, the PowerSync Service and its domain |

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
   It sits at the root because Dokploy's File Mounts are referenced as `../files/…` relative to
   the compose file (✅ Dokploy docs), and the API image builds from the repo root.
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

Stage 1 runs `planner-postgres` + `planner-api`; the `planner-powersync` block is uncommented in stage 2. The repo file is
the source of truth; this copy shows its shape. Checked 2026-12-26: `docker compose config`
accepts it, and the image's install step (`pnpm install --frozen-lockfile --filter server`) works
on the committed lockfile.

```yaml
# Production: Postgres + the API (+ PowerSync from step 7.5). Deployed by Dokploy.
# Nothing here publishes a port: Traefik reaches the API and PowerSync through Dokploy's domains.
services:
  planner-postgres:
    image: postgres:17            # stay on 17: a major upgrade needs a dump + restore
    restart: unless-stopped
    command:
      - postgres
      - -c
      - wal_level=logical          # PowerSync reads changes through logical replication
      - -c
      - max_slot_wal_keep_size=2GB # if PowerSync is down for long, WAL can't fill the disk
    environment:
      POSTGRES_USER: ${POSTGRES_USER}
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD}
      POSTGRES_DB: planner
    volumes:
      - postgres-data:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U ${POSTGRES_USER} -d planner"]
      interval: 10s
      timeout: 3s
      retries: 10

  planner-api:
    build:
      context: .
      dockerfile: apps/server/Dockerfile
    restart: unless-stopped
    depends_on:
      planner-postgres:
        condition: service_healthy
    environment:
      DATABASE_URL: postgres://planner_api:${PLANNER_API_PASSWORD}@planner-postgres:5432/planner
      BETTER_AUTH_SECRET: ${BETTER_AUTH_SECRET}
      BETTER_AUTH_URL: ${BETTER_AUTH_URL}
      POWERSYNC_AUDIENCE: ${POWERSYNC_AUDIENCE}
      TRUSTED_ORIGINS: ${TRUSTED_ORIGINS:-}
      TRUSTED_PROXIES: ${TRUSTED_PROXIES:-}
      SIGN_IN_PER_MINUTE: ${SIGN_IN_PER_MINUTE:-5}
      PORT: "3000"
    expose:
      - "3000"

  # ── Stage 2 (7.5) ───────────────────────────────────────────────
  # planner-powersync:
  #   image: journeyapps/powersync-service:1.32.4  # an exact version, never `latest`
  #   restart: unless-stopped
  #   command: ["start", "-r", "unified"]          # API + replication in one process
  #   depends_on:
  #     planner-postgres:
  #       condition: service_healthy
  #     planner-api:
  #       condition: service_healthy
  #   environment:
  #     POWERSYNC_CONFIG_PATH: /config/powersync.yaml
  #     PS_SOURCE_URI: postgres://powersync_role:${POWERSYNC_REPL_PASSWORD}@planner-postgres:5432/planner
  #     PS_STORAGE_URI: postgres://powersync_storage_user:${POWERSYNC_STORAGE_PASSWORD}@planner-postgres:5432/powersync_storage
  #     PS_JWKS_URI: http://planner-api:3000/api/auth/jwks   # see the ⚠️ in docs/SERVER-SETUP.md §5.2
  #     PS_AUDIENCE: ${POWERSYNC_AUDIENCE}           # the same value the API signs with
  #     PS_ADMIN_TOKEN: ${POWERSYNC_ADMIN_TOKEN}     # diagnostics API
  #   volumes:
  #     - ../files/powersync.yaml:/config/powersync.yaml:ro   # Dokploy File Mount (§5)
  #   expose:
  #     - "8080"
  #   healthcheck:
  #     test: ["CMD", "node", "-e", "fetch('http://localhost:8080/probes/liveness').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
  #     interval: 10s
  #     timeout: 3s
  #     retries: 15

volumes:
  postgres-data:
```

Notes:

- ✅ PowerSync: `wal_level=logical` is required; `start -r unified` (the default) runs the API and
  replication in one process and applies its storage migrations on start; `/probes/liveness`
  answers 200 when alive; pin a version tag (`latest` can jump major versions).
- ✅ PowerSync's source and storage databases may live on the **same Postgres server** from
  version 14 on (separate databases, as here).
- ⚠️ `max_slot_wal_keep_size=2GB` is our choice, not a PowerSync default. PowerSync's docs say to
  keep it at half the disk or less; if the slot is ever dropped, PowerSync replicates again from
  scratch, which is quick for one person's planner. Lower it if the VPS disk is small.
- ⚠️ `build.context: .` assumes Dokploy runs compose from the repo root (where this file is).
  Check it with **Preview Compose** and the first build log.
- ✅ The API image copies `packages/core` and `packages/data` too (the upload rules live there) and
  installs with `--filter server...`.
- ✅ Dokploy: files from the repo can't be mounted with `./…` paths (each deploy re-clones the
  repo and the mounts go empty). Config files go in **Settings → Volumes** as a File Mount and are
  mounted from `../files/…`. That's why the PowerSync config is a File Mount.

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
| `POWERSYNC_REPL_PASSWORD` | powersync (stage 2) | random | Password of `powersync_role` |
| `POWERSYNC_STORAGE_PASSWORD` | powersync (stage 2) | random | Password of `powersync_storage_user` |
| `POWERSYNC_ADMIN_TOKEN` | powersync (stage 2) | random | Opens PowerSync's diagnostics API (§7.2). Only in Dokploy's Environment |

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

The Dokploy File Mount `powersync.yaml` is an **exact copy** of this file: what differs between
machines, and every secret, comes from the `PS_…` variables in the compose file.

```yaml
# PowerSync Service config (docs/PLAN.md §7, docs/SERVER-SETUP.md §5). It only sends rows
# down to devices; uploads go through the API (/api/upload). Everything that differs between
# machines comes from the environment: `!env` only reads variables that start with PS_.
replication:
  connections:
    - type: postgresql
      uri: !env PS_SOURCE_URI
      sslmode: disable # only on Docker's internal network

storage:
  type: postgresql
  uri: !env PS_STORAGE_URI
  sslmode: disable

port: 8080

# A device gets its own account's rows and nothing else: auth.user_id() is the `sub` of the
# JWT the API signed. A new synced table goes here, in the publication and in its grants.
sync_config:
  content: |
    config:
      edition: 3
    streams:
      my_data:
        auto_subscribe: true
        queries:
          - SELECT * FROM tasks WHERE owner_id = auth.user_id()
          - SELECT * FROM tags WHERE owner_id = auth.user_id()
          - SELECT * FROM routines WHERE owner_id = auth.user_id()
          - SELECT * FROM routine_entries WHERE owner_id = auth.user_id()
          - SELECT * FROM protocols WHERE owner_id = auth.user_id()
          - SELECT * FROM settings WHERE owner_id = auth.user_id()

client_auth:
  jwks_uri: !env PS_JWKS_URI # the API's /api/auth/jwks, over the internal network
  audience:
    - !env PS_AUDIENCE # exactly the API's POWERSYNC_AUDIENCE

# Diagnostics API (POST /api/admin/v1/diagnostics): replication state and errors.
api:
  tokens:
    - !env PS_ADMIN_TOKEN

telemetry:
  disable_telemetry_sharing: true

system:
  logging:
    level: info
    format: text
```

- ✅ Format (`replication`, `storage`, `sync_config`, `client_auth.jwks_uri` / `audience`,
  `api.tokens`, `telemetry`), `config: edition: 3`, `auto_subscribe` inside each stream, several
  `queries` in one stream, `auth.user_id()` = the JWT `sub`.
- ⚠️ `PS_JWKS_URI: http://planner-api:3000/…` assumes the compose service name `planner-api` resolves inside
  the app's own network (normal Docker Compose behaviour). **Not tried in Dokploy yet.** Locally,
  PowerSync 1.32.4 accepted `http://host.docker.internal:…` (the dev compose) and, on 2026-12-26,
  the API's service name with this compose file (then called `api`). If it refuses the internal address, set
  `client_auth.block_local_jwks: false` or point `PS_JWKS_URI` at
  `https://api.planner.neomaticlabs.com/api/auth/jwks`.
- Every table listed here must also be in the publication and its grants (§6.2).
- After changing the File Mount, **redeploy** the compose so PowerSync restarts with the new
  config. A changed sync config makes PowerSync process the data again, while the old config
  keeps serving until that's done ✅.

## 6. First start

### 6.1 Stage 1 — accounts

1. **DNS** records from §1.
2. **Dokploy:** the compose app from §3.1 with the stage-1 file and the stage-1 variables from §4.
   **Deploy.** The `planner-api` container will fail and restart until step 3 is done: the role it
   connects as doesn't exist yet (the log says `password authentication failed for user "planner_api"`).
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
4. **Restart `planner-api`** (**Containers** → its menu → **Restart**, or redeploy). On start it runs `migrate` (Better Auth's tables: `user`,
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

Rehearsed locally on 2026-12-26 (this SQL, this compose file, two accounts); not on the VPS yet.

1. **The app's tables:** nothing to do, the API makes them on start (§6.1, step 4). Check with `\dt`
   that `tasks`, `tags`, `routines`, `routine_entries`, `protocols` and `settings` are there.
2. **PowerSync's roles, publication and storage database** (`psql -U postgres -d planner`):
   ```sql
   -- Reads changes; may only SELECT the app's tables (never Better Auth's).
   CREATE ROLE powersync_role WITH REPLICATION BYPASSRLS LOGIN PASSWORD '<POWERSYNC_REPL_PASSWORD>';
   GRANT SELECT ON tasks, tags, routines, routine_entries, protocols, settings TO powersync_role;

   -- Must be named "powersync". Lists the app's tables only: PowerSync reads everything in the
   -- publication, synced or not, and Better Auth's tables hold sessions and signing keys.
   CREATE PUBLICATION powersync FOR TABLE tasks, tags, routines, routine_entries, protocols, settings;

   -- PowerSync's own storage, in a second database on the same server.
   CREATE DATABASE powersync_storage;
   CREATE USER powersync_storage_user WITH PASSWORD '<POWERSYNC_STORAGE_PASSWORD>';
   GRANT CREATE ON DATABASE powersync_storage TO powersync_storage_user;
   ```
   ✅ (PowerSync source and storage setup). There's no `FOR ALL TABLES` and no default
   privileges on purpose, so a **new synced table** later needs
   `ALTER PUBLICATION powersync ADD TABLE …;` and `GRANT SELECT ON … TO powersync_role;`.
3. **File Mount** `powersync.yaml`: paste `apps/server/powersync/powersync.yaml` as it is (§5.2).
4. Uncomment the `planner-powersync` service in the compose file, add the three stage-2 variables (§4),
   **deploy**.
5. **Domain** `sync.planner.neomaticlabs.com` → service `planner-powersync`, port 8080, HTTPS, Let's
   Encrypt. Redeploy.
6. Run the stage-2 checks in §8.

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
  - stage 2: `https://sync.planner.neomaticlabs.com/probes/liveness` → 200 ✅ ⚠️ (reachable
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
- **PowerSync:** change the pinned tag on purpose after reading its release notes, then deploy ✅
  (stable tags like `1.23.0`; `latest` is for development only). Like the Tauri plugin, never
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
