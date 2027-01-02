# Planner — Full Plan (v10)

> **Definitions (what we need, no technology):**
> - [TASK.md](TASK.md) — the Task: fields, kinds, states, time-runs-out rules, ticking, moving, cancelling
> - [SYSTEMS.md](SYSTEMS.md) — Routines, Routine entries, Protocols

> **v8 (2026-11-11):** the data layer is now **PowerSync** (SQLite on every device, synced later through a self-hosted server), not Rust + SeaORM. Local only first; sync is designed in but switched off (section 7).

> **v9 (2026-11-17):** **v0.1 is out — the first working desktop app for Windows** (phases 0–5). The plan after it changed: first fix what daily use of v0.1 turned up on desktop (phase 6), then the **Android app together with sync** (phase 7), since a second device is what sync is for. Web moves after them.

> **v10 (2026-12-16):** phase 6's fixes shipped as v0.2.x. **Phase 7 is now accounts + sync + reminders, desktop first**: a central server on our own VPS (Postgres + PowerSync + write API with Better Auth) that every device syncs through, and that **sends the reminders** to every signed-in device. The Android app becomes phase 8 and joins the same sync with no server changes. Decided: the conflict rule (**the latest action wins**, TASK.md "On two devices"), **routines and protocols can't be edited offline** (SYSTEMS.md "With sync on"), settings move to the database, reminders (TASK.md "Reminders", section 7a).

> **v11 (2026-12-28):** phases 7 and 8 are out: **v0.3.0 for Windows** (accounts, sync, reminders, the tray) and **the Android app 0.1.0**, on the live server. Next: a week of daily use on both (8.5), the rest of the phone app (8.7), then **Apple** (phase 9: Mac, then iPhone).

> **v12 (2026-12-28):** **the phone does everything the PC does** (Android 0.2.0): Calendar, routines, protocols, the tag manager and "Done" on a reminder. It went ahead of the week of daily use, which now starts with the whole app.

> **v13 (2026-12-29):** **Apple is off the plan**: it needs a paid account, and there's no Apple device to try it on. After the week of daily use comes **sound** (phase 9), then **History** (10) and **accounts for other people** (11).

> **v14 (2027-01-01):** **Apple is back on the plan**: NeoPlanner is coming to the **Mac and the iPhone** (phase 12), once there are Apple devices to try it on. No date yet, and the order of the phases before it doesn't change.

## 1. Core idea
**One kind of thing — the Task: a single real-life action that's done, not done, missed or cancelled.**

- **Tasks never repeat.** Repetition only exists inside **routines**, whose **routine entries** produce one task per occurrence.
- **Every task works the same way**, whatever its origin, on every platform.

Views: **Todo**, **Calendar**, **Routines**, **Protocols**, **Settings** (see section 12).

## 2. Current phase
**v0.3 is out: the Windows app and the Android app, synced through our own server, which also sends the reminders** (phases 0–8, section 14).

**Now: a week of daily use on both devices** (MOBILE.md 8.5), fixing what it turns up; the phone does everything the PC does since 0.2.0 (8.7). **Next: phase 9, sound**.

The data layer is built **sync-ready** (section 7) so turning sync on needs no data migration.

Not now: 2FA and data export (phase 11), Mac and iPhone (phase 12), Linux, a dashboard.

---

# Architectural decisions

## 3. Platforms

| When | Platform | Tech |
|---|---|---|
| Done ✅ (v0.3) | **Desktop (Windows)** | **Tauri 2** + React + TypeScript (+ a thin Rust shell) |
| Done ✅ (phase 7) | Sync + login + reminders | **Self-hosted PowerSync** + Postgres + own write API + Better Auth, on our VPS (sections 7, 7a) |
| Done ✅ (phase 8, first version) | Android | React Native (Expo), APK — same `core`, `data` and `app` packages |
| Planned (phase 12; dropped 2026-12-29, back 2027-01-01) | Mac, iPhone | The Mac from the Tauri app, the iPhone from the Expo one. Waits for Apple devices to try them on and Apple's paid account |
| Later | Web (the planner in the browser) | React — same `core` and `data` packages |
| Built 2027-01-01, not online yet | The website (`apps/web`: what NeoPlanner is, and its downloads) | Astro, static pages served by Caddy on our VPS ([WEB-SETUP.md](WEB-SETUP.md)) |

## 4. Desktop shell — Tauri 2

| Decision | Why |
|---|---|
| **Tauri 2.x stable** (2.12 as of 2026-11), not the 3.0 alpha | Production-ready |
| Window = Windows' **WebView2** | Small, light app; same engine as Edge (Chromium) |
| Rust = **the shell only** | Window, tray, global shortcut, window state, OS features. **Not** the data layer (it moved to TypeScript, section 6) |
| Bridge = **commands** (`#[tauri::command]`) called with `invoke` | Only for desktop features; data never goes through custom commands |
| Security = **capabilities** (JSON, deny by default) | The UI can only call what's allowed |

> Electron was the previous choice (one language, Node backend). Kept as the fallback if Tauri gets in the way.

## 5. Who does what — the layers

```
┌──────────────────────────────────────────────────────────┐
│ WEBVIEW — TypeScript                                     │
│   React UI            screens & components (apps/…)      │
│   core                ALL the rules (packages/core)      │
│   data                repositories + PowerSync schema    │
│                       (packages/data) — the only way     │
│                       to reach data                      │
│   PowerSync client    local SQLite, upload queue,        │
│                       (later) sync                       │
└────────┼─────────────────────────────────────────────────┘
         ▼
     SQLite on the device (app data folder)
         ┊  later, when sync is on (section 7)
         ▼
   PowerSync Service ◀── Postgres ◀── write API (+ Better Auth)
```

| Layer | Where | Responsible for | Not responsible for |
|---|---|---|---|
| **UI** | `apps/*` | Showing things, user input | Rules, data access |
| **core** | `packages/core` | **Business rules:** validation, kinds, states, time-runs-out, routine expansion, consistency, view queries | Storage |
| **data** | `packages/data` | Repositories (`tasks.listBetween`, `tasks.tick`…), the PowerSync schema, whose data the device holds | Rules |
| **PowerSync client** | SDK | Local SQLite, live queries, the upload queue, sync | Rules |
| **Rust shell** | `src-tauri` | Window, tray, shortcuts, OS access; hosts the PowerSync plugin (native SQLite), the account's session and the sync connector | Rules |

**Principles**
- **Rules live only in `core`** — one copy, shared by desktop, Android and web.
- **`data` is shared too.** Every app uses the same repositories and schema; only the PowerSync SDK package differs per platform (Tauri/web, React Native). What sits above it and isn't drawing (hooks, labels, the account's steps) is shared in `packages/app` (phase 8, MOBILE.md).
- **Repositories are the only writers.** They call `core` to validate before every write.
- **Integrity without local constraints.** PowerSync's local tables don't carry foreign keys, unique or check constraints, so: `core` validates every write, routine copies get ids that make duplicates impossible (section 6), and **Postgres enforces the one-row constraints on the server** once sync is on (no foreign keys between synced tables, section 7).
- **No date logic outside `core`.** Dates/times are stored as text (`2026-11-09`, `18:00`) and only compared/sorted; all date math is in `core`.
- **Repositories are use-cases**, not generic SQL: `createTask`, `tickTask`, `cancelTask`, `listTasksBetween`, `saveRoutineCopy`…

## 6. Data layer — PowerSync client, local only first

| Decision | Detail |
|---|---|
| Database | **SQLite on the device**, owned by the **PowerSync client SDK** |
| Tauri client | **The official PowerSync Tauri plugin** (`@powersync/tauri-plugin` + `tauri-plugin-powersync`, **alpha**), decided by the phase 1b spike (below). A real SQLite file in the app data folder. Fallback: `@powersync/web` in WebView2 — same JS API, so only the open call would change |
| Versions | **Pinned exactly**, npm and crate together (`0.0.6` + `=0.0.6`, released the same day). They're versioned separately (the crate is ahead), and the JS↔Rust protocol may change while alpha — upgrade both on purpose, never automatically |
| File | `planner.db` in `%APPDATA%\com.neo.planner\` for the installed app; the dev build uses `planner-dev.db` there, so testing never touches real data (both builds share the folder). Rust creates the folder at startup — the plugin doesn't |
| Schema | Declared in TypeScript (`packages/data/schema.ts`). Default PowerSync tables (JSON-backed views): **no client migrations** — adding a column = changing the schema. Raw tables only if a real need appears |
| Queries | **Plain SQL with typed mappers** (decided in phase 2): each repository read is a `LiveQuery` = SQL + parameters + a mapper from rows to `@planner/core` objects. No ORM: the Drizzle/Kysely drivers need a newer `@powersync/common` than the plugin pins (2.0.0), and plain SQL keeps the tests on plain SQLite. Writes are plain INSERT / UPDATE / DELETE (PowerSync tables are views: no upserts, no RETURNING), and an update sets **only the columns that changed** |
| Live data | PowerSync **watched queries** through our own hook, **`useLive`** (`@planner/data/react`): a trimmed rewrite of `@powersync/react`'s `useQuery` (Apache-2.0), which we can't install because it needs `@powersync/common` ≥ 2.5. Same design — one store per hook through `useSyncExternalStore`, starts after commit, differential watch so unchanged rows keep their object — without sync streams/suspense; keeps the previous rows while a changed query loads. Views update by themselves when data changes — including, later, changes from other devices. Swap for the official hook once the plugin catches up |
| Local-only mode | Tables are normal synced tables from day one; the app simply never calls `connect()`. Every change waits in the upload queue and is uploaded on the first sign-in. Planner data is small, so the queue's growth is fine. (PowerSync's alternative — local-only tables copied over at sign-in — only if the queue ever gets big) |
| IDs | **UUID** text. Routine copies get an id **derived from entry + date + slot** (UUIDv5), so the same occurrence always has the same id — two offline devices create the *same* row, never a duplicate |
| Dates & times | **TEXT**, ISO format — sorts correctly, no timezone conversion in the database |
| Moments (`done_at`…) | TEXT, ISO with the UTC offset in use at that moment |
| `updated_at` | On every row, UTC, set by the repositories |
| Deletes | Real deletes. PowerSync uploads them as delete operations, so no "deleted" markers are needed |
| Owner | No user column on the device. The server stamps `owner_id` from the login token (section 7) |
| Routine entries | One row per entry, its **versions as a JSON array** (`routine_entries.versions`: blueprint + the day it applies from), plus `removed_from` and `position`. A published change appends a version. Protocol steps are a JSON array too (`protocols.steps`) |
| Tags on tasks | A JSON array of tag ids in `tasks.tag_ids` (no join table): last write wins on the whole list, which is fine for one person's tags |
| Errors | Repositories throw one typed `DataError` (`not_found`, `invalid` with the `@planner/core` issues); the UI shows its message in a toast |

**Phase 1b spike — plugin (A) vs web SDK in WebView2 (B), 2026-11-11, Windows 10:**

| | A · Tauri plugin | B · Web SDK |
|---|---|---|
| Survives a hard kill + restart; reopening writes nothing | ✅ | ✅ |
| **Installed (release) build sees the same data** | ✅ same file | ❌ starts empty — data belongs to the WebView origin (`tauri.localhost` vs dev's `localhost:1420`); a changed origin would silently lose everything |
| Where | real `.db` file (opened fine with Python's sqlite3, integrity ok) | LevelDB inside the WebView profile |
| Open | 51–234 ms | 137–459 ms |
| 1 write / read 1,001 rows | 8 ms / 9 ms | 8 ms / 10 ms |
| 1,000 writes, one call each (release) | 1,167 ms (~1 ms per bridge call — use batches for bulk) | 270 ms |
| Needs | LLVM to build | — |
| Gotchas found | npm/crate versions out of step; doesn't create its folder | a SharedWorker hung after reload → must use `enableMultiTabs: false` |

**Why it changed from Rust + SeaORM:** PowerSync owns the local SQLite database, so a Rust data layer would have been rewritten when sync arrived. Doing it in TypeScript now also means Android and web reuse it instead of rewriting the queries.

## 7. Sync & accounts (phase 7 — now)

```
 Device: SQLite (PowerSync client) ──── reads: streamed rows ◀── PowerSync Service ◀─ logical replication ─┐
        │ upload queue                                                                                   │
        └──── writes: uploadData() ──▶ write API (TS, + Better Auth) ──▶ Postgres ─────────────────────────┘
```

| Piece | Tech | Job |
|---|---|---|
| **PowerSync Service** | Open Edition, **Apache-2.0** (since 2026-11-03), Docker image `journeyapps/powersync-service` | Reads changes from Postgres, streams each user's rows to their devices |
| **Postgres** | One instance, logical replication on | Source of truth; also PowerSync's own storage (a second database) |
| **Write API** | TypeScript (e.g. Hono), `apps/server` | Receives uploads, checks ownership, applies the conflict rules, writes Postgres. Must reply only after the commit, and handle the same upload twice safely |
| **Desktop connector** | Rust, in `src-tauri` | The Tauri plugin only allows `connect()` from Rust, so on desktop the small piece that fetches the token and uploads the queue to the write API is Rust (the plugin's `BackendConnector`). Android/web use the same API in TS |
| **Auth** | **Better Auth** inside the write API: `username` plugin (sign in with username + password; the account also keeps an email, for recovery), `bearer` (the apps send `Authorization: Bearer …`), `jwt` (PowerSync verifies tokens through `/jwks`). **Sign-up closed** (`disableSignUp`): accounts are made on the server. Login attempts rate-limited. Built in step 7.4: the PowerSync JWT lives 10 min and carries only the standard claims; sessions last 90 days | Accounts and sessions in our Postgres (Better Auth's own tables, never in PowerSync's publication). Clerk or Supabase Auth could replace it — PowerSync only needs a JWKS. **2FA** (Better Auth's `twoFactor`, TOTP) after sync works, before other people use the app |
| **Hosting** | **Our VPS (4 GB RAM, Linux) run through Dokploy**: one Docker Compose app (Postgres, PowerSync Service, the write API) deployed from Dokploy; its Traefik gives the hostnames automatic HTTPS (Let's Encrypt), domains set in Dokploy's UI. No Caddy. Hostnames on our domain, `neomaticlabs.com` (e.g. `api.planner.` for the API, `sync.planner.` for PowerSync). Postgres is never exposed to the internet; secrets in `.env`; a daily `pg_dump` | Software is free; the only cost is the VPS |
| **Desktop login** | **A login form in the app** (username + password) — no browser round trip needed. Google sign-in later would need the system browser + a deep link back (Google blocks sign-in inside embedded webviews) | The session is long-lived (no daily sign-in). The token lives in the **Windows credential store**, never in the database or `localStorage` |

**Read policy — Sync Streams** (config, not code; the user id comes from the token's `sub`):
```yaml
# apps/server/powersync/powersync.yaml
config:
  edition: 3
streams:
  my_data:
    auto_subscribe: true
    queries:
      - SELECT * FROM tasks WHERE owner_id = auth.user_id()
      # … one line per table
```
A device never chooses its own filter, so it can't receive someone else's rows.

**Write policy — the write API:**
- **`owner_id` comes from the token**, never from the device. A write to a row owned by someone else is rejected.
- **Last write wins per field** — devices upload only the changed columns (PATCH).
- **A task's state is one block, and the latest action wins** (decided 2026-12-16, TASK.md "On two devices"): `done_at`, `logged_at`, `cancelled_at` and `state_at` are resolved together, by `state_at` (when the tick / untick / cancel / uncancel happened). An upload whose `state_at` is older than the stored one leaves the state as it is. This is how *cancelled on the offline phone, done on the PC* is settled.
- **The rule lives in `core`** (e.g. `resolveUpload(stored, change)`, with tests). The write API loads the row, asks `core`, writes the result. **Postgres only refuses the impossible** (constraints below): a constraint can't fix a conflict, and a refused write is dropped, which could lose a real "done".
- **Deletes win** — an edit to a row that was deleted elsewhere is dropped.
- Count entries ("Water, 4 times a day") already make one task per slot, so ticks on different slots never collide.
- **Routines, entries and protocols are only edited online** (SYSTEMS.md "With sync on"), so two offline edits of the same entry's `versions` (one JSON value) can't collide. Two online edits within seconds: the last to arrive wins.
- **Rejected writes** are dropped; once the queue is empty, the device goes back to the server's version by itself. Nothing gets stuck.
- PowerSync never overwrites a device's changes while they're still waiting to upload.

**What syncs:** tasks (one-offs and saved routine copies), routines, routine entries, protocols, tags and **settings** (a new `settings` table: time zone and reminder settings — TASK.md "Reminders"; the server needs both to time reminders). Untouched routine tasks are still never stored: every device and the server produce the same ones from the entries, with the same derived ids.

**Accounts (decided 2026-12-17; the open cases are in docs/EDGE-CASES.md):**
- **No session → the app works without an account**, no sign-in wall: data on this PC only, no reminders. Signing in is optional (a button). Signed in, the app works fully **offline** too: a session isn't a connection, and it lasts 90 days, renewed with use.
- **Signing in uploads what the PC already holds** (the upload queue has kept every change since phase 2: 679 operations in the real database) and **joins it** with what the account already has, like a second device. The PC remembers which account its data belongs to (a local-only table) and won't connect a different one (EDGE-CASES C1–C4).
- **Signing out deletes this PC's data, only after the upload queue is empty**; the app goes on, empty, without an account. Signing in again downloads everything.
- **An expired session is not a sign-out:** nothing is deleted and signing in again is tied to the same account ("Continue as neo").

**Connection state in the app:** signed in but not connected (or not caught up yet) → a quiet "Not connected" mark next to the account name at the foot of the sidebar; tasks work as always, routines and protocols are locked, and **no reminders arrive** (section 7a).

**Before switching sync on:** add `state_at` to tasks (filled from `logged_at` / `cancelled_at` for existing rows) and the `settings` table; let the write API accept a task coming back with the same id right after its delete (that's how Undo-delete works); mirror the one-row constraints in Postgres (done/cancelled exclusive, required fields, `owner_id` required and pointing at the account), **but no foreign keys between synced tables** (decided 2026-12-17, EDGE-CASES.md): tasks, routines, entries, protocols and tags refer to each other by id without being tied, because replaying a device's whole queue can bring a task before its routine, tag or protocol; `core` checks each change first, so a bad one comes back as "rejected", never as a database error; write multi-device tests.

**Considered and rejected (research, 2026-11-11):**
- **ElectricSQL + TanStack DB** — reads only; a proxy route per table for auth; offline outbox and on-device persistence are new (data-loss bugs fixed in 2026); Electric was acquired by Databricks and Electric Cloud is winding down.
- **Own push/pull sync** — no dependency, but ~2–4 weeks plus all the edge cases (clock drift, cursor gaps, retries, migrations) are ours. The fallback if PowerSync ever fails us.
- **Evolu** — good offline/E2E design, but its own key-based identity instead of accounts; small team.
- **Turso Sync** — pre-1.0; the self-hosted sync server is for development only and has no auth.
- **Zero** — no offline writes. **sqlite.ai** — needs their cloud. **cr-sqlite, Replicache, Triplit** — unmaintained or absorbed. **CRDTs (Automerge, Yjs, Loro)** — built for documents/text; maybe later for the journal editor.

**Risks:** the Tauri plugin is alpha (fallback: the web SDK in WebView2); the free edition gets security-patched images later than the paid one; we depend on one company's service — mitigated by the Apache-2.0 licence.

## 7a. Reminders — sent by the server (phase 7)

**What** fires and **when** is defined in TASK.md "Reminders" and lives in `core`. **Who sends it** is the server: the central server reads the same Postgres that PowerSync syncs from, works out what's due, and sends it to **every device of the account that's connected at that moment**.

```
 Postgres (tasks, routines, entries, settings)
      │ every minute
      ▼
 Reminder scheduler (in apps/server) ── @planner/core: expand routines, reminder rules,
      │                                  the account's time zone → "due now"
      │ one row per reminder in reminders_sent (unique: task + kind + moment; when)
      ▼
 every device of the account
      desktop: an open WebSocket from the app (phase 7), if it's connected
      phone:   push through Google, FCM (phase 8; server side built 2026-12-27)
```

| Decision | Detail |
|---|---|
| Server-sent, desktop first | Phase 7 delivers to the desktop app only (no Web Push to the phone). The phone app adds FCM in phase 8, on the same scheduler |
| Same rules everywhere | The scheduler runs `@planner/core` in Node (pure TS), so it produces exactly the routine tasks the devices show. Server and apps deploy from the same monorepo, so `core` matches |
| Time zone | Tasks' times are local text ("16:00"); the scheduler turns them into instants with the account's time zone from `settings`. The server runs in UTC |
| Never twice | `reminders_sent` (account, task id, kind = start / deadline / summary, moment) is unique; a moved task gets a new moment, so a new reminder. **The exception, on every device** (decided 2026-12-28): one changed to a time later than when it last went out (`sent_local`) goes out again; changed to earlier, it doesn't (TASK.md "Reminders") |
| Ticked in time → nothing | Before sending, the scheduler checks the task's state in Postgres; ticked or cancelled anywhere → not sent |
| **Not connected → not delivered** | A device that isn't connected at that minute gets nothing, and **nothing is sent later**. No local backup on the device (decided 2026-12-16: keep it simple). **The phone's exception** (decided 2026-12-27): Google keeps a push that found no signal until the task's moment, so it arrives while it's still useful and never after. The app shows "Not connected" (section 7) |
| The phone's push | `src/push.ts` and `src/fcm.ts`: straight to FCM's HTTP v1, never Expo's service. Drawn by Android with the app closed. The round doesn't wait for it, so a slow or broken Google delays neither the desktop nor the next round; a passing failure is tried again for up to two and a half minutes, as the same notification, never past the task's moment. Google gets the text, the task's id and its day |
| The task's day | Every reminder carries it (desktop too): an untouched routine task isn't stored, so the app finds it by expanding that day |
| Late (scheduler down, a minute skipped) | A reminder can go out from its time **until its moment** (a reminder 10 min before still goes out at minute 8); one at the moment itself gets 5 minutes. After that it's dropped. Same rule makes a task created too late for its reminder get it at once (`core`'s `dueReminders`) |
| Devices | A `devices` table, one row per session (account, kind, time zone, last connected or registered, the phone's push token), gone when the session ends. A push token is in one session only. The desktop app keeps one WebSocket open while signed in and tells it the computer's time zone, used while the account's setting is unset |

**Signed in, the desktop app keeps running in the background** (it's the "worker"). **Without an account there is no tray and no opening with Windows** (decided 2026-12-26: no reminders to wait for): the ✕ closes the app, the Startup setting is hidden, and signing out turns it off.
- **Closing the window hides it to the tray**; the app keeps running, synced and connected for reminders. **Quit** is in the tray menu.
- **Open when the computer starts** (Settings → Startup, already there) starts it **hidden in the tray** (`--autostart`). After signing in, the app offers to turn it on, since reminders need the app running.
- **The session ends while it's hidden** → it stays in the tray and a notification says so (reminders stopped); started by Windows with no account, it shows its window instead of running unseen.
- **Opening the app again** brings back the window of the one in the tray (single instance; not in development builds, which run next to the installed app).
- **A reminder is a Windows notification**. Its click opens a link (`com.neo.planner:`) that launches the app again, so it also works hours later, from the notification center, with the app closed or restarted since (Tauri's plugin only hears it in the process that showed it). Signing out clears the ones shown. On Windows it has no buttons ("Done" stays a phone feature); **clicking it opens the app on that task**, and the morning summary opens Todo.

## 8. Frontend

| Layer | Tech |
|---|---|
| UI | **React** |
| Build + hot reload | **Vite** (via Tauri CLI) — not Next.js (static export only in Tauri; its server features would be lost) |
| Routing | **TanStack Router** (file-based routes, typed links, layouts) |
| Styling | **Tailwind CSS** |
| Components | **shadcn/ui** (Radix) |
| Icons | **lucide-react** |
| Forms | **React Hook Form** + **Zod** |
| Data loading | **PowerSync watched queries** through the repositories (`useLive`, section 6). The database opens before the first screen; the plain-browser preview has none and says so |
| UI state | **Zustand** (selected day, current view, open panels) |
| Drag & drop | **dnd-kit** |
| Dates | **Own small helpers in `core`** (`dates.ts`): plain `2026-11-09` / `18:00` text and day numbers, so no time zone or DST can leak into the rules. **date-fns** only for display formatting in the apps |
| Repetition | **Our own code in `core`** — custom rules, no RRULE library |
| Calendar view | Decide when designing that screen |

## 9. Code structure

```
neos-own-planner/                 pnpm monorepo
  docs/                           PLAN.md, TASK.md, SYSTEMS.md
  packages/
    core/                         TypeScript rules (+ Vitest)
    data/                         the schema, repositories, `useLive`
    app/                          (phase 8) what the apps share above the data: live reads, labels,
                                  tones, settings, clock, the account's steps
  apps/
    desktop/                      (v0.1)
      src/                        React UI
        routes/                   TanStack Router pages (todo, calendar, routines…)
        components/
        lib/                      what's only the desktop's: opening the database, toasts for
                                  `act`, the account's calls to Rust, startup
      src-tauri/                  Rust shell: window, tray, shortcuts, capabilities,
                                  the PowerSync plugin, the account and the sync connector
    server/                       (phase 7) write API + Better Auth + reminder scheduler
    mobile/                       (phase 8) React Native (Expo), Android
    web/                          the website: Astro, static, on its own (nothing from packages/)
  infra/                          (phase 7) docker-compose: postgres, powersync-service, server,
                                  deployed through Dokploy; sync streams config
```

## 10. Quality & tooling

| | |
|---|---|
| Rule tests | **Vitest** on `core` — every rule and example in the docs |
| Data tests | **Vitest** on `data` — repositories against an in-memory **plain SQLite** (`node:sqlite`) with the same tables and columns as the PowerSync schema, behind the same `Db` interface the repositories use |
| Rust style | **`cargo fmt`** + **`clippy`** (shell only) |
| TS style | **ESLint** + **Prettier** |
| E2E (later) | WebDriver via `tauri-driver` |
| Sync tests (later) | Two clients against a local Docker stack: offline edits, conflicts, rejected writes |

**Tools to install:** Node.js (LTS), pnpm, **Rust (rustup)**, **Microsoft C++ Build Tools**, **LLVM** (`winget install LLVM.LLVM` — the PowerSync plugin needs its libclang to build), Git, VS Code + rust-analyzer + Tauri extension. WebView2 is already on Windows. Later, for sync: **Docker**.

**Confirm exact versions right before setup** (Tauri, PowerSync SDKs and the frontend libraries move fast).

---

# Product

## 11. Logical data model

```
Routine ──< Routine entry ──< Task (routine copies, saved only when touched)
                 │
Protocol ────────┴──────────< Task (one-off or copy)
Tag >──────────────────────< Task, Routine entry   (many-to-many)
```

| Entity | Holds |
|---|---|
| **Task** | title, notes, tags, duration, start date/time, due date/time, protocol, done_at, logged_at, cancelled_at, let_go_at, **state_at**, **reminder before start / before deadline** (phase 7) · copies also: routine entry, occurrence date, occurrence slot |
| **Routine** | title, purpose, start date, **end date (required)**, cloned from, lineage, published at (empty = draft) |
| **Routine entry** | routine, title, notes, tags, duration, protocol, repetition rule (freq, interval, weekdays / month day / nth weekday / yearly date), times *or* count, **reminders** (phase 7), the date it applies from |
| **Protocol** | title, steps (ordered strings) |
| **Tag** | name, color |
| **Settings** | time zone (UTC offset), calendar "Opens at" hour, Todo lists start open, open when the computer starts (off by default) · phase 7: the time zone is **in the database and synced** (a `settings` row per account), plus the reminder settings: before a start (10 min), before a deadline (30 min), morning summary on/off and its time (08:00). "Opens at" and the Todo lists are about this screen, so they stay per computer (`localStorage`), like "Open when the computer starts" (Windows keeps it) |

**Worked out, never stored:** task kind, task state, time-runs-out moment, untouched routine tasks, routine status, consistency.

**Sync-ready (section 7):** UUID ids; routine copies' ids derived from entry + date + slot; `updated_at` (UTC) on every row; `owner_id` only on the server.

## 12. Views

**Todo** (today by default, ← → to move between days)
- **Missed** — one-off tasks whose time ran out, until you tick, cancel or delete them
- **Scheduled** — timed tasks of the day, by time
- **During the day** — floating tasks of the day, by due time ("by 12:00", "by Sun")
- **Anytime** — tasks with no date
- **Done** / **Cancelled** — collapsible
- Missed routine tasks show only on **their** day; past days act as history
- Day total: `Scheduled 3h · Floating 45m` + "+N untimed"; count entries show "Water 2/4"
- Filter by tag / routine; opening a task shows its protocol and routine purpose

**Calendar** (month + week)
- Timed tasks = blocks; **"during the day" strip** for floating tasks; deadlines = markers; **"now" line** (from the time zone setting)
- Routine tasks through the whole routine period
- Done ticked, missed greyed, cancelled struck through, moved show "moved from …"
- Click an empty slot to create a task

**Routines** — list (drafts / upcoming / active / ended); purpose, period, entries, consistency; create (starts as an empty draft), **publish**, edit, entries (free in a draft; from today on once published), change end date, **End** (ends today), duplicate (→ a draft), back to draft or delete (drafts, or published with nothing done yet — with warning)

**Protocols** — list grouped active / unused / past; edit steps; shows where each is used; search (past ones included) to reuse one; delete only unused ones

**Settings** — time zone, calendar, startup, tags · phase 7: account (sign in / out), reminders (before a start, before a deadline, morning summary)

## 13. Creating & editing
- **Quick-add bar** — title + Enter → one-off task in Anytime
- **Task form** — title, notes, tags, duration, start, due, protocol
- **Routine entry form** — what (title, notes, tags, duration, protocol) + when (freq, interval, days, times or count)
- Ticking after the time ran out: *Done now / Done on time / Pick a time*
- Any task: move, cancel / uncancel, tick / untick, edit, delete

## 14. Build phases

| Phase | What | Done when |
|---|---|---|
| **0. Setup + UI** ✅ | Monorepo; Tauri 2 + React + TS + Vite + TanStack Router; Tailwind + shadcn; the whole UI on mock data | Window opens, every screen clickable |
| **1. Core rules** ✅ | Everything in TASK.md / SYSTEMS.md as tested TS logic | Tests cover every rule and example |
| **1b. Storage spike** ✅ | PowerSync in Tauri: the plugin vs the web SDK in WebView2 | A row survives restart and an app update; choice written in section 6 → **the plugin** |
| **2. Data layer + one-off tasks** ✅ | `packages/data`: schema, repositories, local-only PowerSync; create/edit/delete/tick/cancel/move one-off tasks; tags; quick-add | Tasks survive restarting the app |
| **3. Todo view** ✅ | Sections, ticking with done_at options, day navigation (‹ › and a calendar on the date), history (past days; editable done time), tag filter (no routine filter: routine copies carry the routine's tags, so the tag filter covers them) · tags managed in Settings, searchable tag box | Usable as your daily todo |
| **4. Calendar view** ✅ | Month/week, blocks (side by side when they overlap), during-the-day strip, now line, deadlines, click-to-create, tag filter — one-offs; routine tasks join in phase 5 | Usable for planning a week |
| **5. Routines & protocols** ✅ | Routines (draft → publish, end, back to draft, delete, duplicate, dates), entries (every rule, times or count, versions from today on), routine tasks in Todo and Calendar (touch-to-save, "Water 2/4", moved from…), consistency; protocols (steps, status, delete rules, in entries and one-off tasks, shown in the task panel) | Your uni & exercise routines live in the app |

**v0.1 (2026-11-17) = phases 0–5: the first working desktop app for Windows.** ✅

| Phase | What | Done when |
|---|---|---|
| **6. Desktop fixes** ✅ (v0.2.x) | The problems found using v0.1 day to day (below). The tray moves to phase 7 (reminders need it); global quick-add shortcut and window state wait | v0.1's known problems are gone |
| **7. Accounts + sync + reminders** ✅ (v0.3.0) | Desktop first, in this order (below) | A change on the PC is in Postgres within seconds and comes back on another signed-in device; a reminder reaches the PC with its window closed |
| **8. Android app** ✅ (0.1.0, and 0.2.0 on a par with the PC); left: 8.5's week of use ← now | `apps/mobile` (React Native / Expo) on the same `core`, `data`, server and sync: Todo, quick-add and the task panel first, then Calendar, routines, protocols and tags; reminders by FCM from the same scheduler. The plan, its steps and versions: [MOBILE.md](MOBILE.md) | A task ticked on the phone shows on the PC and back; offline edits upload on reconnect |
| **9. Sound** (added 2026-12-29) | Every action has its own satisfying sound, on the PC and the phone (below) | You leave it on after a week of use |
| **10. History** (added 2026-12-29, not designed) | One screen for looking back: the year with a square per day, a day with what was done and a journal note, and a few statistics about routines. Todo stays the home; no dashboard | To settle when it's designed |
| **11. Accounts for other people** (added 2026-12-29, not designed) | Password recovery, sign-in with Google and GitHub, 2FA, data export, a signed Windows installer | Someone else can sign up, get back in and take their data out |
| **12. Mac and iPhone** (added 2027-01-01, not designed) | NeoPlanner on both, on the same `core`, `data`, `app`, server and sync. Needs a Mac, an iPhone and Apple's paid account; it can start as soon as they're here | A task ticked on the iPhone shows on the Mac, the PC and the Android phone |

**Phase 7, step by step:**

| # | Step | Needs |
|---|---|---|
| 7.1 ✅ | **Reminder rules in `core`** (TASK.md "Reminders"): which tasks, which moments, the defaults and overrides, routine copies, the morning summary, the notification text — with tests (`reminder.ts`, `reminder-setting.ts`) | nothing |
| 7.2 | **Model changes before any upload:** `state_at` on tasks (+ filled for existing rows) ✅ 2026-12-17 (every state action sets it; `fillStateAt` in `packages/data/src/upkeep.ts` fills old rows each time the database opens), the reminder fields on tasks and entries, the `settings` table (time zone and reminder settings move off `localStorage`), the conflict rule in `core` (`resolveUpload`), the offline lock rule for routines and protocols. ✅ 2026-12-26, data, rules and screens (Settings → Reminders, the reminder field, the disabled buttons; DESIGN.md): `remind_start` / `remind_due` on tasks (entries keep theirs in `versions`); a `settings` table with one row, id `"settings"` on every device, storing only what was set by hand (`repos.settings`, core's `editSettings` / `settingsFrom`; an unset time zone follows the computer); core's `sync.ts`: `resolveUpload` (any table), `resolveTaskUpload` (the state block by `state_at`; changes from before `state_at` win only over tasks without one), `resolveSettingsUpload` (a first write never clears the account's choices) and `planEditIssue`; the routine and protocol repositories refuse writes while signed in and not connected (`RepoDeps.syncStatus`, error code `locked`); a task's state columns are always written together; `taskFieldsFromColumns` turns an uploaded task change into fields for the write API | nothing |
| 7.3 | **VPS:** a Docker Compose app in Dokploy with Postgres (`wal_level=logical`), PowerSync Service and the write API; the hostnames' DNS (A records) and their domains in Dokploy | the VPS + domain |
| 7.4 | **Accounts:** Better Auth (username + password, closed sign-up, bearer + JWT/JWKS), the login form in the app, the token in the Windows credential store. **Server side ✅ 2026-12-17** (`apps/server`, see its README; built and tested locally, live once 7.3 exists): Hono + Better Auth on Postgres; `POST /api/auth/sign-in/username` → session token in the `set-auth-token` header (session 90 days, extended on use); `GET /api/auth/token` → PowerSync JWT (EdDSA, 10 min, `sub` = user id, `aud` = `POWERSYNC_AUDIENCE`, no email or name); `GET /api/auth/jwks` = PowerSync's `jwks_uri`; sign-up closed, accounts from `pnpm --filter server user:create` (and `user:password`, which also signs out every device — the recovery path until reset by email; `user:signout`, which only signs out every device); usernames trimmed and lowercased, then 3–30 of `a–z 0–9 . -` (letter or digit at both ends, no two separators in a row), a few reserved; email sign-in and the username availability check are off; passwords 6+ characters; 5 login tries per IP per minute, counted in Postgres (behind Traefik the IP comes from `X-Forwarded-For`, so the server must have no published port); `/health` checks Postgres; `Dockerfile` (migrates on start). Tests run on PGlite, no Docker. **Desktop ✅ 2026-12-26** (tested against a local server): `src-tauri/src/account.rs` signs in and keeps the session in the Windows credential store (one per database file and server), so the token never reaches the webview; what the screens use and the order of the steps are in `packages/app` (`account.ts`, `account-steps.ts`; moved there in phase 8), and `lib/account-backend.ts` calls Rust. The server's address is fixed when building: this computer in development builds, production in release ones (`PLANNER_API_URL`, `PLANNER_SYNC_URL` change it) | 7.3 (to go live) |
| 7.5 | **Sync:** the Postgres schema with its constraints, `/api/upload` (owner from the token, `resolveUpload`, safe to repeat), sync streams, the desktop connector in Rust, first upload of what the PC holds, "Not connected" + the offline lock in the UI. **Server side ✅ 2026-12-26** (`apps/server`, see its README; live on the VPS since 2026-12-27, docs/SERVER-SETUP.md): six tables with key `(owner_id, id)`, since ids are only unique inside an account; `POST /api/upload` takes up to 1000 changes in order, in one transaction, and answers per change `applied` / `ignored` / `rejected`; 409 when the device's data belongs to another account; the PowerSync config, and a local PowerSync in the dev compose (`pnpm --filter server sync:setup`). Checked with a copy of the dev database (679 queued changes, sent twice, same result) and, on real Postgres + PowerSync, two accounts that only receive their own rows. **Desktop ✅ 2026-12-26** (tested against a local server): `src-tauri/src/sync.rs` has the connector (up to 500 changes a request, whole transactions, in order) and reports one status to the webview; two tables of this PC only, `account_owner` (whose data this is; without it, or with another account's session, nothing connects) and `unsynced_changes` (what the server refused, shown until dismissed); signing out uploads, ends the session, deletes the data, and finishes on the next start if the app closed halfway. A forced sign-out with no connection can't end the session on the server: it runs out by itself, or `user:signout` ends it. **Known limits of the PowerSync crate (0.0.7)**, worked around in `sync.rs`: `disconnect()` reconnects after 5 s unless asked again, and its status says "connected" for a while after the connection breaks | 7.4 |
| 7.6 | **Reminders:** the scheduler in `apps/server`, `reminders_sent`, `devices`, the WebSocket; on the PC the tray (close = hide, Quit in its menu), start hidden with `--autostart`, the Windows notification that opens the task. **Server side ✅ 2026-12-26** (`apps/server`, see its README): the scheduler runs core's rules every minute, `reminders_sent` and `devices`, the WebSocket `GET /api/devices/connect`; tried on real Postgres. **Desktop ✅ 2026-12-28** (v0.3.0): `reminders.rs` (the socket and the notification) and `background.rs` (the tray), section 7a | 7.1, 7.5 |

**Phase 9, sound** (a first proposal, to settle by ear):

| Action | Sound |
|---|---|
| Tick a task | The main one: short, bright, a little different each time so it doesn't tire |
| "Water 1/4 … 4/4" | The same one, a note higher with each copy; the last one resolves |
| The day's last task | The tick, plus a short closing phrase |
| Untick, Undo | The tick, backwards |
| Add a task | A soft pop |
| Move, cancel, let go, delete | One quiet sound each, never a sad one |
| Publish a routine, end it | The two long ones, about a second |
| Switches, tabs, the time wheels | A barely audible click |

- **Missed never sounds**: it's a fact, never a guilt trip.
- **Only your own actions sound**, on the device where you do them: nothing for what arrives by sync. Many at once make one sound.
- **Made for the app**, in the pixel look: short 8-bit-like sounds with a soft edge, bundled with it.
- **Settings → Sound**: on/off and volume, per device. The phone follows its silent mode and adds a light vibration.
- **It never delays an action**: the task is ticked whether or not the sound plays.
- **Which action makes which sound** is one list in `packages/app`; each app only plays it.
- Still open: whether typing and moving between screens sound, whether it starts on, and a sound of its own for reminders (Android fixes a channel's sound when it's created, so that needs a new channel).

Later: **web** (reuses `core` and `data`), Linux, window state.

Maybe, not decided (2026-12-29): task search, snoozing a reminder, natural-language quick-add and its global shortcut, themes, sharing routines and protocols. Dropped: NFC tags, protocols read aloud, a live wallpaper. AI: not for now.

**Phase 6, from two weeks of daily use (2026-11-25):**

| Found | Change |
|---|---|
| Missed tasks you can't do anymore hang in Missed | Two kinds of missed (TASK.md "Missed tasks"): things at a time stay on their day; owed things follow you until done, cancelled, deleted or **let go** (`let_go_at`) |
| Clicking the calendar made tasks by accident | The calendar is for looking; **Add mode** makes tasks from the grid (no "New task" button there) |
| Overlapping blocks side by side were too thin to read | Nested like Google Calendar: a task inside a longer one sits on it, shifted right (stacked cards + hover card, then one shared block, were tried and dropped); a crowded day gets a wider column, up to 2× |
| The task panel only closed with its ✕ | A click outside it closes it |
| The month view was full of repeating routine tasks | Fills the window; deadlines and one-offs first, routines one line each, "+N more" |
| Picking a time from columns of numbers | Typed time field; ↑ / ↓ change the hour or minutes under the cursor; clicking it opens two looping wheels (hours, minutes) |
| A tag was made by just leaving the tag box | Only Enter (or a click) adds a tag |
| The two-letter glyph before titles said nothing | Gone (task rows, panel, calendar, routine and protocol headers) |
| Removing an entry / deleting a routine left the dialog open | Fixed |
| A task at 23:59 was cut off | Room under 24:00 |
| One side of the window had no border | The app draws its own border |
| The installed program was `desktop.exe` named "Planner" | **NeoPlanner** (`NeoPlanner.exe`, installs to `%LOCALAPPDATA%\NeoPlanner`); the data folder stays `com.neo.planner` |
| "Open when the computer starts" didn't start it | The old install had no startup entry at all; tested end to end in a NeoPlanner release build (registered, launched like at sign-in, removed) |

Held for later: **right-click menus** (task actions without opening the panel, "New task at …" on empty calendar space; the places are listed in the 2026-11-25 notes) — rarely used, so not now. Right-click still shows the WebView's own menu.

**Reminders (redesigned 2026-12-16):** v9 had each device set its own alarms, with server push as an extra. Now **the server sends every reminder** to every connected device (section 7a), desktop first; a device that isn't connected gets none, with no local backup.

## 15. Product decisions
- Task = single action; **never repeats**; same unit everywhere
- States: **not done / done / missed / cancelled** (no overdue, no late)
- Time runs out: due → end of block → end of day (23:59) → never
- Missed tasks can still be ticked; `done_at` editable, `logged_at` automatic
- Dates and times separate → anytime / floating / timed
- **Time zone setting** moves "now", never the tasks' times
- Multiple tags per task (and per routine entry, inherited by its tasks)
- **Repetition only through routines**; routine = entries + purpose + **required end date**; contains only entries
- Routine entry = blueprint; one rule per entry; daily / weekly / monthly / yearly, every N from routine start; "31st" → last day, "29 Feb" → 28 Feb; times or count; changes apply from today on
- Routine tasks worked out on the fly, saved when touched; move / cancel single copies; deleting a copy = cancelling it
- **Draft → publish**: a routine produces no tasks until published; tasks start from the publish day (or its start), never backfilled
- End date can't move earlier than the last done task; ending ≠ cancelling; **End** = ends today
- Restart = duplicate (→ a draft); delete = drafts, or published with nothing done (wipes it, with warning) — otherwise end it; consistency = done ÷ (done + missed)
- Protocol = shared list of strings, just a reminder; status **active / past / unused** from published routines only (drafts and one-offs don't count); only unused ones can be deleted; past ones can be found and reused
- Purpose = text only
- **Sync conflicts:** a task's state goes to the **latest action** (`state_at`); other fields, the last write to arrive; deletes win
- **Routines and protocols are edited online only** (when signed in); tasks work offline
- **Reminders** come from the server to every connected device; a default lead time in Settings (10 min before a start, 30 min before a deadline), changeable per task and per routine entry; morning summary

**Still open:**
- The final hostnames — at step 7.3
