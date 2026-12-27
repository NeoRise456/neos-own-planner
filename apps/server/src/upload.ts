/**
 * The write API (PLAN.md §7 "Write policy"): applies the changes a device uploads from its
 * queue. Each change gets its own answer, so one bad change never blocks the rest:
 *
 * - `applied`  — written;
 * - `ignored`  — nothing to do (already deleted, or deleted elsewhere: deletes win);
 * - `rejected` — it breaks a rule and always will. The device keeps a copy and moves on.
 *
 * Applying the same changes twice gives the same result, so a device may repeat an upload
 * whose answer it never got. The rules are core's; this file only loads, asks and writes.
 */
import {
  type Check,
  type Issue,
  type UploadChange,
  type UploadOutcome,
  editSettings,
  issue,
  resolveSettingsUpload,
  resolveTaskUpload,
  resolveUpload,
  validateBlueprint,
  validateProtocol,
  validateRoutine,
  validateTag,
} from "@planner/core";
import {
  TASK_STATE_COLUMNS,
  entryFromRow,
  protocolFromRow,
  routineFromRow,
  settingsFromRow,
  tagFromRow,
  taskFieldsFromColumns,
  taskFromRow,
} from "@planner/data/rows";
import { TABLES, type ColumnType, type TableName } from "@planner/data/schema";
import type { Database, Sql, SqlValue } from "./db";

/** One change as PowerSync's queue holds it (`CrudEntry`). */
export interface UploadedChange {
  op: "PUT" | "PATCH" | "DELETE";
  table: string;
  id: string;
  /** The columns written, by name. Absent for a delete. */
  data?: Record<string, unknown> | null;
}

export type ChangeResult =
  | { status: "applied" }
  | { status: "ignored"; code: string }
  | { status: "rejected"; code: string; message: string };

/** Changes in one request. A device splits a longer queue; order must be kept. */
export const MAX_CHANGES = 1000;

type Columns = Record<string, SqlValue>;
/** A row as the generic rule sees it: its columns, with empty ones left out. */
type ColumnRow = { id: string } & Record<string, unknown>;

/**
 * Applies a device's changes, in order, to one account. All in one transaction: resolves
 * only after the commit, and if the database fails nothing was written (repeat the upload).
 */
export async function applyUpload(db: Database, ownerId: string, changes: unknown[]): Promise<ChangeResult[]> {
  return db.transaction(async (tx) => {
    // One upload at a time per account: two devices touching the same row can't
    // both decide on the same old version.
    await tx.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [ownerId]);
    const results: ChangeResult[] = [];
    for (const change of changes) results.push(await applyChange(tx, ownerId, change));
    return results;
  });
}

async function applyChange(tx: Sql, ownerId: string, raw: unknown): Promise<ChangeResult> {
  const parsed = parseChange(raw);
  if ("status" in parsed) return parsed;
  const { table, id, op, columns } = parsed;

  const [stored = null] = await tx.query(`SELECT * FROM ${table} WHERE owner_id = $1 AND id = $2`, [ownerId, id]);
  const decision = decide(table, stored, op, id, columns);
  if (decision.action === "ignore") return { status: "ignored", code: decision.reason };
  if (decision.action === "reject") return rejected(decision.errors);

  // Postgres' own checks are the last line. If one still refuses, only this change is undone.
  await tx.exec("SAVEPOINT change");
  try {
    if (decision.action === "delete") {
      await tx.query(`DELETE FROM ${table} WHERE owner_id = $1 AND id = $2`, [ownerId, id]);
    } else if (stored) {
      await updateRow(tx, table, ownerId, id, decision.columns);
    } else {
      await insertRow(tx, table, ownerId, id, decision.columns);
    }
    await tx.exec("RELEASE SAVEPOINT change");
    return { status: "applied" };
  } catch (error) {
    if (!refusedForGood(error)) throw error;
    await tx.exec("ROLLBACK TO SAVEPOINT change");
    return { status: "rejected", code: "refused_by_database", message: "The server can't store this change." };
  }
}

// ── Deciding ─────────────────────────────────────────────────────────────

type Decision =
  | { action: "write"; columns: Columns }
  | { action: "delete" }
  | { action: "ignore"; reason: string }
  | { action: "reject"; errors: Issue[] };

function decide(table: TableName, stored: Record<string, unknown> | null, op: UploadChange<never>["op"], id: string, columns: Columns): Decision {
  if (table === "tasks") {
    const outcome = resolveTaskUpload(stored && taskFromRow(stored), { op, id, fields: taskFieldsFromColumns(columns) });
    if (outcome.action !== "write") return outcome;
    // An older state: the four state columns stay as they are, together.
    return { action: "write", columns: outcome.ignored ? without(columns, TASK_STATE_COLUMNS) : columns };
  }

  const change: UploadChange<ColumnRow> = { op, id, fields: emptyAsUndefined(columns) as Partial<ColumnRow> };
  const before = stored && (withoutEmpty(stored) as ColumnRow);
  if (table === "settings") {
    const outcome = resolveSettingsUpload(before, change, validateSettings);
    if (outcome.action !== "write") return outcome;
    return { action: "write", columns: op === "put" ? (withoutEmpty(columns) as Columns) : columns };
  }
  const outcome: UploadOutcome<ColumnRow> = resolveUpload(before, change, VALIDATE[table]);
  return outcome.action === "write" ? { action: "write", columns } : outcome;
}

const VALIDATE: Record<Exclude<TableName, "tasks" | "settings">, (row: ColumnRow) => Check> = {
  // Two tags with the same name are fine here: joining a PC's data with an account's
  // brings them (EDGE-CASES.md H4).
  tags: (row) => validateTag(tagFromRow(row)),
  routines: (row) => validateRoutine(routineFromRow(row)),
  protocols: (row) => validateProtocol(protocolFromRow(row)),
  routine_entries: validateEntry,
};

/** An entry's versions are one JSON value: a broken one would break the routine on every device. */
function validateEntry(row: ColumnRow): Check {
  const entry = entryFromRow(row);
  const errors: Issue[] = [];
  if (entry.routineId === "") errors.push(issue("routine_required", "An entry belongs to a routine.", "routineId"));
  if (entry.versions.length === 0) errors.push(issue("versions_required", "The entry has no content.", "versions"));
  for (const version of entry.versions) {
    try {
      errors.push(...validateBlueprint(version).errors);
    } catch {
      errors.push(issue("version_invalid", "The entry's content can't be read.", "versions"));
    }
  }
  return { errors, warnings: [] };
}

function validateSettings(row: ColumnRow): Check {
  if (row.id !== "settings") return { errors: [issue("settings_id", "There's only one settings row.", "id")], warnings: [] };
  const result = editSettings({}, settingsFromRow(row));
  return { errors: result.ok ? [] : result.errors, warnings: [] };
}

// ── Reading a change ─────────────────────────────────────────────────────

interface ParsedChange {
  table: TableName;
  id: string;
  op: "put" | "patch" | "delete";
  columns: Columns;
}

const OPS = { PUT: "put", PATCH: "patch", DELETE: "delete" } as const;

function parseChange(raw: unknown): ParsedChange | ChangeResult {
  if (typeof raw !== "object" || raw === null) return malformed("The change isn't an object.");
  const { op, table, id, data } = raw as Partial<Record<keyof UploadedChange, unknown>>;
  if (typeof op !== "string" || !Object.hasOwn(OPS, op)) return malformed("Unknown operation.");
  if (typeof table !== "string" || !Object.hasOwn(TABLES, table)) return malformed("Unknown table.");
  if (typeof id !== "string" || id === "" || id.includes("\0")) return malformed("The change has no usable id.");
  const name = table as TableName;
  if (op === "DELETE") return { table: name, id, op: "delete", columns: {} };
  if (typeof data !== "object" || data === null || Array.isArray(data)) return malformed("The change has no data.");

  // Only the columns this server knows: a newer app may send more (EDGE-CASES.md L7),
  // and `owner_id` is never the device's to set.
  const columns: Columns = {};
  for (const [column, type] of Object.entries(TABLES[name]) as [string, ColumnType][]) {
    if (!Object.hasOwn(data, column)) continue;
    const value = readValue((data as Record<string, unknown>)[column], type);
    if (value === undefined) return malformed(`"${column}" has a value of the wrong type.`);
    columns[column] = value;
  }
  return { table: name, id, op: OPS[op as keyof typeof OPS], columns };
}

/** The value as its column stores it; undefined when it can't be. */
function readValue(value: unknown, type: ColumnType): SqlValue | undefined {
  if (value === null) return null;
  if (type === "text") {
    if (typeof value === "number") return String(value);
    return typeof value === "string" && !value.includes("\0") ? value : undefined; // Postgres can't hold a NUL
  }
  const number = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  return Number.isInteger(number) ? (number as number) : undefined;
}

const malformed = (message: string): ChangeResult => ({ status: "rejected", code: "malformed", message });

function rejected(errors: Issue[]): ChangeResult {
  return { status: "rejected", code: errors[0]?.code ?? "invalid", message: errors.map((e) => e.message).join(" ") };
}

// ── Writing ──────────────────────────────────────────────────────────────
// Table and column names come from TABLES, never from the request.

async function insertRow(tx: Sql, table: TableName, ownerId: string, id: string, columns: Columns): Promise<void> {
  const names = ["owner_id", "id", ...Object.keys(columns)];
  const marks = names.map((_, i) => `$${i + 1}`).join(", ");
  await tx.query(`INSERT INTO ${table} (${names.join(", ")}) VALUES (${marks})`, [ownerId, id, ...Object.values(columns)]);
}

async function updateRow(tx: Sql, table: TableName, ownerId: string, id: string, columns: Columns): Promise<void> {
  const names = Object.keys(columns);
  if (names.length === 0) return;
  const set = names.map((n, i) => `${n} = $${i + 3}`).join(", ");
  await tx.query(`UPDATE ${table} SET ${set} WHERE owner_id = $1 AND id = $2`, [ownerId, id, ...Object.values(columns)]);
}

/**
 * Postgres refused the value itself (class 22: bad data, class 23: a constraint), so
 * repeating it can't help. Anything else (connection, disk, a deadlock) may pass later.
 */
function refusedForGood(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === "string" && /^2[23]/.test(code);
}

const without = (columns: Columns, names: readonly string[]): Columns =>
  Object.fromEntries(Object.entries(columns).filter(([name]) => !names.includes(name)));
const withoutEmpty = (row: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries(Object.entries(row).filter(([, v]) => v !== null && v !== undefined));
const emptyAsUndefined = (row: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries(Object.entries(row).map(([k, v]) => [k, v ?? undefined]));
