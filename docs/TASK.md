# The Task

The **Task** is the basic unit of the whole planner. Everything the app shows — the todo list, the calendar, the history, routine stats — is made of tasks.

> Routines, routine entries and protocols are described in [SYSTEMS.md](SYSTEMS.md).

## What is a task?

**A task is a single action in real life that can be done or not done.**

"Go to the dentist", "finish the essay", "buy milk", "Gym on Monday 3rd" — all tasks. There are no separate "events", "appointments", "habits" or "chores". Those are just tasks with different fields filled in.

- **A task never repeats.** It's always one action at one point.
- **Repetition only exists inside routines.** A routine entry ("Gym, Mon/Wed/Fri 18:00") produces one task per occurrence — see [SYSTEMS.md](SYSTEMS.md).
- **Every task works the same way**, whether you created it yourself or a routine produced it: same fields, same states, same rules, on every platform.

## Where tasks come from

| Origin | Example | Belongs to a routine? |
|---|---|---|
| **One-off** — you create it | "Dentist Thu 15:00", "Buy milk" | **No, never** |
| **Routine copy** — produced by a routine entry | "Gym — Mon 3 Nov 18:00" | Yes, through its entry |

## Fields

| Field | Required | Type | Meaning |
|---|---|---|---|
| `title` | **yes** | text | What to do. The only thing you must write |
| `notes` | no | text | Extra details |
| `tags` | no | list of tags | Labels for grouping/filtering. **Several** allowed |
| `duration` | no | minutes | How long it takes (5 min, 1 h, …) |
| `start_date` | no | date | The day it's on / when its range opens |
| `start_time` | no | time | When it happens → makes it **timed** |
| `due_date` | no | date | Last day it can be done |
| `due_time` | no | time | Time it must be done by |
| `protocol` | no | protocol | Steps to follow — **one or none** |
| `done_at` | no | moment | **When it was really done.** Set when ticked; editable |
| `logged_at` | no | moment | When it was ticked in the app. Automatic |
| `cancelled_at` | no | moment | When you cancelled it |
| `let_go_at` | no | moment | When you let a missed task go (see "Missed tasks") |
| `state_at` | no | moment | When its state last changed: tick, untick, cancel, uncancel, or a new done time. Automatic. Settles sync conflicts (see "On two devices") — phase 7 |
| `remind_start` | no | default / off / minutes | Reminder before the start. Empty = the default from Settings (see "Reminders") — phase 7 |
| `remind_due` | no | default / off / minutes | Reminder before the deadline. Empty = the default from Settings — phase 7 |

**Only for routine copies:**

| Field | Meaning |
|---|---|
| `routine_entry` | The entry that produced it |
| `occurrence_date` | The day the entry originally placed it on |
| `occurrence_slot` | Which copy of that day (1st time, 2nd time… or 1st of 4 for a count) |

A routine copy takes its title, notes, tags, duration, protocol and times from its entry. You can change any of them on a single copy (e.g. add a note to one gym session, or move one class).

Dates and times are **local** (what your clock shows). `done_at`, `logged_at` and `cancelled_at` are exact moments.

### Start vs due — not the same thing
- **Start** = when it happens. *Dentist at 15:00.*
- **Due** = the latest moment it can be done. *Essay by Friday 23:59.*

A task can have one, both, or neither.
- Due before start → allowed, with a warning.
- Due already in the past → allowed, no warning. The task is simply **missed** from the start, and you can still tick it (for things you forgot to log).

### Duration
How much time the task takes. Used to:
- size the task's block in the Calendar
- decide when a timed task's time runs out (end of its block)
- show the day's planned time in the Todo list
- later: suggest free slots for undated tasks

## Kinds of task (by time)

The kind is **never stored** — it comes from which fields are filled.

| Kind | Rule | Example |
|---|---|---|
| **Anytime** | no date at all | "Buy milk" |
| **Floating** | has a date, no start time — done *sometime* that day / range | "Reply to email today", "Call mom this week" |
| **Timed** | has a start time | "Dentist Thu 15:00, 1 h" |

### Floating tasks
A floating task belongs to a day (or a range of days) but not to a time — quick things, or things that just happen during the day.

- Can have a **due time** ("today, by 18:00")
- Can have a **duration** (counts toward the day's total)
- A **multi-day** floating task (`start_date` Mon, `due_date` Sun) shows **every day** of its range with a "by Sun" label until it's done
- Adding a start time makes it timed; removing it makes it floating again
- Time windows ("between 14:00 and 18:00") — **not for now**

## States

Every task is in exactly one of four states. The state is **worked out** from the task's fields and the current time — never set by hand, except by ticking or cancelling.

| State | When |
|---|---|
| **not done** | Not done, not cancelled, and its time hasn't run out (or it has no time limit) |
| **done** | It has a `done_at` |
| **missed** | Not done, not cancelled, and its time has run out |
| **cancelled** | It has a `cancelled_at` — it won't happen, and it's not your fault |

```
not done ──tick──────────▶ done
   │  │                     ▲  │
   │  └──cancel──▶ cancelled   │ untick
   │                │          ▼
time runs out    uncancel   (back to not done / missed)
   ▼                │
 missed ──tick──────┘──▶ done
```

- **Missed is just a fact**, not a to-do: it wasn't done in time. A missed class stays missed. Which missed tasks keep reminding you is in "Missed tasks" below.
- **A missed task can still be ticked** — "I did it but forgot to log it" or "I did it late". Set `done_at` to when it really happened.
- **Cancelled** is your decision ("holiday — no class", "dentist cancelled"). It never counts for or against you, and it stays in the history.
- **Done and cancelled exclude each other.** To cancel a done task, untick it first.
- Untick / uncancel return the task to whatever its time says: not done or missed.
- There is **no "late" state.** History can show "done 09:12 · due 09:00" as information only.

### When the time runs out
The first rule that applies:

| # | If the task has… | Its time runs out at… | Example |
|---|---|---|---|
| 1 | a due date (± due time) | its due moment — or the end of the due day if there's no time | Essay due Fri 23:59 · Exercise due 09:00 |
| 2 | a start time and a duration | the end of its block | Class 09:00 + 2 h → 11:00 |
| 3 | only a start date (± start time) | the end of that day | "Reply to email today" → midnight |
| 4 | no date at all | never | "Buy milk" |

### Missed tasks — which ones follow you
There are two kinds of missed, and only one of them is still something you owe:

| Kind | Example | Once missed |
|---|---|---|
| **Happens at a time**: a start time and no deadline | Dentist 15:00, a meeting, a class | Just a fact. It stays on **its own day** (greyed), like a missed routine task. It doesn't follow you. |
| **Something you owe**: it has a deadline, or it's "sometime that day" | Homework due Fri, "reply to the email today" | It **follows you**: it shows in today's **Missed** list until you tick it, cancel it, delete it or let it go. |

- Routine tasks never follow you: a missed routine task stays on its day.
- **Let it go** (in the Missed list and the task panel): the task stays **missed**, in its day's history (not done, not cancelled, not deleted), but leaves the Missed list. It sets `let_go_at`; the toast offers Undo.
- Giving it a new date or time (moving or editing it) clears `let_go_at`: it's a new chance, so if it's missed again it follows you again.
- Only a task in the Missed list can be let go.

## Ticking (done)

- Ticking sets `done_at` (defaults to now, editable) and `logged_at` (automatic).
- **After its time ran out**, ticking offers quick options:
  ```
  ☑ Exercise (due 09:00)
     → Done now (09:40)
     → Done on time (09:00)
     → Pick a time…
  ```
- Ticking a task from a past day is allowed — it stays on **its** day, `done_at` says when it really happened.
- Unticking clears `done_at` / `logged_at`.
- **History** = done tasks by the day of their `done_at`.

## Moving & cancelling

- **Moving** = changing a task's date/time. No new state. For a routine copy, it keeps its `occurrence_date`, so the calendar can show "moved from Mon". A moved task's time runs out by its **new** date/time.
- **Cancelling** = setting `cancelled_at`. The task stays visible (struck through) and in history. Uncancel to undo.

## Reminders (phase 7)

A reminder is a notification **before a moment of a task**: its start, or its deadline. The server sends it to every device of your account that's connected at that minute (PLAN.md §7a). A device that isn't connected gets nothing, and nothing is sent later; the phone's push may still arrive up to the task's own moment (MOBILE.md).

### Which tasks remind you

| The task has | Reminder | Default (Settings) |
|---|---|---|
| A start time (timed) | Before the start | **10 min** |
| A deadline with a time ("by Fri 23:59", "by 12:00") | Before the deadline | **30 min** |
| Both | Both, each at its own moment (a timed task due on a later day: the start on its first day, the deadline on its due day) | |
| A deadline with no time, a floating task without a deadline, an anytime task, a count with no "all by" time | **No reminder** — only in the morning summary | |

- **Never** for a task that's done, cancelled or missed when the moment comes. Missed is a fact; the app doesn't chase you.
- **Every task gets the default** without doing anything. A task can change it: *default*, *off*, or *N minutes before* (0 = at the moment itself). Changing the default in Settings changes every task left on *default*; tasks you set yourself keep their value.
- **Routine entries** have the same two settings, and their tasks inherit them ("Calculus: 30 min before" for every class). A single routine task can still be changed, like any field (that saves it).
- **Copies of one entry at the same moment** (a count with an "all by" time: "Water ×4 by 20:00") send **one** reminder: "Water 1/4 · by 20:00".
- **Made too late for its reminder** (a task at 16:00 created at 15:55 with a 10-minute reminder): the reminder goes out at once. A moment already past sends nothing.
- **Moving a task** moves its reminder: the new moment gets a new reminder, even if the old one was already sent.
- **Changing a reminder already sent** (rule for every device, PC and phone; decided 2026-12-28): if its new time is **later** than when it last went out, it goes out again ("1 day before" arrived, you change it to "10 min before" → you're reminded again 10 min before). If its new time is earlier, it doesn't: the one you got was already closer to the moment. The same when the default in Settings changes. The morning summary stays at one a day.
- **The morning summary** (Settings: on by default, at **08:00**): one notification for the day — how many tasks, the first timed one, the deadlines due today ("Today: 6 tasks · first at 09:00 · 1 deadline"). Nothing to do that day → no summary.
- **On the desktop**, clicking a reminder opens the app on that task; clicking the summary opens Todo.
- Reminders use **your time zone setting** to turn "16:00" into a real moment, the same way "now" does.

### Decided while building the reminder rules (phase 7.1)

- **A task's own setting** is 0 to 10080 minutes (a week) before, or off. The server looks a week ahead for that reason.
- **A reminder goes out from its time until its moment**: a task created at 15:55 for 16:00 gets its 10-minute reminder at once; a moment already past sends nothing. A reminder at the moment itself (0 min) can still go out up to 5 minutes late. Each one is sent once (a key per task, moment and kind; for copies of one entry, per entry), and again only if it's changed to a later time.
- **The text**: on a phone, which may show it later, only "Starts 18:00" or "Due Fri 18 Dec 17:00". On the desktop, "Gym" · "Starts 18:00 · in 10m"; "Essay" · "Due 23:59 · in 1h 30m"; grouped copies "Water 1/3" (cancelled copies don't count, as in Todo). Another day reads "tomorrow 00:05" or "Fri 18 Dec 17:00".
- **The summary counts** today's open tasks in Scheduled and During the day, copies of one entry once ("Water ×4" is one); anytime tasks and the Missed list aren't counted. "First at" is the first timed task still ahead. **Deadlines** are the calendar's flags: open tasks due today that started earlier or have no start ("Vitamins, by 12:00" isn't one). It goes out at its time, up to 5 minutes late; a device that isn't connected then doesn't get it.

## On two devices (phase 7)

With sync on, two devices can change the same task before they've seen each other's change (one of them offline). The rules:

- **Different fields** (the title on the PC, the notes on the phone): both changes are kept.
- **The same field** (the time on both): the change that reaches the server last wins.
- **Deleted on one, edited on the other**: the delete wins.
- **The state is one block, and the latest action wins** (decided 2026-12-16): `done_at`, `logged_at`, `cancelled_at` and `state_at` go together, and the block with the newer `state_at` wins — whichever reaches the server first.

```
09:00  phone (offline)   cancels "Gym"          state_at 09:00
10:00  PC (online)       ticks "Gym"            state_at 10:00  → server: done
12:00  phone reconnects, uploads its cancel     09:00 is older  → stays done;
                                                 the phone turns to done when it syncs
```

The other way round (ticked by mistake at 09:00, cancelled at 10:00) ends cancelled: the latest decision counts. A task is never left both done and cancelled.

- `state_at` is the device's clock at the moment of the action, compared as UTC. A device whose clock is badly off can win when it shouldn't; accepted for one person's own devices.
- PowerSync's queue holds only the columns that changed (an untick in the same minute has no `state_at`), so the connector adds the missing ones from the row as it is when it uploads. Changes queued before there was an account too.
- Editing the done time ("Pick a time…") counts as an action too, so it sets `state_at`.
- Existing tasks get `state_at` from `logged_at` or `cancelled_at` before the first upload.

## Tags
- A tag has a `name` and a `color`.
- A task can have **zero, one or many** tags.
- Created on the fly: type a new name in the task form and it's made.
- Used to filter the Todo list and color/filter the Calendar.

## Rules / validation
- `title` must not be empty (trimmed), and has up to 200 characters: a longer one (a message pasted) keeps its
  beginning, up to a whole word, and the rest goes to the top of the notes. A longer title from before stays until it's changed.
- `duration`, if set, must be > 0.
- A time (start or due) always goes with its date.
- `due_date` before `start_date` → allowed, with a warning.
- A task can't be both done and cancelled.
- A one-off task never has a routine entry.
- Deleting a task removes it from views; for a routine copy, deleting = cancelling (the entry would just produce it again otherwise).

## Examples

```jsonc
// Anytime
{ "title": "Buy milk", "tags": ["home"] }

// Floating, sometime today
{ "title": "Reply to email", "start_date": "2026-11-06", "duration": 5 }

// Floating over a week
{ "title": "Call mom", "start_date": "2026-11-09", "due_date": "2026-11-15" }

// Deadline
{ "title": "Finish essay", "due_date": "2026-11-13", "due_time": "23:59", "tags": ["uni"] }

// Appointment
{ "title": "Dentist", "start_date": "2026-11-12", "start_time": "15:00", "duration": 60 }

// Forgot to log it — created already missed, then ticked
{ "title": "Pay phone bill", "due_date": "2026-11-01", "done_at": "2026-11-01T19:30" }

// A routine copy (produced by the entry "Calculus (Mon)")
{
  "title": "Calculus (Mon)",
  "routine_entry": "Calculus (Mon)",
  "occurrence_date": "2026-11-09", "occurrence_slot": 1,
  "start_date": "2026-11-09", "start_time": "09:00", "duration": 120
}

// A cancelled routine copy (holiday)
{ "title": "Calculus (Mon)", "routine_entry": "Calculus (Mon)", "occurrence_date": "2026-12-08", "cancelled_at": "2026-12-01T10:00" }
```

## Decided while building the rules (phase 1)

Details these docs didn't settle, as `packages/core` implements them:

- **Missed starts the minute after** the time runs out: due 09:00 → still in time at 09:00, missed at 09:01. "End of day" = 23:59, so a date-only task is missed from 00:00 the next day.
- **"Done on time"** = the due moment; with no due date, the start of a timed task; otherwise the end of its day.
- **A routine copy always stays on a day.** It can be moved to another day or time, but not to "anytime".
- **Which days a task shows on in Todo:**
  - timed → its start date;
  - floating → every day from its start to its due date (only a start: that day; only a due date: from today until the due date), until it's done or cancelled, then only on the day that happened (kept inside its range);
  - anytime → today while open; once done or cancelled, the day that happened.
- **The Missed section only exists on today** and only holds **one-off** tasks that follow you (see "Missed tasks"). On past days, a missed task shows in its normal section, greyed (history).
- **Day total** counts the day's timed and floating tasks, done ones included (it's the planned time). "+N untimed" = dated tasks with no duration.
- **"Water 2/4"**: a cancelled copy doesn't count, so 1 done + 1 cancelled of 4 reads 1/3. Ticking the row ticks the first open copy.
- **Tags** match by name ignoring case and extra spaces: typing "uni" reuses "Uni".

## Decided while building the data layer (phase 2)

- **Moving to a day (and time):** the start goes to the new day/time and a due date **moves along by the same number of days**, keeping its time — "08:00, due 09:00" moved to tomorrow is still due an hour after it starts. No time → it floats on that day. A task with only a due date moves its due date. An anytime task gets the day.
- **Durations** are typed as `20m`, `1h`, `1h 30m`, `1.5h` or a plain number of minutes, and shown the same way.
- **A one-off task's color** is its first tag's color; with no tags it's grey (stone). New tags get the next color in turn.
- **Deleting a one-off is real, with a short undo.** The task is removed from the database at once; the "Task deleted" toast offers Undo for 6 seconds (the timer pauses while the pointer is over the toasts). Undo puts the exact same task back: same id, fields, tags, done/cancelled state and place in the list. Once the toast is gone (or the app closes), it's gone for good: there is no trash.
- **The time zone setting isn't saved yet**: it starts from the computer's zone at each launch (settings join the database later). The other preferences (calendar "Opens at", Done/Cancelled lists start open) are kept on this computer until then. **Phase 7:** settings move to a synced `settings` table, since the server needs the time zone to time reminders (PLAN.md §7).
- **Settings in the database (phase 7.2, data side built 2026-12-26):** the time zone, the two reminder defaults and the morning summary live in one synced row. **Only what you set is stored**; anything never set takes its default, and a time zone never set follows the computer. So a new device, or a PC used without an account, never overwrites the account's choices with defaults: when its data reaches the account, the settings it set by hand are added and the rest of the account's stay (EDGE-CASES M2). The calendar's "Opens at" and the Done/Cancelled toggles stay on each computer: they're about the screen, not the account.

## Decided while building the Todo view (phase 3)

- **Quick-add on another day:** looking at a later day, quick-add puts the task on that day (floating). On today or a past day it makes an anytime task, which shows today.
- **Tag filter:** one chip per tag on the day; picking one shows only tasks with that tag, in every section, and the day total follows. A task quick-added while the filter is on gets that tag, so it doesn't vanish from view.
- **History = past days.** Click the date to jump to any day. A done task's panel shows when it was done (editable) and, when different, when it was ticked.

## Decided while building tags

- **Tags are their own records** (id, name, color); a task keeps a list of tag ids. Renaming or recoloring a tag changes it on every task.
- **The tag box searches as you type:** exact name first, then names that start with the text, then names that contain it. The first match is highlighted, so Enter takes it; ↑ / ↓ pick another. When no tag has exactly that name, the list ends with "Create “name”". **A tag is only added with Enter (or a click on the list)**: leaving the box with text in it adds nothing (phase 6).
- **A new tag is made when the task is saved**, in the same write: if the task is refused, no tag is created. Cancelling the dialog makes nothing. In the task panel there's no Save button, so a pick (or a new name) is saved at once.
- **Settings → Tags** lists every tag with how many tasks (open or closed) and routine entries have it. Rename in place; a name another tag already has offers to **merge** the two (every task and routine entry gets the other tag, in the same place in its list, never twice; can't be undone, so it asks first). **Deleting a tag** asks first ("It comes off the 3 tasks that have it; the tasks themselves stay"), then takes it off every task and routine entry; they stay. The toast still offers Undo, which puts the same tag back on the same tasks and entries in the same place (the first tag decides a task's color).
- **Merging and deleting reach the routines** (0.3.1, Android 0.2.2): in every version of an entry, past ones too, so untouched past tasks match the saved ones and the coming ones carry the new tag. It starts no new version. As it changes entries, it needs a connection when signed in ([SYSTEMS.md](SYSTEMS.md) "With sync on"); making, renaming and recoloring a tag never do.
- **No filter by routine.** A routine's tags are copied onto every task it makes, so the tag filter covers routines.

## Decided while building the Calendar (phase 4)

- **Only dated tasks are on the calendar.** Anytime tasks (no date) live in Todo.
- **Blocks** are timed tasks, on their start day, from the start time for their duration. A timed task with no end is drawn as a **marker** (a thin line at its start time with a small label), not a block with a made-up length. A block stops at midnight (crossing midnight isn't supported). **Overlapping tasks nest, like Google Calendar** (phase 6, after stacked cards and a shared block were tried and dropped): a task that starts inside a longer one sits on top of it, shifted right, so the long one keeps its title and left edge and every task keeps its own look ("check food 12:00" and "eat 13:00" on "Recuperación 12:00–14:00"). Tasks that start within 20 minutes of each other **and are about as long** (at least half) go side by side; a short one starting with a long one nests on it. Cancelled tasks take no room: they're laid out among themselves, behind live tasks. **A crowded day gets wider** (phase 6): when a nested or side-by-side task would be under half a normal day's width, its day grows until it isn't (at most twice as wide) and the other days of the week give up the room, so three tasks at 12:00 can all be read.
- **The form sets a timed task's length as an end time.** With a start time, the form shows *Start time* and *End time* (the length is shown under it); without a start time it shows *Duration* (planned time, e.g. "Read, 30 min"). The task still stores a duration. Changing the start time moves the end along; removing the start time turns the length back into a duration. The end must be after the start, on the same day.
- **"Due" is called "Deadline" in the app**: the latest it can be done, never the end of the block. It sits behind "+ Add a deadline" in the form.
- **One task, no types — in the form too.** Fields show up as they become relevant (a start time once there's a day, an end once there's a time), and a summary line says what the task will do and when it turns missed ("Thu 12 Nov, 07:00–10:00 · missed after 10:00"), with any warning under it.
- **A deadline inside the block** (start 07:00, end 10:00, deadline 09:30) is allowed, with a warning: "The deadline (09:30) is before the block ends (10:00)." The task is missed from 09:31, even while its block is still running.
- **A timed task due on a later day** (start Mon 08:30, deadline Fri) is its block on Monday, then "during the day" on Tue–Thu ("since Mon · by Fri"), in Todo and Calendar, until it's done; on Friday it's the deadline (in Todo: during the day). Done on Wednesday → it shows on Wednesday (the block stays on Monday's calendar). Its block counts toward the planned time on Monday only.
- **Deadlines** are tasks due that day, as a flag chip in the all-day row with the due time: a due date on its own, or the last day of a span. A task due the same day it starts isn't a flag: a timed one is just its block, a floating one is "during the day, by 12:00" (so daily routine tasks like "Vitamins, by 12:00" don't fill the row with flags).
- **During the day** = floating tasks that show that day, the same days as in Todo (a range shows every day until it's done). On its due day the task shows as the deadline instead, never twice. The all-day row lists 3, then "+N more".
- **The hours**: the week always shows the whole day, 00:00–24:00, and scrolls, with room under 24:00 so a task at 23:59 is never cut off. It opens with the hour from Settings → Calendar → "Opens at" at the top (07:00 by default).
- **The calendar is for looking.** Clicking the grid makes nothing, unless **Add mode** is on (phase 6; a button in the week's header, off each time you open the calendar, Esc leaves it). In Add mode, clicking empty space in a day column opens a new task at that half hour, 1 hour long, and a "+" in each day's all-day cell makes a task on that day with no time. There's no separate "New task" button in the calendar. The form is the full task form. With a tag filter on, the new task starts with that tag.
- **Month view** (phase 6) fills the window: the weeks share its height and each day shows as many lines as fit, most useful first: deadlines, then your one-off tasks (timed by time, then the rest), then **routine tasks as one line per routine** ("Morning routine 2/5", cancelled ones don't count; a routine with a single task that day shows the task itself). Then "+N more", which lists the whole day, one task per line. Importance isn't a field: one-offs and deadlines are what you plan around, routines are habits you already know are there.
- **Clicking a task** opens the same panel as in Todo (tick, move, edit). Clicking anywhere outside the panel closes it (in Todo too); clicking another task switches it to that task. Month view: clicking a day opens its week.
- **Tag filter** works like Todo's, with its own selection.
- Routine tasks join the calendar in phase 5.
- **On the phone** (2026-12-28) there are three views on the same chosen day: **Day** (its hours), **Agenda** (the coming days, up to 365) and **Month**. No Add mode: touching an empty hour shows the slot, and touching that opens a new task there, 1 hour long (it ends with the day). Turning days keeps the hours where they were. "Opens at" is the phone's own.
- **The agenda** lists a task of several days once: on the day it starts, today, and its deadline, never on each day between. A routine's untimed tasks are one line, "Morning routine 2/5".
- **In a month's day, routines without a time go last**, after what has an hour, on both apps (2026-12-28).

## Not part of a task (for now)
Priority, subtasks, several reminders for one moment ("1 day and 10 min before"), time windows for floating tasks, crossing midnight.
