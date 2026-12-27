/**
 * The database schema (PLAN.md §6). PowerSync tables are views over JSON rows, so there
 * are no client migrations: adding a column = adding it here. Every table also gets an
 * `id` (UUID text) from PowerSync.
 *
 * Tasks and tags (phase 2); routines, their entries and protocols (phase 5); settings
 * (phase 7).
 */
import { Schema, Table, column } from "@powersync/common";

export type ColumnType = "text" | "integer";

/** The columns of each table, as plain data (also used to build the test database). */
export const TABLES = {
  tasks: {
    title: "text",
    notes: "text",
    /** JSON array of tag ids. */
    tag_ids: "text",
    /** Minutes. */
    duration: "integer",
    start_date: "text",
    start_time: "text",
    due_date: "text",
    due_time: "text",
    protocol_id: "text",
    done_at: "text",
    logged_at: "text",
    cancelled_at: "text",
    let_go_at: "text",
    /** When the state last changed (tick, untick, cancel, uncancel, new done time). Phase 7. */
    state_at: "text",
    /** Reminder before the start / the deadline: empty = the default, "off", or minutes ("10"). Phase 7. */
    remind_start: "text",
    remind_due: "text",
    // Only routine copies (phase 5):
    routine_entry_id: "text",
    occurrence_date: "text",
    occurrence_slot: "integer",
    /** UTC ISO instants, set by the repositories. */
    created_at: "text",
    updated_at: "text",
  },
  tags: {
    name: "text",
    color: "text",
    created_at: "text",
    updated_at: "text",
  },
  routines: {
    title: "text",
    purpose: "text",
    /** A tone name or "#RRGGBB". */
    color: "text",
    start_date: "text",
    end_date: "text",
    cloned_from: "text",
    lineage: "text",
    /** Empty = a draft. */
    published_at: "text",
    created_at: "text",
    updated_at: "text",
  },
  routine_entries: {
    routine_id: "text",
    /**
     * JSON array of the entry's versions (blueprint + the day it applies from), oldest
     * first. One row per entry: a change in a published routine adds a version.
     */
    versions: "text",
    removed_from: "text",
    /** Order in the routine's list. */
    position: "integer",
    created_at: "text",
    updated_at: "text",
  },
  protocols: {
    title: "text",
    /** JSON array of step strings, in order. */
    steps: "text",
    created_at: "text",
    updated_at: "text",
  },
  /**
   * One row, id "settings" on every device (phase 7, TASK.md "Reminders"). Only what was set
   * by hand is stored: an empty column takes its default, and an empty time zone follows the
   * computer's.
   */
  settings: {
    /** Minutes east of UTC. */
    utc_offset: "integer",
    /** Default reminder leads, in minutes. */
    before_start: "integer",
    before_due: "integer",
    /** The morning summary: 1/0, and its time ("08:00"). */
    summary_on: "integer",
    summary_at: "text",
    updated_at: "text",
  },
} as const satisfies Record<string, Record<string, ColumnType>>;

export type TableName = keyof typeof TABLES;

export const schema = new Schema(
  Object.fromEntries(
    Object.entries(TABLES).map(([name, cols]) => [
      name,
      new Table(Object.fromEntries(Object.entries(cols).map(([c, type]) => [c, column[type as ColumnType]]))),
    ]),
  ),
);
