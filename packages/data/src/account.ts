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
      };
    },

    /**
     * From now on this data belongs to a user. Only for data that's nobody's: throws if it's
     * already someone else's (EDGE-CASES.md C2).
     */
    async claim(user: { id: string; username: string }, firstUploadTotal: number | null): Promise<void> {
      await db.writeTransaction(async (tx) => {
        const row = await tx.getOptional<Row>("SELECT user_id FROM account_owner WHERE id = ?", [OWNER_ID]);
        if (row && row.user_id !== user.id) throw new Error("This data belongs to another account.");
        if (row) await tx.execute("UPDATE account_owner SET username = ? WHERE id = ?", [user.username, OWNER_ID]);
        else
          await tx.execute("INSERT INTO account_owner (id, user_id, username, first_upload_total) VALUES (?, ?, ?, ?)", [
            OWNER_ID,
            user.id,
            user.username,
            firstUploadTotal,
          ]);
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
