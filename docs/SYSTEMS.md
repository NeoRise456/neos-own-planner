# Systems — Routines, Routine Entries & Protocols

Tasks are the only thing that gets done (see [TASK.md](TASK.md)). Systems give tasks **repetition** and **context**:

- a **Routine** — a group of repeating things, with a purpose and a fixed period
- a **Routine entry** — a recipe inside a routine that produces tasks on a schedule
- a **Protocol** — a list of steps for doing a task

```
Routine "Exercise plan"   Sep 1 → Nov 30   (end required)
  │  purpose: "get stronger and have more energy"
  │
  ├─ Entry "Gym"        weekly Mon/Wed/Fri 18:00, 1 h, protocol "Gym warm-up"
  │     └─▶ tasks: Gym Mon 3 · Gym Wed 5 · Gym Fri 7 · …
  │
  └─ Entry "Water"      daily, 4 times
        └─▶ tasks: Water ×4 every day
```

**The only way for something to repeat is a routine.** Anything else is a one-off task.

---

## Routine

**A routine is a container of routine entries with a purpose and a fixed period.** "Exercise plan", "Morning routine", "Uni — Term 1".

### Fields

| Field | Required | Meaning |
|---|---|---|
| `title` | yes | Name of the routine |
| `purpose` | no | Text: the *why*. "Get stronger and have more energy" |
| `start_date` | yes | When it starts |
| `end_date` | **yes** | When it ends. **Every routine ends** — life changes too much to keep one forever |
| `entries` | no | Its routine entries. A draft can be empty; publishing needs at least one |
| `cloned_from` | no | The routine it was duplicated from |
| `lineage` | yes | Shared by a routine and all its copies, so they can be seen together |
| `published_at` | no | When it was published. Empty = **draft** |

A routine contains **only entries** — never one-off tasks.

### Status
| Status | When |
|---|---|
| **draft** | not published yet: you're setting it up, **no tasks exist** |
| **upcoming** | published, today is before `start_date` |
| **active** | published, today is between `start_date` and `end_date` |
| **ended** | published, today is after `end_date` |

### Draft → publish
A new routine starts as a **draft**. You set it up — title, purpose, dates, entries — and nothing shows in Todo or Calendar yet. **Publishing** is the moment its history starts.

| | Draft | Published |
|---|---|---|
| Tasks in Todo / Calendar | none | yes, from the publish day on |
| Editing an entry | overwrites it — no history yet | the change applies **from today on** (see "Changing an entry") |
| Removing an entry | it's just deleted | its tasks stop from today on |
| Title, purpose | free | free |
| Start date | free | **locked** (it anchors "every N" and the history) |
| End date | free | the "Ending early / extending" rules |
| Delete | free | only while nothing in it is done — otherwise **End** it |

**Publishing:**
- needs a title, both dates, **at least one complete entry**, and an end date that hasn't passed;
- tasks start **from the publish day** — or the start date, if that's later. A routine starting Sep 1 published on Nov 11 does *not* fill Sep–Nov with missed tasks.

**Published by mistake?** While nothing in it is done, you can move it **back to draft** (its entries keep their latest version; tasks you had touched go away) or delete it. Once you've ticked something, that's real history: you can only end it.

### Ending early / extending
Change the `end_date`. The **End** button ends it **today**: everything done, missed or cancelled stays, and nothing appears after today. (A published routine that hasn't started yet can't be ended — move it back to draft or delete it.)
- **Moved earlier** → allowed only down to the day of the routine's **last done task**. A done task always stays inside its routine's period, so nothing you did is ever lost or turned into something else. Tasks after the new end simply stop existing.
- **Moved later** → its entries keep producing tasks until the new end.

**Ending is not cancelling.**

| | Cancel a task | End the routine |
|---|---|---|
| Affects | **one** task | everything **after** the end date |
| The routine | keeps running | is over |
| What you see | that task struck through | after the end, those tasks simply don't exist |

Example — "Uni — Term 1" (Sep 8 → Jan 23), you drop the class and end it on **Nov 20**:

```
Sep 8 ─────────────────── Nov 20 │ Nov 21 ──────────── Jan 23
 ☑ done  ✗ missed  ⊘ cancelled   │   (nothing — routine is over)
 └── all stays exactly as it was ┘
```

- Before the end: done stays done, missed stays missed, cancelled stays cancelled.
- After the end: no tasks. Tasks you had touched there (moved, noted) go away too.
- Consistency counts only up to the end.

### Restarting — duplicate
To come back to something (e.g. exercise after a 2-month break), **duplicate the old routine** into a new one:
- the copy is a **draft**: adjust it, then publish
- copies the title, purpose and entries, with new dates
- sets `cloned_from` and keeps the same `lineage`
- entries keep pointing to the **same protocols**

Each period gets its own clean history ("Exercise — autumn" vs "Exercise — spring"); `lineage` lets you compare them. Every routine is its own separate thing — the copy is a new routine that only remembers which one it came from.

### Deleting a routine
- **Ending** is the normal way to stop a routine — it keeps everything.
- **Deleting** is for mistakes:
  - a **draft** can always be deleted — there's nothing to lose;
  - a **published** routine only while **nothing in it is done**. Its missed and cancelled tasks go too, so the app warns you first;
  - once something is done, it can't be deleted — **end** it instead. Nothing you did is ever lost.
- If a routine that others were duplicated from is deleted, the copies stay as they are and just lose the "came from" link.

### Tracking — consistency only
A routine tracks **how consistent you were**, worked out from its tasks:

```
Exercise plan — November
  23 / 28 done  ·  82%
  Gym             11/12
  Water           12/16   (count copies)
```

- **consistency = done ÷ (done + missed)**
- **cancelled** tasks don't count at all
- **not done** tasks (still in time, or in the future) don't count yet
- Nothing to log by hand — the purpose is just text, no goals or numbers (weight, grades…)

### Examples

| Routine | Period | Purpose | Entries |
|---|---|---|---|
| Uni — Term 1 | Sep 8 → Jan 23 | Pass the term | Calculus (Mon) 09:00 2 h · Calculus (Thu) 16:00 2 h · Physics (Tue) 11:00 2 h |
| Exercise plan | Sep 1 → Nov 30 | Get stronger, more energy | Morning exercise daily 08:00 due 09:00 · Gym Mon/Wed/Fri 18:00 1 h |
| Morning routine | Nov 1 → Jan 31 | Start the day ready | Shower daily · Vitamins daily by 12:00 · Water daily ×4 |

A uni term is just a routine whose period is the term. Next term → a new routine.

---

## Routine entry

**A routine entry is a recipe: what to do + when it repeats.** It's not a task itself — it produces one task per occurrence.

### Fields

**What** — copied into each task it produces:

| Field | Required | Meaning |
|---|---|---|
| `title` | yes | e.g. "Gym", "Calculus (Mon)" |
| `notes` | no | |
| `tags` | no | Several allowed |
| `duration` | no | Minutes |
| `protocol` | no | One or none |
| `remind_start` / `remind_due` | no | Reminder before each task's start / deadline: default (from Settings), off, or N minutes. Part of the version, like the rest (phase 7, TASK.md "Reminders") |

**When** — the repetition rule:

| Field | Meaning |
|---|---|
| `freq` | `daily` / `weekly` / `monthly` / `yearly` |
| `interval` | every N (days / weeks / months / years), **counted from the routine's start date**. Default 1 |
| `weekdays` | weekly: which days, **1 = Mon … 7 = Sun** |
| `month_day` / `nth_weekday` | monthly: "the 1st", or "last Friday" |
| `month` + `day` | yearly: e.g. 14 March |
| `times` **or** `count` | what each matching day gets (see below) |

**Times** — one or more fixed copies per day, each with:
- `start_time?` — when it happens (→ timed)
- `due_time?` — when it must be done by
- neither → a floating copy for that day

**Count** — N floating copies per day ("water 4 times"), with an optional shared `due_time`. "2/4" = 2 of the 4 copies done.

An entry uses `times` **or** `count`, never both.

### What one entry can and can't do

| ✅ One entry | Example |
|---|---|
| Several days, same time | Gym Mon/Wed/Fri at 18:00 |
| Several times, same days | Pills daily at 08:00 / 14:00 / 20:00 |
| A count per day | Water 4 times a day |
| Every N days/weeks, monthly, yearly | Every other day, rent on the 1st |

| ❌ Needs two entries | Why |
|---|---|
| Calculus Mon 09:00 **and** Thu 16:00 | Different times on different days → two entries in the same routine |

**Rule of thumb:** same times on every matching day → one entry. Different times per day → separate entries, grouped by the routine.

### How tasks are produced
**An entry is a blueprint — never a task itself.** Like a stamp: every time you look at a day, the app checks every entry and stamps that day where it fits.

| | Entry | Task |
|---|---|---|
| What it is | The rule: "on these days, do this" | One actual time you do it |
| Shows in Todo / Calendar | never | yes |
| Ticked / missed / cancelled | no | yes |
| Changing it | affects all its tasks from today on | affects only that task |

#### The 4 questions, for any day
A day gets an entry's tasks only if all four pass:

| # | Question | Example — "Gym" (Mon/Wed/Fri 18:00) on Wed 5 Nov |
|---|---|---|
| 1 | Is the routine **published** and **active** that day? | Exercise plan, Sep 1 → Nov 30 ✅ |
| 2 | Does **this version of the entry** apply that day? (changes apply from their date on) | no changes yet ✅ |
| 3 | Does the day **match the rule**? | weekly, Wed is one of its days ✅ |
| 4 | **How many** tasks does it get? | 1 time (18:00) → 1 task |

Tue 4 Nov fails question 3 → no Gym task. Dec 1 fails question 1 → no Gym task.

#### Question 3 — matching the rule
"Every N" counts from the **routine's start date**. Example routine starting Mon Sep 1:

| Rule | Matches |
|---|---|
| Daily | Sep 1, 2, 3, … |
| Every 2 days | Sep 1, 3, 5, … |
| Weekly Mon/Wed/Fri | Sep 1, 3, 5, 8, … |
| Every 2 weeks, Mon | Sep 1, 15, 29, … |
| Monthly, the 1st | Sep 1, Oct 1, Nov 1 |
| Monthly, last Friday | Sep 26, Oct 31, Nov 28 |
| Yearly, 14 March | 14 Mar |

**Edge rules**
- **"The 31st"** (or 29th/30th) in a month that doesn't have it → the **last day** of that month.
- **"29 Feb" yearly** in a non-leap year → **28 Feb**.

#### Question 4 — how many tasks
| The entry has | The day gets | Example |
|---|---|---|
| 1 time | 1 task | Gym 18:00 |
| several times | 1 task per time | Pills 08:00 / 14:00 / 20:00 → 3 tasks |
| a count | N floating tasks | Water ×4 → 4 tasks |
| no times | 1 floating task | Shower → 1 task "sometime today" |

#### What each task gets
```
ENTRY (blueprint)                      TASK for Wed 5 Nov
─────────────────                      ──────────────────
title     "Gym"              ───────▶  title            "Gym"
notes     "Leg day on Fri"   ───────▶  notes            "Leg day on Fri"
tags      health             ───────▶  tags             health
duration  60 min             ───────▶  duration         60 min
protocol  "Gym warm-up"      ───────▶  protocol         "Gym warm-up"
time      18:00              ───────▶  start            Wed 5 Nov 18:00
                                       occurrence_date  Wed 5 Nov   ← its original day
                                       occurrence_slot  1           ← 1st copy of the day
                                       state            not done
```

**Entry + occurrence date + slot = the task's identity.** "Gym, Wed 5 Nov, copy 1" can only ever exist once.

#### Saved or not
- **Looking** at a day produces its tasks fresh from the blueprints — nothing is stored in advance, no background jobs. That's how the calendar shows the whole routine period instantly, as far as you scroll.
- **Touching** a task (tick, cancel, move, edit) saves it. From then on, that saved version is shown instead of the fresh one.
- **Never touched** → never saved; once its time runs out it shows as **missed**.

```
Routine active? → Entry version applies? → Day matches rule? → N tasks
   → copy fields from the blueprint + date + time
   → already saved? show the saved one : show the fresh one
```

### Changing an entry mid-routine
In a **draft**, a change simply overwrites the entry. In a **published** routine, changes apply **from today on**. Past tasks keep what they were (time, duration, title…), so history stays true.
- e.g. Gym moves from 18:00 to 19:00 on Nov 10 → every Gym task from Nov 10 is at 19:00; before Nov 10 they stay at 18:00.
- Tasks after today that you already touched (moved, noted, cancelled) keep your changes.

### Removing an entry
In a **draft**, it's just deleted. In a **published** routine, its tasks stop from today on; past tasks stay as history.

### Rules / validation
- `title` required.
- `interval` ≥ 1.
- Weekly needs at least one weekday (1–7, no duplicates).
- `times` **or** `count`, not both. `count` ≥ 1.
- A time's `due_time` can't be before its `start_time` (no crossing midnight).

---

## Protocol

**A protocol is a list of steps — the way to do a task.** It's just there so you remember things. You read it and follow it yourself; the app doesn't run it, time it, or check steps off. **The task is what gets done.**

### Fields

| Field | Required | Meaning |
|---|---|---|
| `title` | yes | Name, e.g. "Shower" |
| `steps` | yes | Ordered list of strings |

- A step is **just a string**.
- **Shared**: one protocol can be used by several tasks and entries ("Morning shower" and "Shower after gym"). Editing it updates it everywhere.
- Used by one-off tasks and by routine entries (their tasks inherit it).
- Shown when you open a task.

### Status (worked out from the routines)
| Status | When |
|---|---|
| **active** | a **published** routine that hasn't ended (running or upcoming) uses it in an entry, as the entry is now |
| **past** | only **history** uses it: ended routines, removed entries, or an older version of an entry (it was swapped for another protocol) |
| **unused** | no published routine uses it |

- **Drafts and one-off tasks don't count.** A protocol used only by a draft stays unused; it turns active when that routine is published.
- It changes by itself: end the last routine using "Gym warm-up" → past; use it in a running routine again → active.

### Finding and reusing
- Search protocols by title or step text — **past ones included** — and pick one for an entry or a task. Using a past protocol in a running routine makes it active again.
- Lists show active first, then unused, then past.

### Deleting a protocol
- **Only an unused protocol can be deleted**, with a warning. Draft entries and one-off tasks that use it just lose it; nothing else changes.
- **Active** → it can't be deleted: remove it from those entries first.
- **Past** → it can't be deleted: it's part of those routines' history, and their tasks still show it. It just sits in the past list until you use it again.

### Example — Shower

1. Get the drier and clothes, go to the bathroom
2. Turn on the warm water, wait 2 min
3. Open the shower, make sure the temperature is right
4. Pick a playlist (≈ 4 songs) or a video if washing hair
5. Wet hair
6. Shampoo if needed
7. Rinse head again
8. Soap body, rinse body
9. Wash genitals, butt, ears and neck
10. Face cleanser for 2 min
11. Rinse full body again
12. Close the shower, apply leave-in conditioner
13. Dry body with the towel, then dry ears
14. Put on headphones, pick a 10 min video, dry hair
15. Get dressed
16. Dirty clothes in the bin, drier back in its place

---

## Decided while building the rules (phase 1)

Details this doc didn't settle, as `packages/core` implements them:

- **An entry added to a published routine applies from the day it's added** (or the routine's start, if that's later). It never fills the past with missed tasks. In a draft, every entry starts on the publish day.
- **Every 2 weeks** counts whole weeks (Mon–Sun) from the week the routine starts in, so a routine starting on a Wednesday still matches that week's Friday.
- **Monthly by weekday** = the 1st, 2nd, 3rd, 4th or last (e.g. "last Friday"). There's no "5th", since most months don't have one.
- **Removing an entry** keeps every done task, even one from the removal day on. Other touched tasks from then on go away. Nothing you did is lost, as with the end date.
- **"Water 2/4"**: a cancelled copy doesn't count (1 done + 1 cancelled of 4 = 1/3), the same way consistency ignores cancelled tasks.
- **Changing an entry twice on the same day** keeps only the last change for that day.
- **Duplicating** copies each entry as it is now (its latest version), starting at the new start date. Removed entries aren't copied.
- **Consistency** counts tasks by the day the entry placed them on, wherever you moved them. A task ticked early, before its day, already counts as done.
- **A protocol can have no steps** while you set it up (with a warning). An empty step isn't allowed.

## Decided while building routines and protocols (phase 5)

- **A routine has a color** (a tone or a custom hex). Its tasks, blocks and tiles light up in it; a one-off task keeps its first tag's color.
- **Routine tasks are produced for the days on screen** and saved on the first touch (tick, cancel, move, edit, tag): the saved one has the id derived from entry + day + slot, so it can only ever exist once.
- **Deleting a routine task cancels it** (it's history), and saves it.
- **Where the rules say saved tasks stop existing** (an earlier end date, End, a removed entry, back to draft, deleting the routine), they're deleted in the same write. Done ones never are, except by deleting a routine (only possible while nothing is done).
- **"Water 2/4"** shows as one row in Todo (and in the Calendar's during-the-day list); its check ticks the next open copy. Done copies also show in Done.
- **A routine task due the same day it starts** ("Vitamins, by 12:00") is "during the day", not a deadline flag on the calendar.
- **An entry's form** has: what (title), how often (daily / weekly / monthly by day or by "last Fri" / yearly, every N), each day gets (fixed times or a count), tags, notes, protocol, and a preview of the next three days it lands on.
- **Each fixed time has its own start, end and deadline**, like a one-off task: "Meds 08:00 → 08:15 and 18:00 → 19:00". The end is stored as that time's length (`SlotTime.duration`); a time with no start can still have a length ("sometime that day, 20m"). The deadline is optional and hidden behind "+ Add a deadline". A deadline inside its block gets the same warning as a task. Entries saved before this keep working: their one shared length applies to every time until the entry is next saved.
- **A count has one length for each copy** ("Water 4 times, 5m each") and an optional "all by".
- **Duplicating** suggests a start the day after the old one ends (or today, if later) and the same length; both can be changed.
- **A protocol's tile** lights up in the color of the first running routine that uses it.
- **One-off tasks can use a protocol** ("+ Add a protocol" in the task form). Opening a task shows its routine (name, purpose) and its protocol's steps.

## With sync on (phase 7)

**Routines and protocols are only edited online.** Tasks always work offline.

- **Signed in and not connected** (or connected but not caught up with the server yet), these are locked: creating, editing, publishing, ending, duplicating, deleting or moving the dates of a routine; adding, changing or removing an entry; creating, editing or deleting a protocol. The buttons stay visible but disabled, with one line: "Editing routines and protocols needs a connection."
- **Merging or deleting a tag** is locked the same way, whatever the tag: it changes the entries that have it, and offline this device may not know yet that another one put it on an entry. "Merging or deleting a tag needs a connection." (`tagCleanupIssue`, `useTagLock`).
- **Still free offline:** everything on tasks, routine tasks included — tick, untick, cancel, move, edit a single copy, delete. A routine task is a task, not the routine.
- **Without an account** nothing is locked: there's no other device to collide with.
- **Built (7.2):** the rule is core's `planEditIssue`; the routine and protocol repositories refuse to start a write while it applies (error code `locked`, the message above), so no screen can get round it. The screens disable their buttons with the same rule (`usePlanLock`, `packages/app/src/plan-lock.ts`). A session that ended counts as signed in and not connected.
- **Why:** an entry keeps all its versions in one value, and a protocol all its steps in one list. Two offline edits of the same one would make one of them vanish whole when they meet; with the lock, they can't happen. (Decided 2026-12-16.)
- **What syncs:** routines, entries and saved routine tasks. Untouched routine tasks are never stored, on any device or on the server: each one produces them from the entries, with the same ids (entry + day + slot), so the same occurrence is never two rows.

## Not included (on purpose)
- Repeating tasks outside a routine
- Routines without an end date
- One-off tasks inside a routine
- Running/timing a protocol, ticking individual steps, step types (wait / choice / optional — just written in the step text)
- Objectives as their own thing, measured goals
- "X days after I last did it", crossing midnight
