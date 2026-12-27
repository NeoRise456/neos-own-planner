/**
 * Settings — the time zone (a UTC offset) and the reminder defaults (TASK.md "Reminders").
 * The time zone moves "now" (today, the now line, when time runs out), never the times you
 * gave your tasks.
 *
 * Settings are synced (PLAN.md §7, a `settings` table), so the server times reminders the
 * same way the devices do. What's stored is only **what you changed**: a field you never
 * set isn't stored and takes its default, so a new device, or a PC used without an account,
 * never overwrites the account's choices with defaults. The time zone left unset follows
 * the computer's zone.
 */
import { type Clock, type OffsetMinutes, clockAt, isValidOffset } from "./dates";
import { DEFAULT_REMINDERS, type ReminderDefaults, validateReminderDefaults } from "./reminder";
import { type Result, fail, fromCheck, issue, ok } from "./result";

export interface Settings extends ReminderDefaults {
  offset: OffsetMinutes;
}

/** The stored settings: only the fields set by hand. Missing = the default. */
export type StoredSettings = Partial<Settings>;

/** A change to the settings: a value sets the field, `null` puts it back to its default. */
export type SettingsChanges = { [K in keyof Settings]?: Settings[K] | null };

/** The settings in force: what was set, defaults for the rest (the time zone: the computer's). */
export function settingsFrom(stored: StoredSettings, systemOffset: OffsetMinutes): Settings {
  return { ...DEFAULT_REMINDERS, offset: systemOffset, ...withoutUndefined(stored) };
}

/** Change some settings. Validates the result; a refused change changes nothing. */
export function editSettings(stored: StoredSettings, changes: SettingsChanges): Result<StoredSettings> {
  const next: StoredSettings = { ...stored };
  for (const [key, value] of Object.entries(changes) as [keyof Settings, unknown][]) {
    if (value === undefined) continue;
    if (value === null) delete next[key];
    else (next as Record<string, unknown>)[key] = value;
  }
  if (next.offset !== undefined && !isValidOffset(next.offset)) {
    return fail(offsetIssue());
  }
  // The reminder fields are checked as the settings in force (defaults filling the gaps).
  const check = validateReminderDefaults({ ...DEFAULT_REMINDERS, ...withoutUndefined(next) });
  return fromCheck(next, check);
}

export function setOffset<S extends { offset: OffsetMinutes }>(settings: S, offset: OffsetMinutes): Result<S> {
  if (!isValidOffset(offset)) return fail(offsetIssue());
  return ok({ ...settings, offset });
}

/** "Now" for the rules, from a real instant and the setting. */
export function clockFor(settings: { offset: OffsetMinutes }, instant: Date | number = Date.now()): Clock {
  return clockAt(instant, settings.offset);
}

function offsetIssue() {
  return issue("offset_invalid", "The offset must be between UTC−12:00 and UTC+14:00.", "offset");
}

function withoutUndefined<T extends object>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T;
}
