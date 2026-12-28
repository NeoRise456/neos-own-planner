/**
 * What's being written and isn't saved yet, so it survives the system closing the app. A
 * local-only table: it never syncs, and signing out wipes it with the rest.
 */
import type { Db, Row } from "./db";

export type DraftRepository = ReturnType<typeof draftRepository>;

export function draftRepository(db: Db) {
  return {
    /** Null when there's none, or when it can't be read. */
    async get<T>(id: string): Promise<T | null> {
      const row = await db.getOptional<Row>("SELECT content FROM drafts WHERE id = ?", [id]);
      if (typeof row?.content !== "string") return null;
      try {
        return JSON.parse(row.content) as T;
      } catch {
        return null;
      }
    },

    async save(id: string, content: unknown): Promise<void> {
      const json = JSON.stringify(content);
      await db.writeTransaction(async (tx) => {
        const row = await tx.getOptional("SELECT id FROM drafts WHERE id = ?", [id]);
        if (row) await tx.execute("UPDATE drafts SET content = ? WHERE id = ?", [json, id]);
        else await tx.execute("INSERT INTO drafts (id, content) VALUES (?, ?)", [id, json]);
      });
    },

    async clear(id: string): Promise<void> {
      await db.execute("DELETE FROM drafts WHERE id = ?", [id]);
    },
  };
}
