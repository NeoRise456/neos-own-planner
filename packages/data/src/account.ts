/**
 * What this device knows about its account: whose data it holds, and the changes the server
 * refused. Two local-only tables (`LOCAL_TABLES`), so none of this syncs.
 */
import type { Db, LiveQuery, Row } from "./db";

const OWNER_ID = "owner";

export interface DataOwner {
  userId: string;
  username: string;
  /** While the first upload runs: how many changes it started with. */
  firstUploadTotal: number | null;
  /** Signing out had begun and never finished. */
  signingOut: boolean;
  /** Nothing of this data may have been sent yet (`undoClaim`). */
  undoable: boolean;
}

/** What the device holds, for the question before the first upload. */
export interface LocalCounts {
  tasks: number;
  routines: number;
  protocols: number;
  tags: number;
}

export interface RefusedChange {
  id: string;
  /** The table it was for ("tasks", "settings"…). */
  table: string;
  /** Null when the row had no title (or no longer exists). */
  title: string | null;
  reason: string;
  /** UTC ISO instant. */
  at: string;
}

export type LocalAccount = ReturnType<typeof localAccount>;

export function localAccount(db: Db) {
  const text = (v: unknown) => (typeof v === "string" ? v : "");

  return {
    async owner(): Promise<DataOwner | null> {
      const row = await db.getOptional<Row>("SELECT * FROM account_owner WHERE id = ?", [OWNER_ID]);
      if (!row) return null;
      return {
        userId: text(row.user_id),
        username: text(row.username),
        firstUploadTotal: typeof row.first_upload_total === "number" ? row.first_upload_total : null,
        signingOut: row.signing_out === 1,
        undoable: row.undoable === 1,
      };
    },

    /**
     * From now on this data belongs to a user. Only for data that's nobody's: throws if it's
     * already someone else's (EDGE-CASES.md C2). `undoable`: only for who calls `claimIsFinal`
     * before sending anything. Claiming again changes neither: by then it may have been sent.
     */
    async claim(user: { id: string; username: string }, firstUploadTotal: number | null, undoable = false): Promise<void> {
      await db.writeTransaction(async (tx) => {
        const row = await tx.getOptional<Row>("SELECT user_id FROM account_owner WHERE id = ?", [OWNER_ID]);
        if (row && row.user_id !== user.id) throw new Error("This data belongs to another account.");
        if (row) await tx.execute("UPDATE account_owner SET username = ? WHERE id = ?", [user.username, OWNER_ID]);
        else
          await tx.execute("INSERT INTO account_owner (id, user_id, username, first_upload_total, undoable) VALUES (?, ?, ?, ?, ?)", [
            OWNER_ID,
            user.id,
            user.username,
            firstUploadTotal,
            undoable ? 1 : null,
          ]);
      });
    },

    /**
     * From here on signing in can't be undone. Before the first request that sends anything (with
     * no answer it may have been applied, so afterwards is too late), or once something came down.
     */
    async claimIsFinal(): Promise<void> {
      await db.execute("UPDATE account_owner SET undoable = NULL WHERE id = ?", [OWNER_ID]);
    },

    /**
     * This data is nobody's again, as before `claim`, with every row and every waiting change
     * where it was. Only if none of it was sent and nothing of the account came down (PowerSync's
     * `ps_oplog`; an empty account leaves only `ps_sync_state`): otherwise it stays as it is and
     * says false. Call it with syncing stopped.
     */
    async undoClaim(): Promise<boolean> {
      return db.writeTransaction(async (tx) => {
        const row = await tx.getOptional<Row>(
          `SELECT undoable = 1 AND NOT EXISTS (SELECT 1 FROM ps_oplog) AND NOT EXISTS (SELECT 1 FROM ps_sync_state) AS clean
           FROM account_owner WHERE id = ?`,
          [OWNER_ID],
        );
        if (row?.clean !== 1) return false;
        await tx.execute("DELETE FROM account_owner WHERE id = ?", [OWNER_ID]);
        return true;
      });
    },

    async firstUploadDone(): Promise<void> {
      await db.execute("UPDATE account_owner SET first_upload_total = NULL WHERE id = ?", [OWNER_ID]);
    },

    /** Point of no return of a sign-out: if the app closes now, it finishes when it opens. */
    async markSigningOut(): Promise<void> {
      await db.execute("UPDATE account_owner SET signing_out = 1 WHERE id = ?", [OWNER_ID]);
    },

    /** One-off tasks and saved routine tasks both count as tasks. */
    async counts(): Promise<LocalCounts> {
      const row = await db.getOptional<Row>(
        `SELECT (SELECT count(*) FROM tasks) AS tasks, (SELECT count(*) FROM routines) AS routines,
                (SELECT count(*) FROM protocols) AS protocols, (SELECT count(*) FROM tags) AS tags`,
      );
      const n = (v: unknown) => Number(v ?? 0);
      return { tasks: n(row?.tasks), routines: n(row?.routines), protocols: n(row?.protocols), tags: n(row?.tags) };
    },

    /** Newest first. */
    refused(): LiveQuery<RefusedChange> {
      return {
        sql: "SELECT * FROM unsynced_changes ORDER BY refused_at DESC, id DESC",
        parameters: [],
        mapper: (row) => ({
          id: text(row.id),
          table: text(row.table_name),
          title: text(row.title) || null,
          reason: text(row.reason),
          at: text(row.refused_at),
        }),
      };
    },

    async dismissRefused(id: string): Promise<void> {
      await db.execute("DELETE FROM unsynced_changes WHERE id = ?", [id]);
    },
  };
}
