/**
 * The reminder scheduler (PLAN.md §7a). Every minute, for each account with a signed-in
 * device: load the tasks around now, ask core what's due, record it, send it to the desktops
 * connected at that moment and to the phones (`push.ts`). Which reminders, when and what they say are core's rules.
 */
import {
  LATE_GRACE_MINUTES,
  type Reminder,
  type Sent,
  type Task,
  addMinutes,
  clockFor,
  dueMorningSummary,
  dueReminders,
  expandRoutineTasks,
  momentToEpoch,
  phoneReminderText,
  reminderRange,
  reminderText,
  settingsFrom,
  summaryText,
  toMoment,
} from "@planner/core";
import { entryFromRow, routineFromRow, settingsFromRow, taskFromRow } from "@planner/data/rows";
import type { Database } from "./db";
import type { DeviceHub, DeviceMessage } from "./devices";
import type { Push } from "./push";
import { offsetIn } from "./time-zone";

type Row = Record<string, unknown>;

const MINUTE = 60_000;
/** Longer than the longest lead (a week), so a key outlives every chance to send it again. */
const KEEP_SENT_DAYS = 14;

export interface ReminderDeps {
  db: Database;
  hub: DeviceHub;
  /** Unset: no credential for Google, so the phones get none. */
  push?: Push;
}

/** A message, what the phones get instead, and when it stops being useful (epoch ms). */
interface Due {
  message: DeviceMessage;
  forPhones: DeviceMessage;
  /** The local time now, and the one it was for; none for the summary: one a day. */
  sentLocal: string;
  firesAt: string | null;
  expiresAt: number;
}

/** One round. An account that fails is logged and doesn't stop the others. */
export async function sendDueReminders({ db, hub, push }: ReminderDeps, instant = Date.now()): Promise<void> {
  const now = new Date(instant).toISOString();
  await hub.closeEnded(instant);
  await db.query("DELETE FROM reminders_sent WHERE sent_at < $1", [new Date(instant - KEEP_SENT_DAYS * 24 * 60 * MINUTE).toISOString()]);

  for (const row of await accountsWithDevices(db, instant)) {
    try {
      const sentRows = await db.query<{ key: string; sent_local: string | null }>("SELECT key, sent_local FROM reminders_sent WHERE owner_id = $1", [row.account]);
      const due = await dueMessages(db, row, instant, new Map(sentRows.map((r) => [r.key, r.sent_local])));
      for (const { message, forPhones, sentLocal, firesAt, expiresAt } of due) {
        // Recorded first, and even with nobody connected: at most once, unless it was changed to a later time (core's rule).
        const claimed = await db.query(
          `INSERT INTO reminders_sent (owner_id, key, sent_at, sent_local) VALUES ($1, $2, $3, $4)
           ON CONFLICT (owner_id, key) DO UPDATE SET sent_at = EXCLUDED.sent_at, sent_local = EXCLUDED.sent_local
             WHERE reminders_sent.sent_local COLLATE "C" < $5::text
           RETURNING key`,
          [row.account, message.key, now, sentLocal, firesAt],
        );
        if (claimed.length === 0) continue;
        hub.send(row.account, message);
        push?.send(row.account, forPhones, expiresAt, (later) => stillDue(db, row.account, message.key, later));
      }
    } catch (error) {
      console.error(`Reminders failed for account ${row.account}:`, error);
    }
  }
}

/** The account's settings, with the zone of the device that connected or registered last. */
type AccountRow = Row & { account: string; time_zone: string };

/** The accounts with a signed-in device, or just one of them. */
function accountsWithDevices(db: Database, instant: number, owner: string | null = null): Promise<AccountRow[]> {
  return db.query<AccountRow>(
    `SELECT DISTINCT ON (d.owner_id) d.owner_id AS account, d.time_zone, s.*
       FROM devices d
       JOIN "session" ON "session".id = d.session_id AND "session"."expiresAt" > $1
       LEFT JOIN settings s ON s.owner_id = d.owner_id
      WHERE $2::text IS NULL OR d.owner_id = $2
      ORDER BY d.owner_id, d.connected_at DESC`,
    [new Date(instant).toISOString(), owner],
  );
}

/** A reminder already recorded, as a phone would get it now; undefined when it wouldn't. */
async function stillDue(db: Database, owner: string, key: string, instant: number): Promise<DeviceMessage | undefined> {
  const [row] = await accountsWithDevices(db, instant, owner);
  const due = row ? await dueMessages(db, row, instant, new Map()) : [];
  return due.find((d) => d.message.key === key)?.forPhones;
}

async function dueMessages(db: Database, row: AccountRow, instant: number, sent: Sent): Promise<Due[]> {
  const settings = settingsFrom(settingsFromRow(row), offsetIn(row.time_zone, instant));
  const now = clockFor(settings, instant);
  const tasks = await tasksAround(db, row.account, reminderRange(now));

  const days = new Map(tasks.map((t) => [t.id, dayOf(t)]));
  const due = dueReminders({ tasks, defaults: settings, now, sent }).map((r): Due => {
    const about = { type: "reminder", key: r.key, kind: r.kind, taskId: r.taskId, day: days.get(r.taskId)! } as const;
    return {
      message: { ...about, ...reminderText(r, now) },
      forPhones: { ...about, ...phoneReminderText(r, now) },
      sentLocal: now.at,
      firesAt: r.firesAt,
      expiresAt: momentToEpoch(toMoment(usefulUntil(r), settings.offset)),
    };
  });
  const summary = dueMorningSummary({ tasks, defaults: settings, now, sent });
  if (summary) {
    const message = { type: "summary", key: summary.key, day: summary.day, ...summaryText(summary) } as const;
    due.push({
      message,
      forPhones: message,
      sentLocal: now.at,
      firesAt: null,
      expiresAt: instant + LATE_GRACE_MINUTES * MINUTE,
    });
  }
  return due;
}

/** The day a device finds the task on: a routine task's own day (it can be moved), else its start or deadline. */
export function dayOf(task: Task): string {
  return (task.occurrenceDate ?? task.startDate ?? task.dueDate)!;
}

/** The task's moment; for a reminder at the moment itself, core's few minutes after. */
function usefulUntil({ at, firesAt }: Reminder): string {
  const graceEnd = addMinutes(firesAt, LATE_GRACE_MINUTES);
  return at > graceEnd ? at : graceEnd;
}

/** The open one-offs with a date, and every routine task (fresh + saved), from `from` to `to`. */
async function tasksAround(db: Database, owner: string, { from, to }: { from: string; to: string }): Promise<Task[]> {
  const [oneOffs, saved, routines, entries] = await Promise.all([
    db.query<Row>(
      `SELECT * FROM tasks
        WHERE owner_id = $1 AND routine_entry_id IS NULL AND done_at IS NULL AND cancelled_at IS NULL
          AND (start_date BETWEEN $2 AND $3 OR due_date >= $2)`,
      [owner, from, to],
    ),
    // Also copies from earlier days whose deadline was moved ahead.
    db.query<Row>(
      `SELECT * FROM tasks
        WHERE owner_id = $1 AND routine_entry_id IS NOT NULL
          AND (occurrence_date BETWEEN $2 AND $3 OR start_date BETWEEN $2 AND $3 OR due_date >= $2)`,
      [owner, from, to],
    ),
    db.query<Row>("SELECT * FROM routines WHERE owner_id = $1 AND published_at IS NOT NULL", [owner]),
    db.query<Row>("SELECT * FROM routine_entries WHERE owner_id = $1", [owner]),
  ]);
  const copies = saved.map(taskFromRow);
  const first = copies.reduce((min, t) => (t.startDate !== undefined && t.startDate < min ? t.startDate : min), from);
  return [
    ...oneOffs.map(taskFromRow),
    ...expandRoutineTasks({ routines: routines.map(routineFromRow), entries: entries.map(entryFromRow), saved: copies, from: first, to }),
  ];
}

/**
 * Runs `round` at the start of every minute, one at a time. A round that runs long or fails
 * only delays the next: core lets a reminder go out a few minutes late. Returns the stop,
 * which waits for a round in progress.
 */
export function startScheduler(round: () => Promise<void>): () => Promise<void> {
  let timer: NodeJS.Timeout;
  let running: Promise<void> = Promise.resolve();
  let stopped = false;
  const schedule = () => {
    timer = setTimeout(() => {
      running = round()
        .catch((error: unknown) => console.error("The reminder round failed:", error))
        .then(() => {
          if (!stopped) schedule();
        });
    }, MINUTE - (Date.now() % MINUTE));
  };
  schedule();
  return async () => {
    stopped = true;
    clearTimeout(timer);
    await running;
  };
}
