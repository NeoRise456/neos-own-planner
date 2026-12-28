/**
 * Sends the upload queue to `/api/upload`: the same rules as the desktop's
 * `apps/desktop/src-tauri/src/sync.rs`, for the apps that sync from TypeScript. The rules that
 * decide a conflict are the server's; nothing is decided here.
 */
import { type Db, TASK_STATE_COLUMNS } from "@planner/data";
import type { AccountUser } from "./account";
import { NOT_UNDERSTOOD, type SyncServer, answeredWith, isOk } from "./sync-server";

/** One change of PowerSync's queue (its `CrudEntry`). */
export interface QueuedChange {
  clientId: number;
  /** "PUT" | "PATCH" | "DELETE" */
  op: string;
  table: string;
  id: string;
  /** An update carries only the columns whose value changed. */
  opData?: Record<string, unknown>;
}

export interface UploadQueue {
  /** The queue's transactions, oldest first. Completing one also completes those before it. */
  getCrudTransactions(): AsyncIterable<{ crud: QueuedChange[]; complete(): Promise<void> }, unknown>;
}

/** Never put one in a log or an error. */
export interface Session {
  user: AccountUser;
  token: string;
}

/** Changes in one request. The server takes 1000; fewer lets a long first upload advance. */
export const MAX_CHANGES = 500;
/** The server takes 10 MB; a change bigger than this just travels alone. */
export const MAX_BYTES = 4 * 1024 * 1024;

interface Outgoing {
  entry: QueuedChange;
  json: string;
}
interface Refused {
  entry: QueuedChange;
  reason: string;
}

/**
 * Sends the oldest changes of the queue. PowerSync calls it again until nothing is left.
 * `ended`: the server no longer takes this session; returns the error to stop with.
 */
export async function sendOldest(
  db: Db & UploadQueue,
  server: SyncServer,
  session: Session,
  ended: (session: Session) => Error,
  stop: AbortSignal,
): Promise<void> {
  const queued: QueuedChange[] = [];
  let last: { complete(): Promise<void> } | null = null;
  const transactions = db.getCrudTransactions()[Symbol.asyncIterator]();
  while (queued.length < MAX_CHANGES) {
    const next = await transactions.next();
    if (next.done) break;
    queued.push(...next.value.crud);
    last = next.value;
  }
  if (!last) return;
  const changes: Outgoing[] = (await wholeStates(db, queued)).map((entry) => ({ entry, json: toJson(entry) }));

  const refused: Refused[] = [];
  for (const [from, to] of split(changes.map((c) => utf8Length(c.json)))) {
    await send(changes.slice(from, to), refused);
  }

  // Written down before the queue forgets them: a change is never lost in silence. If the app
  // dies in between, they're sent again and refused again, under the same id.
  if (refused.length > 0) await keepRefused(db, refused);
  await last.complete();

  /** Sends some changes, in order, adding the ones refused for good to `refused`. */
  async function send(part: Outgoing[], refused: Refused[]): Promise<void> {
    const answer = await server.upload(session.token, session.user.id, part.map((c) => c.json), stop);
    // 409: the token is another user's. Neither will ever work: sign in again.
    if (answer.status === 401 || answer.status === 409) throw ended(session);
    if (answer.status === 413) {
      if (part.length === 1) return void refused.push({ entry: part[0]!.entry, reason: "It's too big for the server." });
      const half = Math.floor(part.length / 2);
      await send(part.slice(0, half), refused);
      return send(part.slice(half), refused);
    }
    if (!isOk(answer.status)) throw new Error(answeredWith(answer.status));

    const results = (answer.body as { results?: unknown } | undefined)?.results;
    if (!Array.isArray(results)) throw new Error(NOT_UNDERSTOOD);
    if (results.length !== part.length) throw new Error("The server didn't answer for every change.");
    (results as { status?: unknown; message?: unknown }[]).forEach((result, i) => {
      if (typeof result?.status !== "string") throw new Error(NOT_UNDERSTOOD);
      if (result.status !== "rejected") return;
      refused.push({ entry: part[i]!.entry, reason: typeof result.message === "string" ? result.message : "The server refused it." });
    });
  }
}

const toJson = ({ op, table, id, opData }: QueuedChange) => JSON.stringify({ op, table, id, data: opData ?? null });

/**
 * A task's state travels whole, because the server settles it as one block (TASK.md "On two
 * devices"). The queue leaves out what didn't change: an untick within the same minute would go
 * without its `state_at` and lose, and a tick wouldn't say that the task isn't cancelled.
 *
 * What's missing comes from the row as it is now: PowerSync applies no download while changes
 * wait, so it's the latest action on this device. An earlier change then already carries the final
 * state, which the later ones repeat. It works for whatever was queued before, months ago too.
 */
async function wholeStates(db: Db, changes: QueuedChange[]): Promise<QueuedChange[]> {
  const carriesState = ({ table, opData }: QueuedChange) => table === "tasks" && !!opData && TASK_STATE_COLUMNS.some((c) => c in opData);
  const ids = [...new Set(changes.filter(carriesState).map((c) => c.id))];
  if (ids.length === 0) return changes;
  const rows = await db.getAll<{ id: string }>(
    `SELECT id, ${TASK_STATE_COLUMNS.join(", ")} FROM tasks WHERE id IN (SELECT value FROM json_each(?))`,
    [JSON.stringify(ids)],
  );
  const now = new Map(rows.map(({ id, ...state }) => [id, state]));
  const empty = Object.fromEntries(TASK_STATE_COLUMNS.map((c) => [c, null]));
  return changes.map((change) => {
    if (!carriesState(change)) return change;
    const state = now.get(change.id);
    if (state) return { ...change, opData: { ...change.opData, ...state } };
    // Deleted since. A new row only leaves out what's empty; half a state of one that's about to
    // go would only be refused, and shown as lost work.
    if (change.op === "PUT") return { ...change, opData: { ...empty, ...change.opData } };
    return { ...change, opData: Object.fromEntries(Object.entries(change.opData!).filter(([c]) => !(c in empty))) };
  });
}

/** Bytes this text takes when sent (not every engine has `TextEncoder`). */
export function utf8Length(text: string): number {
  let bytes = text.length;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    // The two halves of an emoji count 2 each.
    if (code > 0x7f) bytes += code > 0x7ff && (code < 0xd800 || code > 0xdfff) ? 2 : 1;
  }
  return bytes;
}

/**
 * Where to cut a list of changes, given their sizes, so each request stays within the limits.
 * Always in order, and a change alone is never too much.
 */
export function split(sizes: number[]): [from: number, to: number][] {
  const parts: [number, number][] = [];
  let from = 0;
  let bytes = 0;
  sizes.forEach((size, i) => {
    if (i > from && (i - from >= MAX_CHANGES || bytes + size > MAX_BYTES)) {
      parts.push([from, i]);
      from = i;
      bytes = 0;
    }
    bytes += size;
  });
  if (from < sizes.length) parts.push([from, sizes.length]);
  return parts;
}

// ── Refused changes ──

const TITLE: Record<string, string> = {
  tasks: "SELECT title FROM tasks WHERE id = ?",
  routines: "SELECT title FROM routines WHERE id = ?",
  protocols: "SELECT title FROM protocols WHERE id = ?",
  tags: "SELECT name AS title FROM tags WHERE id = ?",
  // An entry's title is in its versions; the last one is today's.
  routine_entries: "SELECT json_extract(versions, '$[#-1].title') AS title FROM routine_entries WHERE id = ? AND json_valid(versions)",
};

/** Keeps the refused changes in `unsynced_changes`, a table of this device only. */
async function keepRefused(db: Db, refused: Refused[]): Promise<void> {
  await db.writeTransaction(async (tx) => {
    for (const { entry, reason } of refused) {
      const id = String(entry.clientId);
      // The title as it is now: the change itself may only carry the edited column. A row
      // that's already gone from here leaves the one in the change.
      const sql = TITLE[entry.table];
      const row = sql ? await tx.getOptional<{ title: string | null }>(sql, [entry.id]) : null;
      const sent = entry.opData?.title ?? entry.opData?.name;
      const title = row?.title ?? (typeof sent === "string" ? sent : null);
      await tx.execute("DELETE FROM unsynced_changes WHERE id = ?", [id]);
      await tx.execute(
        `INSERT INTO unsynced_changes (id, table_name, row_id, title, reason, refused_at)
         VALUES (?, ?, ?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`,
        [id, entry.table, entry.id, title, reason],
      );
    }
  });
}
