/**
 * How reminders read on screen ("10m before", "Reminder 17:50"). Display only: which tasks
 * remind, and when, is @planner/core's (`reminder.ts`).
 */
import { type Clock, type Settings, type Task, addMinutes, dueOf, formatDuration, leadFor, splitDateTime, startOf, taskState } from "@planner/core";
import { dayShort } from "./task-view";

export type ReminderMoment = "start" | "deadline";

/** 0 → "at the start", 90 → "1h 30m before", 2880 → "2 days before". */
export function leadLabel(minutes: number, moment: ReminderMoment): string {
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
  const moments = [
    { moment: "start" as const, at: startOf(task), setting: task.remindStart, fallback: settings.beforeStart },
    // A deadline with no time has no reminder (it's in the morning summary).
    { moment: "deadline" as const, at: task.dueTime !== undefined ? dueOf(task) : null, setting: task.remindDue, fallback: settings.beforeDue },
  ].filter((m) => m.at !== null && m.at > clock.at);
  const both = moments.length > 1;
  return moments.map(({ moment, at, setting, fallback }) => {
    const name = both ? (moment === "start" ? "Start reminder" : "Deadline reminder") : "Reminder";
    const lead = leadFor(setting, fallback);
    if (lead === null) return both ? `${name} off` : "No reminder";
    const { date, time } = splitDateTime(addMinutes(at!, -lead));
    const when = date === splitDateTime(at!).date ? time : `${dayShort(date)} ${time}`;
    return `${name} ${when} · ${leadLabel(lead, moment)}`;
  });
}
