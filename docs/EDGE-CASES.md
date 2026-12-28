# Edge cases — accounts, signing out, using without an account (phase 7)

Collected 2026-12-17, while designing accounts (PLAN.md §7 "Accounts"). **Mostly open:** the few
decided so far are listed under "Decided" below. Each answer, once decided, goes next to its case and into the doc it
belongs to (PLAN.md, SYSTEMS.md, TASK.md).

## The setup these cases assume

- **Signed in** (option B, chosen 2026-12-17): the app works fully offline while signed in.
  **Signing out deletes this PC's data** after the pending changes reach the server; then
  only the sign-in screen is shown. Signing in again downloads everything.
- **Without an account** (chosen by the user, 2026-12-17): a third choice on
  the sign-in screen, "use without an account", to try the app. Its data stays on this PC
  only, no reminders, and a hint says signing in syncs it with the phone. **Signing in later
  uploads that data to the account**; from then on it belongs to that account. **Signing out
  later wipes it like any account's data** (it is safe on the server), and "use without an
  account" after that starts empty (see M6).
- **Decided 2026-12-17 (later):**
  - With no session the app opens and works **without an account**: no sign-in wall.
    Signing in is optional (a button). Signing out wipes the PC and the app goes on, empty,
    without an account.
  - Signing in to an account that already has data: this PC's data **uploads and joins it**,
    the same as using the phone and the desktop (H1).
  - Without an account the reminder fields are hidden, with one line: "Reminders come with an
    account" (M3).
  - Usernames: 3–30 characters, lowercase `a–z`, `0–9`, `.` and `-`; they start and end with a
    letter or digit, with no two `.`/`-` in a row. Spaces around them are trimmed and capitals
    lowered before checking (M13).
  - No foreign keys between synced tables in Postgres (task → routine, entry, protocol, tag):
    related by id, not tied. `owner_id` → user and single-row rules stay (H7).
  - Settings (M2, follows from "the data just uploads"; built in 7.2): only settings set by
    hand are stored, so the PC's hand-set ones are added to the account's and the rest of the
    account's stay.
- **Decided 2026-12-26:**
  - One confirmation before the first upload, with the counts of what the PC holds, whenever
    its data has no owner, also if the account already has data (C1, C4, M1). An empty PC
    isn't asked.
  - The first download covers the app until it's done (H9, H10).
  - Signing out offline with changes queued is blocked, with a forced way out: a red
    confirmation that says how many changes are lost (C10, C11).
  - Without an account there's no tray and no opening with Windows; signing out turns the
    latter off (M14, H13 after a sign-out).
- **Decided 2026-12-27 (the phone):** the first sync covers the app, so with a bad connection it can be undone ("Not
  now"): the data is nobody's again, as before C1's question. Only while no upload has left (one with no answer may have
  been applied) and nothing of the account has come down; after that the data keeps its owner, whatever happens (C2, C3).
- Facts found while collecting them:
  - The local database has queued every write since phase 2: `ps_crud` in a copy of the
    real `planner.db` holds **679 operations** (the first one is a protocol created
    2026-11-12). The first upload replays all of them, in order.
  - `planner.db` (installed app) and `planner-dev.db` (copied from it on 2026-12-17) share
    the same rows, ids and PowerSync `client_id`.
  - The server (apps/server, 7.4): sessions last 90 days and renew with use, the PowerSync
    JWT lasts 10 min, usernames ignore case, passwords need 6+ characters, 5 sign-in tries
    per IP per minute, sign-up is closed (accounts made with `user:create`).

Ordered by importance: what loses or leaks data first, then what breaks sync, then what
confuses, then the rare ones.

## 1. Critical — data lost, leaked or in the wrong account

| # | Case |
|---|---|
| C1 | **Wrong account.** Someone works without an account, then signs in with the wrong username (a family member's account): all their tasks upload into that account. Irreversible once synced. |
| C2 | **Expired session, then another person signs in.** Account A's session expires (or its password is changed) with changes still queued; at the sign-in screen account B signs in: A's queued changes and data go to B. |
| C3 | **Expired session, then "use without an account".** A's data becomes data without an account; a later sign-in as B uploads it to B. |
| C4 | **Someone else's data on a shared PC.** Another person used the app without an account on this PC; you sign in and their data uploads to your account. |
| C5 | **One rejected change blocks the queue.** The server refuses one queued change for good (an old task that fails today's rules, a value it doesn't know): PowerSync retries it forever and nothing queued after it ever uploads. Same if a task uploads before the tag or protocol it points to. |
| C6 | **Sign out never finishes.** Because of C5 the queue never empties, so signing out (which waits for an empty queue) can never happen. |
| C7 | **Same rows from two copies.** `planner.db` and `planner-dev.db` hold the same tasks with the same ids. Both sign in to the same account: every row arrives twice, from two "devices". |
| C8 | **An old copy overwrites newer data.** A restored or copied old database signs in: its rows have the server's ids, so its old field values arrive last and win ("last write to arrive"). |
| C9 | **Shared PowerSync client id.** The two copies have the same `client_id`; the server takes them for one device. |
| C10 | **Signing out offline with changes queued.** The user signs out with no connection: block, keep, or delete the queued changes? |
| C11 | **Must sign out now.** Selling or lending the PC with no internet and changes queued: is there a forced sign-out, and what is lost? |
| C12 | **Power cut during the wipe.** The app dies halfway through deleting: half the data left, signed out. |
| C13 | **Data comes back after the wipe.** The server session is revoked, but the PowerSync JWT is valid for up to 10 more minutes: a sync in progress writes rows back right after they were deleted. |

## 2. High — sync breaks, duplicates, reminders silently stop

| # | Case |
|---|---|
| H1 | **Account already has data.** Months without an account on this PC, while the account has data from the phone or another PC: both sets merge. |
| H2 | **Duplicate routines.** "Gym" made without an account and "Gym" already in the account: two routines, the gym twice every day on the calendar, two reminders. |
| H3 | **Everything rebuilt by hand.** On a work laptop without an account the user recreated their routines and protocols over weeks; signing in duplicates all of them. |
| H4 | **Same tag name twice.** "Universidad" on the PC and in the account: two equal tags, or the server refuses one. |
| H5 | **Duplicate protocols.** Account tasks use protocol A, PC tasks use its copy A'. |
| H6 | **The morning summary counts double.** With duplicated routines it says "12 tasks" for 6. |
| H7 | **The whole history replays.** The first upload sends every queued operation since phase 2 (create, edit 50 times, delete), including deletes of rows the server never had. |
| H8 | **Big upload cut off.** Thousands of rows: the app is closed or the connection drops halfway. |
| H9 | **First download cut off.** The connection drops right after signing in: half the account shows and the user thinks tasks were lost. |
| H10 | **Re-creating what seems missing.** During that half download "Cálculo" isn't there, so the user makes it again: duplicated. |
| H11 | **Copies without their routine.** Saved routine tasks arrive before their routine and entries: what is drawn? |
| H12 | **Session expires unnoticed.** The app sat in the tray for days; the session expired and reminders stopped without anyone seeing it. |
| H13 | **Starts with Windows, signed out.** After a sign-out (or expiry) autostart still opens the app hidden: no sign-in screen visible, no reminders. |
| H14 | **Password changed on the phone while the PC is offline.** The PC's session is revoked with changes queued; back online, every upload gets 401. |
| H15 | **PC clock wrong.** The JWT is "not yet valid" or "expired" at once: endless sign-in loop. `state_at` gets false times too. |
| H16 | **Reminders twice on one PC.** The installed app and the dev app, both signed in to the same account, both get each reminder. |
| H17 | **Ghost device.** After a sign-out the server still lists the PC in `devices` and thinks it should send it reminders. |
| H18 | **Same account on two PCs.** Reminders on both; one signs out while the other edits. |
| H19 | **Server unreachable at sign-in.** VPS down, HTTPS certificate expired (renewal failed), or the domain changed (the address is fixed at build time, so old builds can't connect). |

## 3. Medium — confusing, but nothing lost

| # | Case |
|---|---|
| M1 | **No choice to leave the try-out data behind.** Trying the app with "asdf" tasks: on signing in, nothing asks whether to upload them. |
| M2 | **Two sets of settings.** Without an account: 15-min reminders and zone −05:00; the account: 10 min and another zone. Which wins? |
| M3 | **Reminder settings that do nothing.** Without an account there are no reminders (the server sends them), yet the reminder fields show and someone sets "10 min before" expecting it to work. |
| M4 | **The hint leads nowhere.** "Sign in to sync with your phone", but sign-up is closed: nobody but the owner can get an account. |
| M5 | **How often the hint shows.** Every start, once, weekly? Too often is annoying. |
| M6 | **Out, then without an account: empty.** Signing out wiped the PC; choosing "use without an account" shows an empty app, and the user expected the tasks from before they first signed in. |
| M7 | **Round trips.** Without an account → sign in → sign out → without an account → sign in: each round merges another batch. |
| M8 | **Old notifications.** Toasts from before the sign-out are still in Windows' notification center; clicking one opens the sign-in screen or a task that no longer exists. |
| M9 | **Stale UI state.** `localStorage` (open task, tag filter, calendar week) points at ids that no longer exist. |
| M10 | **Undo in the middle.** A task is deleted, the Undo toast is showing, and the user signs out. |
| M11 | **Signing out with a dialog open** or in the middle of a save. |
| M12 | **Wrong password / rate limit.** Five wrong tries lock sign-in for a minute: can the user keep working without an account meanwhile? |
| M13 | **Username variations.** "Neo", "neo", "neo " with a space, accents. (The server ignores case already.) |
| M14 | **Tray and autostart without an account.** Should the app stay alive in the tray and start with Windows when there are no reminders to deliver? |
| M15 | **Routines locked or free without an account?** Nothing to protect while there's no account, but edits made then collide with the account on signing in. |
| M16 | **Account deleted or disabled on the server.** The PC can never sign in again. |

## 4. Low — rare

| # | Case |
|---|---|
| L1 | **Someone opens your signed-in app** on a shared PC: sees everything, or signs out and signs in with theirs. |
| L2 | **Token stolen** from the Windows credential store by someone with access to your Windows user. |
| L3 | **Token not deleted.** Deleting it from the credential store fails during sign-out. |
| L4 | **Two Windows users on one PC.** Each has their own `%APPDATA%` (own data without an account) and own credential store. |
| L5 | **No backup without an account.** Months without an account and the disk dies: all lost (no local backup, decided). |
| L6 | **Old app, new server.** Used without an account on an old version, updated, then signed in: the server expects fields that database never had. |
| L7 | **New app, old server.** The app uploads fields the server doesn't know yet. |

The phone's own cases are in [MOBILE.md](MOBILE.md) "Risks and edge cases", and those of using it day to day in
[EDGE-CASES-MOBILE.md](EDGE-CASES-MOBILE.md).
