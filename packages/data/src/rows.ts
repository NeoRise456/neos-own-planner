/**
 * Domain objects ↔ table rows. SQL NULL ↔ a missing field; tags as a JSON array of ids.
 */
import type { EntryVersion, Protocol, ReminderSetting, Routine, RoutineEntry, StoredSettings, Tag, Task } from "@planner/core";
import type { Param, Row } from "./db";

const text = (v: unknown): string | undefined => (v === null || v === undefined ? undefined : String(v));
const int = (v: unknown): number | undefined => (v === null || v === undefined ? undefined : Number(v));

function jsonArray(v: unknown): unknown[] {
  if (typeof v !== "string" || v === "") return [];
  try {
    const parsed: unknown = JSON.parse(v);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
const strings = (v: unknown): string[] => jsonArray(v).filter((x): x is string => typeof x === "string");
const tagIds = strings;

/** A reminder setting as stored: empty = the default, "off", or the minutes as text. */
function reminderFromText(v: unknown): ReminderSetting | undefined {
  if (v === null || v === undefined || v === "") return undefined;
  if (v === "off") return "off";
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}
const reminderText = (r: ReminderSetting | undefined): string | null => (r === undefined ? null : String(r));

function compact<T extends object>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T;
}

export function taskFromRow(row: Row): Task {
  return compact<Task>({
    id: String(row.id),
    title: String(row.title ?? ""),
    notes: text(row.notes),
    tags: tagIds(row.tag_ids),
    duration: int(row.duration),
    startDate: text(row.start_date),
    startTime: text(row.start_time),
    dueDate: text(row.due_date),
    dueTime: text(row.due_time),
    protocolId: text(row.protocol_id),
    doneAt: text(row.done_at),
    loggedAt: text(row.logged_at),
    cancelledAt: text(row.cancelled_at),
    letGoAt: text(row.let_go_at),
    stateAt: text(row.state_at),
    remindStart: reminderFromText(row.remind_start),
    remindDue: reminderFromText(row.remind_due),
    routineEntryId: text(row.routine_entry_id),
    occurrenceDate: text(row.occurrence_date),
    occurrenceSlot: int(row.occurrence_slot),
  });
}

/** The task's own columns (without id and the timestamps). */
export function taskColumns(task: Task): Record<string, Param> {
  return {
    title: task.title,
    notes: task.notes ?? null,
    tag_ids: JSON.stringify(task.tags),
    duration: task.duration ?? null,
    start_date: task.startDate ?? null,
    start_time: task.startTime ?? null,
    due_date: task.dueDate ?? null,
    due_time: task.dueTime ?? null,
    protocol_id: task.protocolId ?? null,
    done_at: task.doneAt ?? null,
    logged_at: task.loggedAt ?? null,
    cancelled_at: task.cancelledAt ?? null,
    let_go_at: task.letGoAt ?? null,
    state_at: task.stateAt ?? null,
    remind_start: reminderText(task.remindStart),
    remind_due: reminderText(task.remindDue),
    routine_entry_id: task.routineEntryId ?? null,
    occurrence_date: task.occurrenceDate ?? null,
    occurrence_slot: task.occurrenceSlot ?? null,
  };
}

export function tagFromRow(row: Row): Tag {
  return { id: String(row.id), name: String(row.name ?? ""), color: String(row.color ?? "") };
}

/** A task's state columns: always written together and uploaded together (TASK.md "On two devices"). `sync.rs` repeats the list. */
export const TASK_STATE_COLUMNS = ["done_at", "logged_at", "cancelled_at", "state_at"] as const;

/**
 * An uploaded task change, from its columns to the task's fields — only the columns it
 * carries (the write API's side of `resolveTaskUpload`). A column sent empty clears its field.
 */
export function taskFieldsFromColumns(data: Record<string, unknown>): Partial<Task> {
  const full = taskFromRow({ id: "", title: "", ...data }) as unknown as Record<string, unknown>;
  const fields: Record<string, unknown> = {};
  for (const [column, field] of Object.entries(TASK_FIELD_OF)) {
    if (column in data) fields[field] = full[field];
  }
  return fields as Partial<Task>;
}

const TASK_FIELD_OF: Record<string, keyof Task> = {
  title: "title",
  notes: "notes",
  tag_ids: "tags",
  duration: "duration",
  start_date: "startDate",
  start_time: "startTime",
  due_date: "dueDate",
  due_time: "dueTime",
  protocol_id: "protocolId",
  done_at: "doneAt",
  logged_at: "loggedAt",
  cancelled_at: "cancelledAt",
  let_go_at: "letGoAt",
  state_at: "stateAt",
  remind_start: "remindStart",
  remind_due: "remindDue",
  routine_entry_id: "routineEntryId",
  occurrence_date: "occurrenceDate",
  occurrence_slot: "occurrenceSlot",
};

/** The settings row → what was set by hand (empty columns are left out: they take the default). */
export function settingsFromRow(row: Row | null): StoredSettings {
  if (!row) return {};
  return compact<StoredSettings>({
    offset: int(row.utc_offset),
    beforeStart: int(row.before_start),
    beforeDue: int(row.before_due),
    summaryOn: row.summary_on === null || row.summary_on === undefined ? undefined : Number(row.summary_on) === 1,
    summaryAt: text(row.summary_at),
  });
}

export function settingsColumns(s: StoredSettings): Record<string, Param> {
  return {
    utc_offset: s.offset ?? null,
    before_start: s.beforeStart ?? null,
    before_due: s.beforeDue ?? null,
    summary_on: s.summaryOn === undefined ? null : s.summaryOn ? 1 : 0,
    summary_at: s.summaryAt ?? null,
  };
}

/** Only the columns whose value changed — updates upload just those (PLAN.md §7, last write wins per field). */
export function changedColumns(before: Record<string, Param>, after: Record<string, Param>): Record<string, Param> {
  return Object.fromEntries(Object.entries(after).filter(([k, v]) => before[k] !== v));
}

export function routineFromRow(row: Row): Routine {
  return compact<Routine>({
    id: String(row.id),
    title: String(row.title ?? ""),
    purpose: text(row.purpose),
    startDate: String(row.start_date ?? ""),
    endDate: String(row.end_date ?? ""),
    clonedFrom: text(row.cloned_from),
    lineage: String(row.lineage ?? row.id),
    publishedAt: text(row.published_at),
    color: text(row.color),
  });
}

/** The routine's own columns (without id and the timestamps). */
export function routineColumns(r: Routine): Record<string, Param> {
  return {
    title: r.title,
    purpose: r.purpose ?? null,
    color: r.color ?? null,
    start_date: r.startDate,
    end_date: r.endDate,
    cloned_from: r.clonedFrom ?? null,
    lineage: r.lineage,
    published_at: r.publishedAt ?? null,
  };
}

export function entryFromRow(row: Row): RoutineEntry & { position: number } {
  return compact({
    id: String(row.id),
    routineId: String(row.routine_id ?? ""),
    versions: jsonArray(row.versions) as EntryVersion[],
    removedFrom: text(row.removed_from),
    position: Number(row.position ?? 0),
  });
}

export function entryColumns(e: RoutineEntry): Record<string, Param> {
  return { routine_id: e.routineId, versions: JSON.stringify(e.versions), removed_from: e.removedFrom ?? null };
}

export function protocolFromRow(row: Row): Protocol {
  return { id: String(row.id), title: String(row.title ?? ""), steps: strings(row.steps) };
}
