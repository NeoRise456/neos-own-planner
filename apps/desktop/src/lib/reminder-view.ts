/**
 * How reminders read on screen ("10m before", "Reminder 17:50"). Display only: which tasks
 * remind, and when, is @planner/core's (`reminderMoments`).
 */
import { type Clock, type ReminderKind, type Settings, type Task, formatDuration, reminderMoments, splitDateTime, taskState } from "@planner/core";
import { dayShort } from "./task-view";

/** 0 → "at the start", 90 → "1h 30m before", 2880 → "2 days before". */
export function leadLabel(minutes: number, moment: ReminderKind): string {
  if (minutes === 0) return `at the ${moment}`;
  if (minutes % 1440 === 0) return `${minutes / 1440} ${minutes === 1440 ? "day" : "days"} before`;
  return `${formatDuration(minutes)} before`;
}

/**
 * The task panel's reminder lines: "Reminder 17:50 · 10m before", one per moment still ahead
 * (with both: "Start reminder …" and "Deadline reminder …").
 * Nothing for a task that won't remind (no time, done, cancelled, its moment passed).
 */
export function reminderLines(task: Task, settings: Settings, clock: Clock): string[] {
  if (taskState(task, clock.at) !== "not_done") return [];
  const moments = reminderMoments(task, settings).filter((m) => m.at > clock.at);
  const both = moments.length > 1;
  return moments.map(({ kind, at, lead, firesAt }) => {
    const name = both ? (kind === "start" ? "Start reminder" : "Deadline reminder") : "Reminder";
    if (lead === null || firesAt === null) return both ? `${name} off` : "No reminder";
    const { date, time } = splitDateTime(firesAt);
    const when = date === splitDateTime(at).date ? time : `${dayShort(date)} ${time}`;
    return `${name} ${when} · ${leadLabel(lead, kind)}`;
  });
}
