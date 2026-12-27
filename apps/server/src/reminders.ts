/**
 * The reminder scheduler (PLAN.md §7a). Every minute, for each account with a signed-in
 * device: load the tasks around now, ask core what's due, record it, send it to the devices
 * connected at that moment. Which reminders, when and what they say are core's rules.
 */
import {
  type Task,
  clockFor,
  dueMorningSummary,
  dueReminders,
  expandRoutineTasks,
  reminderRange,
  reminderText,
  settingsFrom,
  summaryText,
} from "@planner/core";
import { entryFromRow, routineFromRow, settingsFromRow, taskFromRow } from "@planner/data/rows";
import type { Database } from "./db";
import type { DeviceHub, DeviceMessage } from "./devices";
import { offsetIn } from "./time-zone";

type Row = Record<string, unknown>;

const MINUTE = 60_000;
/** Longer than the longest lead (a week), so a key outlives every chance to send it again. */
const KEEP_SENT_DAYS = 14;

export interface ReminderDeps {
  db: Database;
  hub: DeviceHub;
}

/** One round. An account that fails is logged and doesn't stop the others. */
export async function sendDueReminders({ db, hub }: ReminderDeps, instant = Date.now()): Promise<void> {
  const now = new Date(instant).toISOString();
  await hub.closeEnded(instant);
  await db.query("DELETE FROM reminders_sent WHERE sent_at < $1", [new Date(instant - KEEP_SENT_DAYS * 24 * 60 * MINUTE).toISOString()]);

  // An account's zone is that of the device that connected last.
  const accounts = await db.query<Row & { account: string; time_zone: string }>(
    `SELECT DISTINCT ON (d.owner_id) d.owner_id AS account, d.time_zone, s.*
       FROM devices d
       JOIN "session" ON "session".id = d.session_id AND "session"."expiresAt" > $1
       LEFT JOIN settings s ON s.owner_id = d.owner_id
      ORDER BY d.owner_id, d.connected_at DESC`,
    [now],
  );
  for (const row of accounts) {
    try {
      const messages = await dueMessages(db, row.account, row, row.time_zone, instant);
      for (const message of messages) {
        // Recorded first, and even with nobody connected: at most once, and never later.
        const claimed = await db.query(
          "INSERT INTO reminders_sent (owner_id, key, sent_at) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING RETURNING key",
          [row.account, message.key, now],
        );
        if (claimed.length > 0) hub.send(row.account, message);
      }
    } catch (error) {
      console.error(`Reminders failed for account ${row.account}:`, error);
    }
  }
}

async function dueMessages(db: Database, owner: string, settingsRow: Row, timeZone: string, instant: number): Promise<DeviceMessage[]> {
  const settings = settingsFrom(settingsFromRow(settingsRow), offsetIn(timeZone, instant));
  const now = clockFor(settings, instant);
  const [tasks, sentRows] = await Promise.all([
    tasksAround(db, owner, reminderRange(now)),
    db.query<{ key: string }>("SELECT key FROM reminders_sent WHERE owner_id = $1", [owner]),
  ]);
  const sent = new Set(sentRows.map((r) => r.key));

  const messages: DeviceMessage[] = dueReminders({ tasks, defaults: settings, now, sent }).map((r) => ({
    type: "reminder",
    key: r.key,
    kind: r.kind,
    taskId: r.taskId,
    ...reminderText(r, now),
  }));
  const summary = dueMorningSummary({ tasks, defaults: settings, now, sent });
  if (summary) messages.push({ type: "summary", key: summary.key, day: summary.day, ...summaryText(summary) });
  return messages;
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
