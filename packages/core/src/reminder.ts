/**
 * Reminders — TASK.md "Reminders" (phase 7). Which tasks remind you, when, and what the
 * notification says. Pure rules: the server's scheduler (PLAN.md §7a) runs them every
 * minute over the tasks around "now" and sends what comes back to every connected device.
 *
 * - A timed task reminds before its **start**; a task with a deadline **time** reminds
 *   before its **deadline**. A deadline with no time, floating tasks without one, anytime
 *   tasks and counts with no "all by" time only show in the **morning summary**.
 * - The lead is the task's own setting, else the default from Settings (10 min before a
 *   start, 30 before a deadline). Routine tasks inherit their entry's setting.
 * - Never for a task that's done, cancelled or missed by then.
 * - One already sent goes out again only if it's changed to a later time ("1 day before" → "10 min before").
 * - Copies of one entry at the same moment ("Water ×4 by 20:00") send one reminder.
 */
import {
  type Clock,
  type LocalDate,
  type LocalDateTime,
  type LocalTime,
  addDays,
  addMinutes,
  dateTime,
  dayNumber,
  isLocalTime,
  isoWeekday,
  splitDateTime,
  timeToMinutes,
  todayOf,
} from "./dates";
import { formatDuration } from "./duration";
import { MAX_REMINDER_MINUTES, type ReminderSetting, isValidLead } from "./reminder-setting";
import { type Check, type Issue, issue } from "./result";
import { type Task, dueOf, startOf, taskState } from "./task";
import { todoForDay } from "./todo";

// ── Settings ─────────────────────────────────────────────────────────────

/** The reminder part of Settings. Synced, so the server times reminders the same way. */
export interface ReminderDefaults {
  /** Minutes before a start. */
  beforeStart: number;
  /** Minutes before a deadline. */
  beforeDue: number;
  /** The morning summary: on/off and when. */
  summaryOn: boolean;
  summaryAt: LocalTime;
}

export const DEFAULT_REMINDERS: ReminderDefaults = {
  beforeStart: 10,
  beforeDue: 30,
  summaryOn: true,
  summaryAt: "08:00",
};

export function validateReminderDefaults(d: ReminderDefaults): Check {
  const errors: Issue[] = [];
  for (const field of ["beforeStart", "beforeDue"] as const) {
    if (!isValidLead(d[field])) {
      errors.push(issue("reminder_invalid", "A reminder must be 0 to 10080 minutes (a week) before.", field));
    }
  }
  if (!isLocalTime(d.summaryAt)) errors.push(issue("invalid_time", "The summary time isn't a valid time.", "summaryAt"));
  return { errors, warnings: [] };
}

// ── Which reminders ──────────────────────────────────────────────────────

export type ReminderKind = "start" | "deadline";

export interface Reminder {
  /**
   * Unique per moment (kind + task, or entry for grouped copies, + moment). The server
   * records it with when it went out (`Sent`); a moved task gets a new key.
   */
  key: string;
  kind: ReminderKind;
  /** The task it opens: the task itself, or the first open copy of the group. */
  taskId: string;
  title: string;
  /** The moment it's about: the start or the deadline (local time). */
  at: LocalDateTime;
  /** When it goes out: `at` minus the lead. */
  firesAt: LocalDateTime;
  /** Copies of one entry sharing this moment: done of total (cancelled ones don't count). */
  progress?: { done: number; total: number };
}

/**
 * A reminder can still go out this long after it was due to fire (the scheduler was down,
 * a minute was skipped) — for reminders whose moment is that close.
 */
export const LATE_GRACE_MINUTES = 5;

/** The lead for a setting: its own minutes, the default, or null when it's off. */
export function leadFor(setting: ReminderSetting | undefined, fallback: number): number | null {
  if (setting === "off") return null;
  return setting ?? fallback;
}

/** A moment of a task that can remind: its start, or its deadline. */
export interface ReminderMoment {
  kind: ReminderKind;
  at: LocalDateTime;
  /** Minutes before `at`; null = this moment's reminder is off. */
  lead: number | null;
  /** When it goes out: `at` minus the lead; null when it's off. */
  firesAt: LocalDateTime | null;
}

/**
 * The moments of a task that can remind, whatever its state and whatever the time is now:
 * its start (timed tasks) and its deadline — only one with a time: "by Friday" alone is in
 * the morning summary instead. The apps show them; `dueReminders` decides which go out.
 */
export function reminderMoments(task: Task, d: ReminderDefaults): ReminderMoment[] {
  const moment = (kind: ReminderKind, at: LocalDateTime, lead: number | null): ReminderMoment => ({
    kind,
    at,
    lead,
    firesAt: lead === null ? null : addMinutes(at, -lead),
  });
  const out: ReminderMoment[] = [];
  const start = startOf(task);
  if (start !== null) out.push(moment("start", start, leadFor(task.remindStart, d.beforeStart)));
  const due = dueOf(task);
  if (task.dueTime !== undefined && due !== null) out.push(moment("deadline", due, leadFor(task.remindDue, d.beforeDue)));
  return out;
}

interface Candidate {
  task: Task;
  kind: ReminderKind;
  at: LocalDateTime;
  firesAt: LocalDateTime;
}

function candidatesOf(task: Task, d: ReminderDefaults): Candidate[] {
  return reminderMoments(task, d).flatMap(({ kind, at, firesAt }) => (firesAt === null ? [] : [{ task, kind, at, firesAt }]));
}

/** What already went out: its key → the local time it last did. Null: not known, so never again. */
export type Sent = ReadonlyMap<string, LocalDateTime | null>;

export interface DueRemindersInput {
  /** One-offs and routine tasks (expanded, saved copies on top) around now — see `reminderRange`. */
  tasks: Task[];
  defaults: ReminderDefaults;
  now: Clock;
  sent?: Sent;
}

/**
 * The reminders to send now. One goes out from its `firesAt` until its moment (so a task
 * made too late for its reminder still gets it at once), or until `LATE_GRACE_MINUTES`
 * after `firesAt` when the moment is closer than that. Never before, never for a task
 * that's done, cancelled or missed.
 *
 * One that went out does so again only when its `firesAt` is now later than that: its setting
 * was changed to closer to the moment. Changed to earlier, the one sent was already closer.
 */
export function dueReminders({ tasks, defaults, now, sent }: DueRemindersInput): Reminder[] {
  const groups = new Map<string, Candidate[]>();
  for (const task of tasks) {
    for (const c of candidatesOf(task, defaults)) {
      const owner = task.routineEntryId ?? task.id;
      const key = `${c.kind}:${owner}:${c.at}`;
      const group = groups.get(key);
      if (group) group.push(c);
      else groups.set(key, [c]);
    }
  }

  const out: Reminder[] = [];
  for (const [key, members] of groups) {
    const open = members
      .filter((c) => taskState(c.task, now.at) === "not_done")
      .sort((a, b) => (a.task.occurrenceSlot ?? 0) - (b.task.occurrenceSlot ?? 0));
    const first = open[0];
    if (!first) continue;

    const { firesAt } = first;
    const last = sent?.get(key);
    if (last === null || (last !== undefined && firesAt <= last)) continue;
    const graceEnd = addMinutes(firesAt, LATE_GRACE_MINUTES);
    const until = first.at > graceEnd ? first.at : graceEnd;
    if (now.at < firesAt || now.at > until) continue;

    const reminder: Reminder = { key, kind: first.kind, taskId: first.task.id, title: first.task.title, at: first.at, firesAt };
    if (members.length > 1) {
      const live = members.filter((c) => c.task.cancelledAt === undefined);
      reminder.progress = { done: live.filter((c) => c.task.doneAt !== undefined).length, total: live.length };
    }
    out.push(reminder);
  }
  return out.sort((a, b) => cmp(a.firesAt, b.firesAt) || cmp(a.title, b.title));
}

/**
 * The days whose tasks can have a reminder due now: from a few minutes back (the grace
 * period) to the longest lead ahead (a week). The scheduler expands routines over these.
 */
export function reminderRange(now: Clock): { from: LocalDate; to: LocalDate } {
  return {
    from: splitDateTime(addMinutes(now.at, -LATE_GRACE_MINUTES)).date,
    to: splitDateTime(addMinutes(now.at, MAX_REMINDER_MINUTES)).date,
  };
}

// ── Morning summary ──────────────────────────────────────────────────────

export interface MorningSummary {
  /** Key for "sent already": one summary a day. */
  key: string;
  day: LocalDate;
  /** Open tasks of the day (scheduled + during the day); copies of one entry count once. */
  tasks: number;
  /** The first timed task still ahead. */
  firstAt?: LocalTime;
  /** Open tasks due today that started before today, or have no start (the calendar's flags). */
  deadlines: number;
}

/**
 * Today's summary, if it's due now (from `summaryAt`, for `LATE_GRACE_MINUTES`), it's on,
 * none went out today (also after changing its time), and there's something to do. `tasks` = one-offs + routine tasks around today.
 */
export function dueMorningSummary(input: {
  tasks: Task[];
  defaults: ReminderDefaults;
  now: Clock;
  sent?: Sent;
}): MorningSummary | null {
  const { tasks, defaults, now, sent } = input;
  if (!defaults.summaryOn) return null;
  const day = todayOf(now);
  const key = `summary:${day}`;
  if (sent?.has(key)) return null;
  const at = dateTime(day, defaults.summaryAt);
  if (now.at < at || now.at > addMinutes(at, LATE_GRACE_MINUTES)) return null;

  const todo = todoForDay(tasks, day, now);
  const open = [...todo.scheduled, ...todo.during];
  const seen = new Set<string>();
  let count = 0;
  for (const t of open) {
    const id = t.routineEntryId !== undefined ? `${t.routineEntryId}:${t.occurrenceDate}` : t.id;
    if (seen.has(id)) continue;
    seen.add(id);
    count++;
  }
  const ahead = todo.scheduled.filter((t) => dateTime(day, t.startTime!) >= now.at);
  const deadlines = open.filter((t) => t.dueDate === day && (t.startDate === undefined || t.startDate < day)).length;
  if (count === 0) return null;

  const summary: MorningSummary = { key, day, tasks: count, deadlines };
  if (ahead[0]) summary.firstAt = ahead[0].startTime!;
  return summary;
}

// ── What the notification says ───────────────────────────────────────────

export interface NotificationText {
  title: string;
  body: string;
}

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "18:00" today, "tomorrow 18:00", else "Fri 18 Dec 18:00". */
function whenLabel(at: LocalDateTime, today: LocalDate): string {
  const { date, time } = splitDateTime(at);
  return date === addDays(today, 1) ? `tomorrow ${time}` : dateLabel(at, today);
}

/** "18:00" today, else "Fri 18 Dec 18:00". */
function dateLabel(at: LocalDateTime, today: LocalDate): string {
  const { date, time } = splitDateTime(at);
  if (date === today) return time;
  const month = MONTHS[Number(date.slice(5, 7)) - 1];
  return `${WEEKDAYS[isoWeekday(date) - 1]} ${Number(date.slice(8, 10))} ${month} ${time}`;
}

function minutesBetween(a: LocalDateTime, b: LocalDateTime): number {
  const A = splitDateTime(a);
  const B = splitDateTime(b);
  return (dayNumber(B.date) - dayNumber(A.date)) * 1440 + timeToMinutes(B.time) - timeToMinutes(A.time);
}

/** "Gym" / "Starts 18:00 · in 10m"; "Water 1/4" / "Due 20:00 · in 30m". Plain, no exclamation marks. */
export function reminderText(r: Reminder, now: Clock): NotificationText {
  const left = minutesBetween(now.at, r.at);
  const when = whenLabel(r.at, todayOf(now));
  return { title: titleOf(r), body: left <= 0 ? `${VERB[r.kind]} now · ${when}` : `${VERB[r.kind]} ${when} · in ${formatDuration(left)}` };
}

/**
 * The same for a phone: "Starts 18:00". It may have no signal and show it later, so it says
 * nothing that stops being true ("in 10m", "tomorrow").
 */
export function phoneReminderText(r: Reminder, now: Clock): NotificationText {
  return { title: titleOf(r), body: `${VERB[r.kind]} ${dateLabel(r.at, todayOf(now))}` };
}

const VERB: Record<ReminderKind, string> = { start: "Starts", deadline: "Due" };
const titleOf = ({ title, progress }: Reminder) => (progress ? `${title} ${progress.done}/${progress.total}` : title);

/** "Today" / "6 tasks · first at 09:00 · 1 deadline". */
export function summaryText(s: MorningSummary): NotificationText {
  const parts = [`${s.tasks} ${s.tasks === 1 ? "task" : "tasks"}`];
  if (s.firstAt) parts.push(`first at ${s.firstAt}`);
  if (s.deadlines > 0) parts.push(`${s.deadlines} ${s.deadlines === 1 ? "deadline" : "deadlines"}`);
  return { title: "Today", body: parts.join(" · ") };
}

function cmp(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
