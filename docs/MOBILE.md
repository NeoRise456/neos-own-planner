# Mobile — the Android app (phase 8)

Approved 2026-12-27. The product rules stay in [TASK.md](TASK.md) and [SYSTEMS.md](SYSTEMS.md), the
architecture in [PLAN.md](PLAN.md); this file is what's specific to `apps/mobile` and how it gets built.

**Goal:** NeoPlanner installed on the author's phone (OPPO CPH2699, Android 16 / ColorOS 16, arm64,
360×800 dp) with Todo, quick-add and the task panel; works offline, syncs with the PC, and gets
reminders with the app closed.

## Decided

- React Native with Expo, Android only, in `apps/mobile`, on the same `core`, `data` and server.
- **A task opens in a panel that slides up from the bottom** (2026-12-27).
- **A reminder that found no signal still arrives while it's useful:** up to the task's moment,
  never after (2026-12-27). Only the phone; the desktop keeps "not connected, not delivered".
- **A reminder carries the task's title** (2026-12-27). Google sees that text and its time, nothing
  else about the task but codes: its id, its day, and the notification's `tag` (an id and the exact moment).
- Everything already decided stays: usable without an account, one confirmation before the first
  upload, signing out uploads and then wipes, the latest action wins, routines and protocols are
  edited online only, the server sends the reminders.
- **Two apps, never mixed:** `com.neo.planner.dev` ("NeoPlanner Dev", local server, test account)
  and `com.neo.planner` ("NeoPlanner", production). Separate data, separate session.

## Screens

| Screen | When | On the phone |
|---|---|---|
| **Todo** | First version | One column, the same sections, summary, progress bar and tag filter. ‹ › or a swipe changes the day; tapping the date opens the month. A row's meta goes under the title when it doesn't fit beside it |
| **Quick-add** | First version | A bar fixed at the bottom, above the keyboard. It stays open to add several |
| **Task panel** | First version | A bottom sheet: Done, Move, Edit, Cancel, Let it go (the desktop shows it on hover), tags, notes, routine, protocol steps |
| **Task form, Move** | First version | Full screen, the desktop's fields and summary line. Our own date field and time wheels, never Android's pickers |
| **Account** | First version | Sign in, confirm the first upload, first download, sign out, ended session, refused changes |
| **Settings** | First version | Account, reminders, time zone, app version. Opened from the top right |
| **Calendar** | 0.2.0 | **Day** (its week to jump in, what has no hour, the 24 hours), **Agenda** (the coming days, up to a year) and **Month** (marks per day, and the chosen day's list). Seven columns don't fit in 360 dp. Tapping an empty hour shows it, tapping that makes a task there; + always does |
| **Routines** | 0.2.0 | Everything the desktop does: the list, one routine, new, edit, dates, duplicate, publish, end, back to draft, delete, and its entries. Editing needs a connection, as there |
| **Protocols** | 0.2.0 | The same. A step moves in its own mode (tap where it goes, or the arrows), not by dragging. The screen stays on while one with steps is open |
| **Tag manager** | 0.2.0 | Settings → Tags: new, rename, merge, recolor, delete with Undo |
| **"Done" on a reminder** | 0.2.0 | Ticks the task without opening the app ("Reminders", below) |
| Widget | Later | |

- **The tab bar** (`ui/tab-bar.tsx`): Todo, Calendar, Routines, Protocols. It leaves while the keyboard is up. Back from any of
  the others goes to Todo, and from Todo leaves the app. Settings stays at the top right of each.
- Android's Back closes the sheet or the form first.
- The look is DESIGN.md's: black, the same tones, Figtree / Departure Mono / Doto, English texts.
  Touch targets are at least 48 dp. Plain React Native styles from `src/theme`, which holds the
  values of `tokens.css`; no Tailwind library.

## Shared code

| Piece | What happens |
|---|---|
| `packages/core` | Unchanged |
| `packages/data` | Unchanged, except that the PowerSync `schema` object moves to its own entry: the phone builds its own from `TABLES` and `LOCAL_TABLES`, so it never loads the desktop's `@powersync/common` 2.0.0. New ids come from `expo-crypto` through `createRepositories`' `newId` |
| **`packages/app`** (`@planner/app`, new) | What both apps share above the data: hooks, labels, tones, settings, clock, plan lock, the account's steps, and the TypeScript sync connector. No DOM, no Tauri, no React Native, so each app passes in what differs (toasts, the account backend) |
| Screens and components | Not shared: `apps/mobile` draws its own |

The account's order of steps (`packages/app/src/account-steps.ts`) stays **one copy**. What it asked Rust for becomes an
interface with two implementations: Rust on the desktop, TypeScript on the phone. The connector follows
the rules and tests of `src-tauri/src/sync.rs`: in order, whole transactions, up to 500 changes a request,
split when too large, refused changes written down before the queue forgets them, the owner checked before
every download and upload, 401 / 409 end the session. The session is kept with `expo-secure-store`, one per
database file and server.

**The connector** (`packages/app/src/sync-*.ts`): `createSyncBackend` makes a whole `AccountBackend` out of what the app
passes in (its PowerSync database, `fetch`, an encrypted store and the addresses); the web can use the same. Never
import `@powersync/*` there: `SyncEngine` says what it needs, and `apps/mobile/src/data/db.ts` proves the real one fits.
- After failures in a row it waits longer, up to 30 s between tries (PowerSync alone: always 5 s).
- Requests keep and send no cookies (`credentials: "omit"`), and its errors are fixed sentences, so the token
  can't get into a log.
- Only JSON is our server's answer: a café's Wi-Fi page, whatever its status, is having no connection. Redirects
  are never followed.
- A task's state is completed from the row as it is before it goes (TASK.md "On two devices").
- **Coming back to the front** (`wake`): away for a minute or more, the old connection isn't trusted. It says "not in
  step" at once, so routines lock until a new connection is. Offline, it tries at once.
- **Which servers** (`apps/mobile/src/data/servers.ts`): the real ones only when Android itself says the installed app
  is `com.neo.planner` and it isn't a development build. Anything else uses `localhost`.
- **The database opens once per process** (`openData`): Android can rebuild the screen while the app goes on.
- `packages/app/test/engine.ts` pretends PowerSync's SDK. **Change `sync.rs` and these files together.**

## How the app is built (`apps/mobile/src`)

- **Routes** (`app/`, expo-router): one file per screen; `_layout.tsx` says which are sheets (`SHEET`), which come
  up over the current one (`FORM`) and which are plain. Go somewhere only through `nav` (`lib/nav.ts`). A task is
  opened with its **id and day** and read with `useRouteTask()` (`task/use-task.ts`), because a routine task nobody
  touched isn't stored.
- **`<Sheet>`** (`ui/sheet.tsx`) is a whole route. Inside it, close with `useSheetClose()`, never `goBack()`:
  it animates out and then runs what you give it (going to another screen, for example). It also closes when pulled down
  from anywhere while its content is at the top.
- **A sheet about one task** draws its content inside `<RouteTask>` (`task/task-state.tsx`), which handles loading, unreadable
  and gone (deleted here or on another device). The panel is `task/task-panel.tsx`.
- **`<FormScroll>`** (`ui/scroll.tsx`) is the scroll view of sheets and forms. A field that opens a list under itself calls
  `useHoldInSight(block, open)`, so the keyboard never covers it. `<TagBox>` (`task/tag-box.tsx`) does; its logic is shared
  with the desktop's (`tag-picker.ts` in `packages/app`).
- **`<LinkedText>`** (`ui/linked-text.tsx`) shows text someone wrote (notes): its links, emails and phones open. What
  counts as one is `linkParts` (`links.ts` in `packages/app`).
- **`act()` / `actOk()`** (`lib/act.ts`) run every write; `showMessage(text, action?)` (`ui/snackbar.tsx`) says it.
  What can be done to a task is in `task/use-task-actions.ts`.
- **Account** (`account/`): `<AccountLayer>` (`layer.tsx`) wraps the screens, hands the database to `account.attach` and
  covers whatever is open while a step needs an answer or can't be interrupted (first upload, first download, welcome,
  signing out); the account's state says which. Back cancels the upload, opens the planner from the welcome, and in the
  others leaves the app, which goes on. "Not now" on the first sync goes back to no account while `sync.canUndo`: the
  first upload waits until PowerSync is connected and is written down before it leaves (`undoClaim`, packages/data), so
  with a bad connection nothing has been sent. The screen stays on during a first sync that has a connection. An ended session and refused changes cover nothing: a mark in Todo's header
  (`alert.tsx`) and Settings. The texts are `@planner/app`'s (`account-words.ts`), shared with the desktop.
- **The four sections** are the tabs, in `app/(tabs)`; everything else opens over them. A list section is a `<ListScreen>` with
  `<CardGroup>`s, and one thing with a ••• menu is a `<DetailScreen>` (`ui/list-page.tsx`), whose bottom bar stays above the
  keyboard. The menu is `<Menu>` (`ui/menu.tsx`): what can't be done now stays there, off, with why. Questions are `<Confirm>`.
- **Calendar** (`calendar/`): the three views get the same `ViewProps` and share the chosen day. `useRange` reads the days
  and says which are read (`has`): with the old ones still there, a routine task done on a new day would look missed for an
  instant. "Opens at" in Settings is this phone's own (`opens-at.ts`, outside the database, which syncs).
- **Routines** (`routine/`): every screen about one goes inside `<RouteRoutine>`. What can be done to it in each state, why
  not, and what is asked is `routineSteps` / `routineQuestion` (`routine-view.ts` in `packages/app`), for both apps; the forms' rules are
  in `routine-draft.ts`. An entry's form is `entry/`, over `entry-draft.ts`, which the desktop's dialog uses too. On the phone,
  removing an entry always asks: a stray tap is easier.
- **Lists that count a lot:** `scoreKeeper` (`routine-scores.ts`) only works out again the routine that changed, and core's
  `expandRoutineTasks` takes `idOf`, so what only counts tasks doesn't pay for their ids (most of the cost).
- **Protocols and tags** (`protocol/`, `tags/`): the texts and groups are `protocol-view.ts` and `tag-manager.ts` in `packages/app`.
- **What's on screen was deleted:** `useGone` (`ui/use-gone.ts`) notices it, here or from another device.
- **Offline:** `usePlanLock()` turns off what changes a routine or a protocol, and `<PlanLockNote>` says why. What was being
  written stays.
- **Look:** `theme/index.ts` holds the values of `tokens.css` as `color`, `radius`, `font`, `text` and `TOUCH`. Plain
  `StyleSheet`; don't invent colors, radii or fonts. Weights are families (`font.*`), never `fontWeight`. The
  small pieces are in `ui/`: `Button`, `RoundButton`, `Check`, `Label`, `SectionHeader`, `Progress`, `ToneMark`,
  `EmptyState`, `Loader`, `MonthCalendar`, the icons.
- **Forms:** `<FormScreen>` (`ui/form-screen.tsx`) is a full-screen form: ✕ and title at the top, its actions fixed above the
  keyboard. Fields are `Input`, `DateField`, `TimeField` and `Select` (`ui/`), all with `label`, `help` and `error`.
- **Leaving a form** with changes asks first: `useLeaveForm` (`ui/leave-form.tsx`). One text in a sheet is `<WriteSheet>`: pulled
  down with changes, it says "Not saved" with "Keep writing". The focused field comes back into sight only when it moved or grew.
- **Enter in a text box:** take the text from the event (`onSubmitEditing={(e) => save(e.nativeEvent.text)}`): the state can miss the last
  letters. A multiline box fires it twice, so guard it. One that empties and stays open uses `useJustSent` (`lib/just-sent.ts`).
- **What a field opens** (a month, the time wheels, a list) goes in `<Picker>` (`ui/sheet.tsx`): the sheet's panel without a
  route, drawn by `<OverlayHost>` over every screen, so a field works the same in a form and in a sheet. Never Android's `Modal`.
- **The time wheels** (`ui/wheel.tsx`) turn on the UI thread. The time changes only with Set, which waits
  for them to stop; any other way out keeps it.
- **What's being written survives the app being closed:** `useDraftKeeper(id)` (`packages/app`) has `keep(value)`, called on
  every change, and `drop()`, when it's saved or discarded; `repos.drafts.get(id)` reads it. It's a table of this phone only:
  never uploaded, wiped on signing out. The task form keeps `KeptForm` (`task/kept-form.ts`) and `<ContinueDraft>` offers it
  when Todo opens. The forms of a routine, an entry and a protocol aren't kept. A form keeps its `saving` on after it saved, so a tap while the screen leaves does nothing.
- **A task deleted while its form is open** doesn't close it (`whenGone` of `<RouteTask>`): Save offers to add it as a new one.
- **Touch:** at least 48 (`TOUCH`), or a `hitSlop` that reaches it. There is no hover: what the desktop shows on hover
  is a button here. Every control has a role and a label.
- **Keyboard:** `KeyboardAvoidingView` "padding" replaces its own bottom padding, so the safe-area padding goes on a
  view inside it, with `keyboardVerticalOffset={-insets.bottom}` (`ui/form-screen.tsx`). A tab needs neither: the bar has that padding, and leaves.
- Business rules stay in `core`, labels and hooks in `@planner/app`: a screen here only draws them.
- Never import `@planner/data/powersync-schema`: it brings the desktop's PowerSync version.
- **The sync stream asks for gzip** (`syncFetch`, `data/db.ts`). Left to choose, `expo/fetch` (58.1.5) asks for zstd first, and its
  Android reader (zstd-kmp-okio 0.4.0) holds the end of what arrived until more does. PowerSync then says nothing for 20 s, so
  the first download, or some 40 changes at once, waited that long; one change alone didn't. Before taking it out, change
  40 rows at once and time them.
- Metro must be restarted after `pnpm install`. Never start it with `CI=1`: it stops watching files, and new ones are a 404.
- Restart the app after editing `packages/*` or `src/data`: Fast Refresh leaves the screens watching the old database.

## Versions (checked in Context7 and npm, 2026-12-27)

| Package | Version | Note |
|---|---|---|
| Expo SDK / React Native / React | 58.1.x / 0.88.2 / 19.3.0 | SDK 58 fixes RN 0.88.2 (0.89 exists) |
| `@powersync/react-native` + `common` | 2.4.4 + 2.5.1 | |
| `@op-engineering/op-sqlite` | 18.2.5 | **Not 19**: PowerSync asks for `>=17.1 <19` |
| PowerSync Service | 1.32.4 | |

- A **development build**, not Expo Go: PowerSync's native part doesn't load there.
- **The desktop stays on `common` 2.0.0**: moving it means rewriting part of `sync.rs` for the newer crate.
- **One React in the monorepo** (19.3.0): two copies break hooks.
- op-sqlite 18.2.5 with RN 0.88.2 isn't documented anywhere; step 8.0 proves it. Fallback: SDK 57.

## Building on Windows

- JDK **17**, NDK 27.1.12297006, build-tools 37.0.0, CMake **3.31.6** (the default one brings a Ninja without
  long paths: docs.expo.dev/troubleshooting/windows-long-paths).
- Built from `C:\dev\planner-mobile` (a git worktree): the main checkout's path is almost 80 characters.
- One processor at a time (arm64 for the phone, x86_64 for the emulator) and a limited Gradle. Docker, the
  emulator and a build never run together (16 GB of RAM).
- `android/` is generated (`expo prebuild`) and not committed.
- `adb reverse` carries `localhost` ports 8081 (Metro), 3000 (API) and 8080 (PowerSync) over the cable, so the
  development app uses the same addresses as the desktop's.

## Reminders

**Phone:** `expo-notifications` gives Google's own token (never Expo's push service). The permission is asked
after signing in, with a line that says why. Two channels: "Reminders" and "Morning summary". Tapping one opens
the task; the summary opens Todo.

**On the phone** (`apps/mobile/src/notifications`, rules in `reminder-notice.ts` and `push-view.ts` of `packages/app`):
- **Asking** (`notifications/ask.tsx`): one cover after the welcome, or on opening for someone already signed in. Once per
  account on this phone, whatever the answer; from then on it's in Settings.
- **Settings → Reminders** (`notifications/settings.tsx`) says what Android holds back, with a button to its page.
- **A tap** (`open.ts`) waits for the database and for the account's screens to leave, then opens over whatever is
  open, once. Without an account it only opens the app. The summary goes over a half-written form, and otherwise closes what's over Todo.
- **`expo-notifications` draws them** on their channel, with its sound, and with `data.tag` as their tag, so the same one
  is never there twice. Not with the app in front: it skips messages with only data, and the app draws those (`in-front.ts`).
- **Tidying up** (`tidy.ts`): the tag is core's key for the reminder, readable, and says what each one is about. It leaves when its task is done, cancelled, moved or gone, or ran out of time; the summary, the
  next day. A task that isn't here may not have come down yet: its reminder waits until the phone is in step.

**Server** (built 2026-12-27; the scheduler and the rules don't change; requests and fields in `apps/server/README.md`):
- `devices` takes `android` rows with a push token; `PUT /api/devices/push` registers the token and the time zone
  when the app opens and when either changes. A token is never in two sessions; `null` removes it (permission denied).
- `src/push.ts` sends through FCM (HTTP v1), high priority, expiring at the task's moment (5 minutes for the
  summary). A dead token is removed. A failure at Google never delays the desktop's reminders.
- The message also carries the task's **day**: an untouched routine task isn't stored, so its id isn't enough.
- Google's credential comes from the environment; without it the server runs, just with no push.

**Messages with only data** (decided 2026-12-28). Google keeps just the last notification waiting for a phone without
signal ([always collapsible](https://firebase.google.com/docs/cloud-messaging/customize-messages/collapsible-message-types)),
and all the messages with only data, up to 100. Measured on the emulator, three sent in airplane mode: **1 of 3** arrived as
notifications, **3 of 3** as data. So the server sends no `notification`, only `title`, `message`, `channelId` and `tag`
in `data`, and expo-notifications draws it in native code, without waiting for JavaScript (which since 0.2.0 also starts,
for about a second, because of the "Done" button).
- **expo no longer documents it**, though its code keeps it on purpose (`ExpoHandlingDelegate`, 58.1.12). After every
  upgrade of expo-notifications, check that a reminder shows with the app closed.
- **It needs the phone to start our process.** So did the other format, except when Google Play services draws it
  (`proxy`), which data can't have.
- **The text has no "in 10m" or "tomorrow"** on the phone (core's `phoneReminderText`): it may be read later.
- `android_v2`, Google's new format, is also not collapsible by default, but it's a preview. Look again when it isn't.

**Measured on the OPPO** (2026-12-28, production, mobile data, battery saver on): with the app swiped away and the screen off,
also in deep sleep, reminders arrive the second they're due. ColorOS starts our process for them, so data-only stays, and
`proxy` isn't needed. Not measured yet: a whole night, and "super power saving".

**To measure it again:** airplane mode on, wait 30 s, `pnpm --filter server push:try --username <name> --count 3`, wait 20 s,
airplane mode off, and count a minute after the first. With `--minutes 1` and four minutes offline, none should arrive.

### Firebase, once (the user does this)

Checked in Google's documentation, 2026-12-27. Free: the Spark plan includes Cloud Messaging and asks for no card.

1. **Project:** [console.firebase.google.com](https://console.firebase.google.com/) → create a project, for example
   "NeoPlanner". Google Analytics is optional: leave it off.
2. **The two apps:** in the project's overview, **Add app** → Android → package name `com.neo.planner` → Register.
   Again with `com.neo.planner.dev`. The name must be exact and can't be changed later.
3. **`google-services.json`:** Project settings → General → Your apps → download it, after adding both apps (one file
   serves both). It goes in the app's build, not in the server. Not a secret, but it stays out of the repo.
4. **Check FCM is on:** Project settings → Cloud Messaging → the Firebase Cloud Messaging API appears as enabled.
5. **An account that can only use messaging:** Google Cloud console, same project → IAM & Admin →
   [Service accounts](https://console.cloud.google.com/iam-admin/serviceaccounts) → create `planner-push` with the role
   **Firebase Cloud Messaging API Admin** and no other. Not the key Firebase offers under "Service accounts": that
   account can do much more.
6. **Its key:** open that account → Keys → Add key → Create new key → JSON. It downloads once. **This one is a
   secret:** never in the repo, a chat or an email.
7. **To the server:** turn it into one line, in PowerShell:
   `[Convert]::ToBase64String([IO.File]::ReadAllBytes("C:\path\to\key.json")) | Set-Clipboard`
   and paste it as `FCM_SERVICE_ACCOUNT` (Dokploy → Environment; `apps/server/.env` locally). When it starts, the server's
   log says "Phone reminders on". Then delete the downloaded file: a new key can be made at any time.

If the key leaks: Keys → delete it, make another and change the variable.

### "Done" on the notification

The server puts `categoryId: "reminder"` on reminders, not on the summary; the app registers that category's button each time it opens
(`offerDone`), so after an update it shows from the first opening on. A press never opens the app. Which presses count is
`notifications/done.ts` (loaded by `index.ts`, before any screen, and kept tiny), what one does is `tick.ts`, and which
task it ticks is `tickReminder` (`reminder-done.ts` in `packages/app`).
- **It ticks the task as done now**, also when its time ran out; of a count, the next copy; an untouched routine task is saved
  by it. Done, cancelled or deleted: nothing changes, and the notification leaves.
- **The notification leaves once it's saved.** Without a connection it's sent the next time the app opens.
- **A task this phone doesn't have yet** is looked for, up to 8 s. If it doesn't come: "Not ticked: it hasn't reached this phone yet. Tap to open it."
- If the PC changed the task and the phone hasn't heard, the press wins (the latest action).
- Measured on the emulator, from the press to our server: about 2 s with the app closed, under 1 s with it open or behind.
- **To test it with the app closed you need a release build:** a development one can't load its code from Metro then.

## Installing and updating

- `pnpm --filter mobile release` builds the signed APK and installs it over the old one by USB; data stays. The version is
  the one in `apps/mobile/package.json`. It remakes `android/` for the real app: before building "NeoPlanner Dev" again,
  `npx expo prebuild --platform android --clean`.
- The signing key lives in `C:\Users\Neo\.neoplanner\`, its place and password (`NEOPLANNER_STORE_FILE`,
  `NEOPLANNER_STORE_PASSWORD`) in the user's own `~/.gradle/gradle.properties`, and a copy
  outside the PC. Without it the app can't be updated, only uninstalled. Never in the repo, which is public;
  neither is `google-services.json`.

## Steps

| # | What | Done when |
|---|---|---|
| 8.0 ✅ | Tools, a minimal app, PowerSync open, the theme and basic pieces | A row survives killing the app, on the emulator and the phone |
| 8.1 ✅ | `packages/app`, used by the desktop | Types and tests pass; the desktop works the same |
| 8.2 ✅ | Todo: list, ticking, days, filter, quick-add | All of it works in airplane mode and survives a restart |
| 8.3 ✅ | Task panel, form, move, tags, undo | Every action of the desktop's panel, except the "Later" rows |
| 8.4 ✅ | Account and sync against a local server | The two-device cases pass: offline, conflict, refused, ended session, half a sign-out |
| 8.5 ← now | The signed app ✅, then the real account | A week of use with nothing lost or duplicated |
| 8.6 ✅ | Reminders by FCM | One arrives with the screen locked, the app closed and on mobile data; none for a ticked task; never twice, unless it's changed to a later time |
| 8.7 | The tab bar, Calendar, routines, protocols, the tag manager and "Done" on the notification (0.2.0; moved ahead of 8.5's week: the author wants the phone on a par with the PC) | Everything the desktop does can be done on the phone; tried on the emulator, then on the phone |

## Risks and edge cases

How a person uses the phone (taps, keyboard, calls, midnight, lost phone…): [EDGE-CASES-MOBILE.md](EDGE-CASES-MOBILE.md). Its "Code" rows are approved, except P60, P61, P111 and P112, which come after the
first version; "Decide" rows aren't.

| Case | Answer |
|---|---|
| ColorOS closes apps and holds back notifications | They're drawn inside our process, so the phone must let it start ("Messages with only data", above). On OPPO, realme and OnePlus, Settings explains it and opens the app's page (Battery usage). No "ignore battery optimizations" permission: Google doesn't accept it for apps that can use FCM. Measured on 2026-12-28: they arrive on time without changing any battery setting |
| "Force stop" in Android's settings | No notifications until the app is opened again. Can't be fixed; said in the app |
| Ticked, and the app closed at once | Saved, but it may upload on the next opening; its reminder could still arrive. If it happens often, upload in the background |
| Android's backup restores an old database (EDGE-CASES C7–C9) | Backup off for this app |
| Uninstalled or lost without an account | That data is gone, as on the PC (L5). Settings says so |
| **An error nobody catches** makes React Native empty its queue (`RuntimeScheduler_Modern::handleTaskError`), with the database's answers in it: every later write waits forever ("connecting" for good) | Tried on 2026-12-27. The installed app closes and starts again with everything saved; only the development app stays hung: close it. In tests, never throw from the debugger while queries run |
| Killed during the first upload or a sign-out | The desktop's steps, which already continue where they were |
| Hours in the background | On return: the time, the day and the connection are refreshed |
| Travelling | A new time zone registers the device again |
| An older app and a newer server | The server ignores columns it doesn't know; migrations only add |
