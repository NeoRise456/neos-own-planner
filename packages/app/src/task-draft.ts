/**
 * The task form while it's being filled in (DESIGN.md "Task form"), the same on the desktop and
 * the phone: what a change to one field does to the others, what the task will do, and what it
 * saves. Whether that's a valid task is @planner/core's to say (`createTask`, `editTask`).
 * Tags aren't here: they can't make a task invalid, and a new one is made when it's saved.
 */
import {
  type LocalDate,
  type LocalTime,
  type Task,
  type TaskFields,
  createTask,
  editTask,
  endTimeOf,
  formatDuration,
  minutesBetween,
  parseDuration,
} from "@planner/core";
import type { TagRef } from "@planner/data";
import { type ReminderDraft, readReminder, reminderDraft } from "./reminder-draft";
import { type FormTag, toTagRefs } from "./tag-picker";
import { formSummary } from "./task-view";

/** Every field as it's written; "" = empty. */
export interface TaskDraft {
  title: string;
  notes: string;
  startDate: LocalDate | "";
  startTime: LocalTime | "";
  /** With a start time the length is set as an end time; without one, as a duration. */
  endTime: LocalTime | "";
  duration: string;
  dueDate: LocalDate | "";
  dueTime: LocalTime | "";
  remindStart: ReminderDraft;
  remindDue: ReminderDraft;
  protocolId: string;
}

/** The message under each field; `form` = about none of them. */
export type TaskDraftErrors = Partial<Record<keyof TaskDraft | "form", string>>;

export function taskDraft(f: Partial<TaskFields>): TaskDraft {
  const timed = f.startTime !== undefined && f.duration !== undefined;
  return {
    title: f.title ?? "",
    notes: f.notes ?? "",
    startDate: f.startDate ?? "",
    startTime: f.startTime ?? "",
    endTime: timed ? endTimeOf(f.startTime!, f.duration!) : "",
    duration: !timed && f.duration !== undefined ? formatDuration(f.duration) : "",
    dueDate: f.dueDate ?? "",
    dueTime: f.dueTime ?? "",
    remindStart: reminderDraft(f.remindStart),
    remindDue: reminderDraft(f.remindDue),
    protocolId: f.protocolId ?? "",
  };
}

/** Minutes from the start to the end; null without both, or when the end isn't after the start. */
export const draftLength = (d: TaskDraft): number | null => (d.startTime && d.endTime ? minutesBetween(d.startTime, d.endTime) : null);

/** Changing the start keeps the length: the end moves along. Adding or removing the time switches end ↔ duration. */
export function withStartTime(d: TaskDraft, startTime: LocalTime | ""): TaskDraft {
  const length = draftLength(d);
  if (startTime && d.startTime && length !== null) return { ...d, startTime, endTime: endTimeOf(startTime, length) };
  if (startTime && !d.startTime) {
    const typed = parseDuration(d.duration);
    return typed !== null ? { ...d, startTime, endTime: endTimeOf(startTime, typed) } : { ...d, startTime };
  }
  if (!startTime && d.startTime) return { ...d, startTime, endTime: "", duration: length !== null ? formatDuration(length) : "" };
  return { ...d, startTime };
}

/** A day cleared takes its time with it (a time always goes with its date). */
export const withStartDate = (d: TaskDraft, startDate: LocalDate | ""): TaskDraft => ({ ...(startDate ? d : withStartTime(d, "")), startDate });
export const withDueDate = (d: TaskDraft, dueDate: LocalDate | ""): TaskDraft => ({ ...d, dueDate, dueTime: dueDate ? d.dueTime : "" });

/** The length in minutes: from the end time with a start time, else the typed duration. */
function readLength(d: TaskDraft): { minutes?: number } | { errors: TaskDraftErrors } {
  if (d.startTime) {
    if (!d.endTime) return {};
    const length = draftLength(d);
    return length !== null ? { minutes: length } : { errors: { endTime: "The end has to be after the start." } };
  }
  if (d.duration.trim() === "") return {};
  const typed = parseDuration(d.duration);
  return typed !== null ? { minutes: typed } : { errors: { duration: "Use minutes or hours, like 20m, 1h or 1h 30m." } };
}

function fieldsOf(d: TaskDraft, minutes: number | undefined) {
  return {
    title: d.title,
    notes: d.notes,
    duration: minutes,
    startDate: d.startDate || undefined,
    startTime: d.startTime || undefined,
    dueDate: d.dueDate || undefined,
    dueTime: d.dueTime || undefined,
    protocolId: d.protocolId || undefined,
  };
}

/** Everything the form says, as a task's fields, or what's wrong. A reminder whose field isn't on screen (no start time, no deadline time) isn't there. */
function readFields(d: TaskDraft): { fields: Partial<TaskFields> & { title: string } } | { errors: TaskDraftErrors } {
  const length = readLength(d);
  if ("errors" in length) return length;
  const start = d.startTime ? readReminder(d.remindStart) : null;
  const due = d.dueTime ? readReminder(d.remindDue) : null;
  const errors: TaskDraftErrors = {
    ...(start && "error" in start && { remindStart: start.error }),
    ...(due && "error" in due && { remindDue: due.error }),
  };
  if (Object.keys(errors).length) return { errors };
  return {
    fields: {
      ...fieldsOf(d, length.minutes),
      ...(start && "setting" in start && { remindStart: start.setting }),
      ...(due && "setting" in due && { remindDue: due.setting }),
    },
  };
}

const settingOf = (d: ReminderDraft) => {
  const read = readReminder(d);
  return "setting" in read ? read.setting : undefined;
};

/**
 * Only what was changed since the form opened, so a change made meanwhile on another device
 * isn't undone (TASK.md "On two devices": different fields, both kept). A date and its time still
 * go together: clearing the day clears a time set meanwhile, and a new time brings its day back.
 */
function changedFields(now: Partial<TaskFields>, opened: TaskDraft, task: Task): Partial<TaskFields> {
  const length = readLength(opened);
  const before: Partial<TaskFields> = {
    ...fieldsOf(opened, "errors" in length ? undefined : length.minutes),
    remindStart: settingOf(opened.remindStart),
    remindDue: settingOf(opened.remindDue),
  };
  const out = Object.fromEntries(Object.entries(now).filter(([key, value]) => value !== before[key as keyof TaskFields])) as Partial<TaskFields>;
  for (const [date, time] of [["startDate", "startTime"], ["dueDate", "dueTime"]] as const) {
    if (date in out && out[date] === undefined) out[time] = undefined;
    if (out[time] !== undefined && task[date] === undefined) out[date] = now[date];
  }
  return out;
}

/**
 * What to save, checked by the rules, or what's wrong with each field. Editing: `task` as it is
 * now, and the draft the form opened with; only what was changed comes back.
 */
export function readTaskDraft(d: TaskDraft, edit?: { task: Task; opened: TaskDraft }): { fields: Partial<TaskFields> } | { errors: TaskDraftErrors } {
  const read = readFields(d);
  if ("errors" in read) return read;
  const fields = edit ? changedFields(read.fields, edit.opened, edit.task) : read.fields;
  const checked = edit ? editTask(edit.task, fields) : createTask("preview", { ...read.fields, tags: [] });
  if (checked.ok) return { fields };
  const errors: TaskDraftErrors = {};
  for (const { field, message } of checked.errors) errors[field && field in d ? (field as keyof TaskDraft) : "form"] ??= message;
  return { errors };
}

/** The tags to save, or undefined when they're the ones the form opened with. */
export function changedTags(tags: FormTag[], opened: FormTag[]): TagRef[] | undefined {
  const refs = toTagRefs(tags);
  return JSON.stringify(refs) === JSON.stringify(toTagRefs(opened)) ? undefined : refs;
}

/** What the task will do, as it's filled in; null while something can't be read. */
export function draftSummary(d: TaskDraft): ReturnType<typeof formSummary> {
  const length = readLength(d);
  if ("errors" in length) return null;
  const preview = createTask("preview", { ...fieldsOf(d, length.minutes), title: d.title.trim() || "Untitled", notes: undefined, tags: [] });
  return preview.ok ? formSummary(preview.value) : null;
}
