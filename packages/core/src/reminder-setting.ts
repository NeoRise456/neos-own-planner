/**
 * A task's (or routine entry's) reminder setting — TASK.md "Reminders". Its own module so
 * task.ts and routine.ts can validate it without importing the reminder rules.
 *
 * - not set → the default from Settings
 * - "off" → no reminder
 * - a number → that many minutes before the moment (0 = at the moment itself)
 */
import { type Issue, issue } from "./result";

export type ReminderSetting = "off" | number;

/** The longest lead a task can ask for: one week. Keeps the server's look-ahead bounded. */
export const MAX_REMINDER_MINUTES = 7 * 24 * 60;

export function isValidLead(minutes: number): boolean {
  return Number.isInteger(minutes) && minutes >= 0 && minutes <= MAX_REMINDER_MINUTES;
}

/** The issue for a bad setting, or null. `field` names it in the form. */
export function reminderSettingIssue(value: ReminderSetting | undefined, field: string): Issue | null {
  if (value === undefined || value === "off") return null;
  if (typeof value === "number" && isValidLead(value)) return null;
  return issue("reminder_invalid", "A reminder must be off or 0 to 10080 minutes (a week) before.", field);
}
