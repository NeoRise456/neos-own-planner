# neos-own-planner

An easy-to-use planner where everything you do is a **task**, and anything in your life that repeats can be set up once and left to run.

On Windows and Android, with sync between them. It's an extended todo app. On top of a plain todo list it adds **routines** (the repeating parts of life: classes, exercise, daily habits) and **protocols** (the steps for doing something). Journaling is planned.

<p align="center">
  <img src="screenshots/desktop-todo.png" width="72%" alt="Todo on Windows: Tuesday 29 December, 9 of 17 tasks done. Four tasks with a time, three for sometime during the day, and the done ones ticked in the color of their routine">
  <img src="screenshots/phone-todo.png" width="25.3%" alt="Todo on Android: the same day, with the same tasks and the same 9 of 17 done">
</p>

> **Status: v0.3, on Windows and Android.** One planner on both: what you do on one device shows on the other in seconds, everything works offline, and reminders arrive with the app closed. It's used daily by its author. Next: sound. See [Roadmap](#roadmap).
>
> **Download**, from the [Releases page](https://github.com/NeoRise456/neos-own-planner/releases):
> - **Windows 10/11:** `NeoPlanner-0.3.1-setup.exe`. It isn't code-signed yet, so SmartScreen may warn: *More info → Run anyway*.
> - **Android** (64-bit ARM): `NeoPlanner-android-0.2.2.apk`. It isn't on Google Play, so Android asks you to allow installing it.
>
> **No account needed:** without one, each app is a complete planner that lives only on that device. Sync and reminders need an account, and the server behind these downloads is the author's own, with sign-up closed. To have them, [run your own server](#sync-and-reminders-on-your-own-server).

## Screenshots

**On Windows**

| Calendar | Routines |
|---|---|
| ![Calendar, a week: routine tasks as colored blocks, the done ones filled in and ticked, with deadlines and all-day tasks on top and a line at the current time](screenshots/desktop-calendar.png) | ![The routine "Get stronger": its purpose, its dates, 87% consistency (65 of 75 done) and its three entries, each with its latest days as squares](screenshots/desktop-routine.png) |
| **Calendar.** The week at a glance: timed tasks as blocks in their routine's color, filled in once done, with deadlines and all-day tasks on top. | **Routines.** A purpose, a fixed period and its entries. Consistency is one honest number: done ÷ (done + missed). |

| Protocols | |
|---|---|
| ![The protocol "Gym warm-up": 10 numbered steps, used by the Gym entry of "Get stronger"](screenshots/desktop-protocol.png) | **Protocols.** The steps for doing something ("Gym warm-up": 10 steps), shared by any number of tasks and routine entries. Just a reminder: the app never times them or checks steps off. |

**On Android**

<p align="center">
  <img src="screenshots/phone-calendar.png" width="27%" alt="Calendar on the phone, one day: the week to jump in, the all-day tasks, and the hours, with the done ones as filled, ticked blocks in their routine's color">
  <img src="screenshots/phone-routine.png" width="27%" alt="The routine &quot;Get stronger&quot; on the phone: the same 87%, 65 of 75 done, and the same three entries">
  <img src="screenshots/phone-task.png" width="27%" alt="The task Gym on the phone: Done, Move, Edit and Cancel, then its routine, its tag and the steps of its protocol, Gym warm-up">
</p>

The same planner in one column: the **calendar** (a day, an agenda or a month), the same **routine** with the same number, and a **task** with its routine and its protocol's steps.

## Why

Most planners split your life into separate kinds of things (events, habits, chores, reminders), each with its own rules. This one has **one unit**, the task, and every task works the same way wherever it comes from. Repetition is deliberate: things only repeat inside a routine, and every routine has an end date, because life changes too much to keep one forever. Missing something is shown as a plain fact, never as a guilt trip.

## Core concepts

The full definitions live in [`docs/`](docs). This is the short version.

### Task: the only thing that gets done
A single real-life action: "Buy milk", "Dentist Thu 15:00", "Gym on Monday". Only the title is required; it can also have notes, tags, a duration, a start and a due date/time, and one protocol.

- **Kind**, worked out from its dates, never chosen:
  - **anytime**: no date ("Buy milk")
  - **floating**: a day but no time ("Reply to email today")
  - **timed**: a start time ("Dentist 15:00")
- **State**: always one of four.
  - **not done**
  - **done**
  - **missed**: its time ran out; you can still tick it later
  - **cancelled**: it won't happen, and it isn't your fault

  There is no "overdue" or "late".
- **A task never repeats.** It is always one action at one point in time.

→ [`docs/TASK.md`](docs/TASK.md)

### Routine: where repetition lives
A container with a **purpose** ("Get stronger and have more energy") and a fixed **period** (start and end date, both required).

Examples: "Exercise plan", "Morning routine", "Uni — Term 1".

- A new routine is a **draft**: set it up freely, nothing shows yet. **Publish** it and its tasks start from that day.
- You **end** a routine to stop it, which keeps its history. You **duplicate** it (into a new draft) to start again.
- It tracks one number, **consistency** = done ÷ (done + missed).

### Routine entry: the blueprint
A recipe inside a routine: what to do and when it repeats. Examples:
- "Gym, Mon/Wed/Fri at 18:00, 1 h"
- "Water, 4 times a day"

An entry produces **one task per occurrence**. Changes to an entry apply from today on, so history stays true.

→ [`docs/SYSTEMS.md`](docs/SYSTEMS.md)

### Protocol: how to do it
An ordered list of plain-text steps ("Shower": 16 steps). One protocol can be shared by many tasks and entries. It's just a reminder: the app doesn't time it or check steps off. It's **active** while a running routine uses it, **past** once only finished routines did, and **unused** otherwise. Past ones can be searched and used again; only unused ones can be deleted.

### Time zone
A setting that moves "now": the calendar's now line, which day is today, and when time runs out. It never changes the times you gave your tasks.

## Views

- **Todo**: today by default, day by day. Its sections are Missed, Scheduled, During the day and Anytime, plus collapsible Done and Cancelled lists.
- **Calendar**: week and month. Timed tasks show as blocks (one inside a longer one sits on it), with a "now" line, deadlines and the tasks that run through the day. **Add mode** turns empty space into new tasks, so a stray click never makes one.
- **Routines**: purpose, period, entries and consistency.
- **Protocols**: the steps, and where each protocol is used.
- **Settings**: your account, reminders, the time zone, list defaults, open at startup, and your tags (rename, recolor, merge, delete).

**On the phone** it's the same planner: Todo, Calendar (a day, an agenda or a month), Routines, Protocols, tags and the account. A reminder there has a "Done" button, so you can tick the task without opening the app.

## On two devices

- **Offline first.** Every device has its own copy. Changes made without a connection upload when it's back.
- **Edited on both:** changes to different things are both kept. For a task's state, the latest action wins.
- **Routines and protocols are edited online only**, so two versions of a plan never have to be merged.
- **Reminders** go to every signed-in device: before a task starts, before its deadline, and a summary each morning. Tick the task in time and none is sent. The Windows app waits in the tray to receive them; the phone gets them with the app closed.
- **Signing out** uploads what's left and deletes that device's copy. The account keeps it.

→ [`docs/TASK.md`](docs/TASK.md) "Reminders" and "On two devices"

## How it's built

- **The rules are one pure TypeScript package** (`packages/core`): task states, when time runs out, which days a routine entry hits, consistency, what may be deleted. No storage, no UI, and "now" is always passed in, so every rule is tested (272 tests) and the desktop, the phone and the server behave exactly the same.
- **Routine tasks are produced, not stored.** An entry like "Gym Mon/Wed/Fri" isn't written out as hundreds of rows: its tasks are worked out on the fly for the days on screen. A task is saved only the first time you touch it (tick, move, cancel), under a stable id derived from the entry and the day, so it's never doubled.
- **Changes never rewrite the past.** Editing an entry in a running routine adds a new version from today on; earlier days still show what was really planned.
- **Local-first, synced.** Data is SQLite on every device through PowerSync, so the apps work fully offline. A self-hosted server (Postgres, the PowerSync Service and a small write API with Better Auth) keeps them in step; the schema was shaped for it from the start, so turning sync on needed no migration. The desktop database was picked in a small spike (the PowerSync Tauri plugin vs the web SDK in WebView2): only the plugin kept the same data between a dev build and the installed app.
- **The server sends the reminders.** Every minute it runs the same `core` rules over the account's tasks and sends what's due: to the desktop over a WebSocket, to the phone through Google (FCM), which sees the title and the time.
- **Plain SQL, no ORM.** Each read is a live query (SQL + a mapper into core's types); writes load → ask core → update only the columns that changed. The repositories are tested on real SQLite (75 tests).
- **Own design system.** Dark only, a pixel-flavoured UI font (Departure Mono) next to Figtree, 16 color tones plus custom colors, and hand-made date, time, tag and color pickers instead of the browser's. A frameless window with its own title bar. See [`DESIGN.md`](DESIGN.md).

**Stack:** Tauri 2 (Rust + WebView2), React 19, TypeScript, Vite, TanStack Router, Tailwind CSS 4, Radix UI, Zustand, date-fns, PowerSync (SQLite), Vitest. Phone: React Native with Expo. Server: Hono, Better Auth, Postgres, Docker.

## Run it locally

This is a **pnpm monorepo**, built so that every app shares the same rules (`packages/core`), data code (`packages/data`) and screen logic (`packages/app`). There's a desktop app for **Windows**, a phone app for **Android**, and the server. This section is about the desktop; for the phone see [`docs/MOBILE.md`](docs/MOBILE.md) ("Building on Windows").

### Prerequisites
- [Node.js](https://nodejs.org) LTS and [pnpm](https://pnpm.io) 10 (`npm i -g pnpm`)
- [Rust](https://rustup.rs) (stable, via rustup)
- [Microsoft C++ Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/), with the "Desktop development with C++" workload
- [LLVM](https://github.com/llvm/llvm-project/releases) (`winget install LLVM.LLVM`): the PowerSync plugin needs its `libclang` to build
- WebView2 (already part of Windows 10/11)

See Tauri's [prerequisites guide](https://v2.tauri.app/start/prerequisites/) if anything is missing.

### Commands
From the repo root:

```bash
pnpm install
pnpm dev                   # the desktop app (same as dev:desktop)
```

The first `pnpm dev` compiles the Rust side and takes a few minutes; after that it starts in seconds with hot reload.

| Command | What it does |
|---|---|
| `pnpm dev:desktop` | The desktop app in its own window (Tauri) |
| `pnpm dev:desktop:browser` | The same UI in a browser, without Tauri: http://localhost:1420 (no window buttons) |
| `pnpm build:desktop` | Windows installer (`.msi` / `.exe`) in `apps/desktop/src-tauri/target/release/bundle` |
| `pnpm build:setup` | The same, inside our own setup window: the file to give people, in `apps/setup/dist` |
| `pnpm --filter mobile release` | The signed Android app, installed on the phone plugged in by USB |
| `pnpm --filter web dev` | The website: http://localhost:4321 |
| `pnpm test` | Run every package's tests |
| `pnpm check` | Build every app, type-check every package and run the tests |

Everything is saved in a SQLite file: `%APPDATA%\com.neo.planner\planner-dev.db` while developing, `planner.db` in the installed app (separate, so testing never touches your real tasks). Without an account, nothing leaves your computer.

### Sync and reminders on your own server

- **To try it on your computer:** [`apps/server/README.md`](apps/server/README.md). Development builds already look for it at `localhost`.
- **On a VPS:** [`docs/SERVER-SETUP.md`](docs/SERVER-SETUP.md), written for Dokploy.
- **The apps must be built for your server.** Desktop: set `PLANNER_API_URL` and `PLANNER_SYNC_URL`, then `pnpm build:desktop`. Phone: change the addresses in `apps/mobile/src/data/servers.ts`; reminders also need your own Firebase project.

<details>
<summary><b>What to try</b></summary>

| Screen | Try |
|---|---|
| **Todo** | quick-add (Enter; on a later day it lands on that day) · tick / untick · click a title → task panel: Done/Undo, Move, Edit (notes, tags, start, due, duration), Cancel (Undo in the toast) · on a done task: **Done → Change** its time · Edit → Delete (Undo in the toast) · tag chips → only that tag's tasks · in the panel or Edit, type in **Tags**: it searches your tags (↑ ↓ + Enter), or ends with *Create “…”* · move a task to yesterday → it shows in **Missed** → tick it → *Done now / on time / Pick a time* · ‹ Today › or click the date to jump to any day · restart the app: everything is still there |
| **Calendar** | ‹ Today › weeks · **Add mode**: click an empty slot → New task at that time, or the **+** in a day's all-day cell → a task that day · click a block, deadline or row → the task panel (tick, move, edit) · tag chips filter · now line · Week / Month (click a day in Month → its week) |
| **Routines** | **New routine** (a draft) → **Add entry**: Gym weekly Mon/Wed/Fri at 18:00, 1h, with a protocol; Water daily, a count of 4 → **Publish** → its tasks show in Todo and Calendar from today ("Water 2/4" is one row) · tick or move one → it's saved (a moved one says "moved from Fri") · consistency and each entry's recent squares · change an entry (applies from today on) · *Back to draft* / *Delete* only while nothing is done · **End today**, Change end date, **Duplicate** (→ a new draft) |
| **Protocols** | **New protocol** → add steps (Enter) · click a step to edit it · hover → remove (Undo) · rename by clicking the title · sidebar groups active / unused / past · pick one in an entry or a task (**+ Add a protocol**) → its steps show in the task panel · Delete (only unused ones) |
| **Settings** | time zone (moves the sidebar clock and the calendar now line) · list defaults · open when the computer starts (installed app only) · **Tags**: rename, recolor, merge (rename to an existing name), delete (Undo), add · link to the component sheet |
| **/components** | every base component, clickable |

</details>

## Project structure

```
neos-own-planner/
  docs/                PLAN.md (architecture), TASK.md, SYSTEMS.md (product rules), MOBILE.md, SERVER-SETUP.md
  design/              the design handoff (DESIGN.md, tokens.css, screens/), brand/ (logo)
  PRODUCT.md           product summary for design reviews
  DESIGN.md            the design system as built
  screenshots/         the images in this README
  packages/
    core/              the business rules, shared by every app (tested with Vitest)
    data/              the database schema and repositories (PowerSync), shared by every app
    app/               what the apps share above the data: live reads, labels, forms, the account's steps
  apps/
    desktop/           Tauri 2 + React + TypeScript + Vite
      src/
        routes/        TanStack Router pages: todo, calendar, routines, protocols, settings
        components/    ui/ (base components) and app/ (sidebar, task row and panel, dialogs)
        stores/        UI state (Zustand)
        lib/           opening the database, the clock, how a task is shown
        styles/        design tokens + Tailwind CSS 4
      src-tauri/       Rust side (window, tray, notifications, sign-in, sync)
    setup/             the setup window around the Windows installer
    mobile/            the Android app: Expo + React Native
    server/            accounts, sync and reminders: Hono + Better Auth + Postgres
    web/               the website: Astro, static pages
```

## Roadmap

From [`docs/PLAN.md`](docs/PLAN.md) §14.

**v0.1 — first working desktop app (Windows) ✅**

1. **UI on mock data**: the whole desktop UI, clickable ✅
2. **Core rules**: everything in TASK.md and SYSTEMS.md as tested TypeScript in `packages/core` ✅
3. **Data layer**: SQLite on the device through the PowerSync Tauri plugin, local only; one-off tasks and tags ✅
4. **Todo** ✅, **Calendar** ✅, **Routines & Protocols** ✅ on real data

**v0.2 — fixes from daily use ✅**

5. **Desktop fixes**: missed tasks you can let go, a clearer calendar, time wheels, and its own name: NeoPlanner ✅

**v0.3 — one planner on the PC and the phone ✅**

6. **Accounts, sync and reminders**: a self-hosted server, two-way sync, reminders, the tray icon ✅
7. **Android app**: Todo, quick-add, tasks, account, and reminders with the app closed ✅
8. **The rest of the phone app** (Android 0.2.0): Calendar, routines, protocols, tags, and a "Done" button on the reminder ✅

**Next**

9. **A week of real use on both devices** ← we are here
10. **Sound**: a satisfying sound for everything you do, on both apps
11. **History**: one screen for looking back, with the year in squares, a journal note per day and a few statistics
12. **Accounts for other people**: password recovery, sign-in with Google and GitHub, two-step sign-in, data export, a signed Windows installer

Later: web. Maybe: task search, snoozing a reminder, typing "dentist tomorrow 3pm", a global quick-add shortcut, themes, sharing routines and protocols.
