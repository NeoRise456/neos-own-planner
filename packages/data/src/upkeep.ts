/**
 * One-time fixes run when the database opens. Each is safe to run every time: it only
 * touches rows that still need it.
 */
import type { Db } from "./db";

/**
 * Tasks from before phase 7 have no `state_at` (TASK.md "On two devices"): give each
 * done or cancelled one the moment of its last action — when it was ticked or cancelled.
 * Must run before the first upload. `updated_at` is left alone: nothing was edited.
 */
export async function fillStateAt(db: Db): Promise<void> {
  await db.writeTransaction((tx) =>
    tx.execute(
      `UPDATE tasks SET state_at = COALESCE(logged_at, cancelled_at, done_at)
       WHERE state_at IS NULL AND COALESCE(logged_at, cancelled_at, done_at) IS NOT NULL`,
    ),
  );
}
