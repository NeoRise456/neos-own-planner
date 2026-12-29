/**
 * Sync rules (phase 7): what's locked without a connection (SYSTEMS.md "With sync on") and
 * how the server settles a change a device uploads (PLAN.md §7 "Write policy", TASK.md
 * "On two devices"). Pure rules: the write API loads the stored row, asks here, writes the
 * result.
 */
import { type Moment, momentToEpoch } from "./dates";
import { type Check, type Issue, issue } from "./result";
import type { StoredSettings } from "./settings";
import { type Task, validateTask } from "./task";

// ── The offline lock ─────────────────────────────────────────────────────

export interface SyncStatus {
  /** Signed in to an account. Without one nothing is locked: there's no other device. */
  signedIn: boolean;
  /** Connected to the server and caught up with it. */
  connected: boolean;
}

export const PLANS_NEED_CONNECTION = "Editing routines and protocols needs a connection.";

/**
 * Routines, their entries and protocols are edited online only: signed in and not
 * connected (or not caught up yet), every change to them is refused. Tasks never are.
 */
export function planEditIssue(status: SyncStatus): Issue | null {
  return status.signedIn && !status.connected ? issue("needs_connection", PLANS_NEED_CONNECTION) : null;
}

export const TAGS_NEED_CONNECTION = "Merging or deleting a tag needs a connection.";

/**
 * Merging or deleting a tag changes the routine entries that have it, so it follows their
 * rule. For every tag, used by an entry or not: offline, this device may not know yet that
 * another one put it on an entry. Making, renaming and recoloring a tag are never locked.
 */
export function tagCleanupIssue(status: SyncStatus): Issue | null {
  return planEditIssue(status) ? issue("needs_connection", TAGS_NEED_CONNECTION) : null;
}

// ── Uploads ──────────────────────────────────────────────────────────────

export type UploadOp = "put" | "patch" | "delete";

/**
 * One uploaded change, in domain terms. `fields` holds only what the device sent: a key
 * present with `undefined` clears that field.
 */
export interface UploadChange<T> {
  op: UploadOp;
  /** The row's id. */
  id: string;
  fields?: Partial<T>;
}

export type UploadOutcome<T> =
  /** Write this row. `ignored`: fields of the change left as they were (an older state). */
  | { action: "write"; row: T; ignored?: (keyof T)[] }
  | { action: "delete" }
  /** Nothing to do: the row is already gone, or was deleted elsewhere (deletes win). */
  | { action: "ignore"; reason: "already_deleted" | "deleted_elsewhere" }
  /** The result would break a rule. The device keeps a copy; the server's version stays. */
  | { action: "reject"; errors: Issue[] };

/**
 * The general rule, for every synced table: the last change to reach the server wins,
 * field by field; deletes win.
 *
 * - delete → deleted (already gone: nothing to do — so replaying a queue is safe)
 * - put on a missing row → created (also a task coming back right after its delete: Undo)
 * - patch on a missing row → ignored: it was deleted elsewhere
 * - put or patch on a stored row → its fields over the stored ones
 *
 * Rows refer to each other by id only, never checked here: replaying a device's queue can
 * bring a task before its routine or tag (no foreign keys, PLAN.md §7).
 */
export function resolveUpload<T extends { id: string }>(
  stored: T | null,
  change: UploadChange<T>,
  validate: (row: T) => Check,
): UploadOutcome<T> {
  if (change.op === "delete") return stored ? { action: "delete" } : { action: "ignore", reason: "already_deleted" };
  if (!stored && change.op === "patch") return { action: "ignore", reason: "deleted_elsewhere" };
  const row = applyFields(stored, change.id, change.fields ?? {});
  return checked(row, validate);
}

/** A task's state: settled together, by `stateAt`. */
const STATE: readonly (keyof Task)[] = ["doneAt", "loggedAt", "cancelledAt", "stateAt"];

/**
 * A task: the general rule, except its **state is one block and the latest action wins**
 * (TASK.md "On two devices"). If the change carries the state, the block with the newer
 * `stateAt` wins, whichever arrives first; an older one leaves the stored state as it is
 * (the rest of the change still applies). The same moment: the one arriving now wins.
 *
 * Changes from before `stateAt` existed (the queue keeps every change since phase 2) have
 * none: they win only while the stored task has none either, field by field as before.
 */
export function resolveTaskUpload(stored: Task | null, change: UploadChange<Task>): UploadOutcome<Task> {
  if (change.op === "delete" || !stored) return resolveUpload(stored, change, validateTask);
  const fields = { ...(change.fields ?? {}) };
  const carriesState = STATE.some((k) => k in fields);
  if (carriesState && !stateWins(fields.stateAt, stored.stateAt)) {
    const ignored = STATE.filter((k) => k in fields);
    for (const k of ignored) delete fields[k];
    const outcome = checked(applyFields(stored, change.id, fields), validateTask);
    return outcome.action === "write" ? { ...outcome, ignored } : outcome;
  }
  return checked(applyFields(stored, change.id, fields), validateTask);
}

function stateWins(incoming: Moment | undefined, stored: Moment | undefined): boolean {
  if (stored === undefined) return true;
  if (incoming === undefined) return false;
  return momentToEpoch(incoming) >= momentToEpoch(stored);
}

/**
 * The settings row: the general rule, but a put (the row's first write on a device) never
 * clears a field — a field it doesn't set means "never changed here", not "back to the
 * default". So a new device, or a PC used without an account, adds its own choices to the
 * account's and leaves the rest. A patch can still put a field back to its default.
 */
export function resolveSettingsUpload<S extends StoredSettings & { id: string }>(
  stored: S | null,
  change: UploadChange<S>,
  validate: (row: S) => Check,
): UploadOutcome<S> {
  if (change.op !== "put") return resolveUpload(stored, change, validate);
  const fields = Object.fromEntries(Object.entries(change.fields ?? {}).filter(([, v]) => v !== undefined)) as Partial<S>;
  return resolveUpload(stored, { op: "put", id: change.id, fields }, validate);
}

function applyFields<T extends { id: string }>(stored: T | null, id: string, fields: Partial<T>): T {
  const row = { ...(stored ?? {}), ...fields, id } as T;
  for (const [k, v] of Object.entries(fields)) if (v === undefined) delete (row as Record<string, unknown>)[k];
  return row;
}

function checked<T>(row: T, validate: (row: T) => Check): UploadOutcome<T> {
  const { errors } = validate(row);
  return errors.length > 0 ? { action: "reject", errors } : { action: "write", row };
}
