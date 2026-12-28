/**
 * What PowerSync needs in Postgres: its roles, the publication and its storage database. Safe
 * to run again. In production the `planner-sync-setup` service runs it on every deploy, as the
 * superuser (docker-compose.prod.yml); locally it's `pnpm --filter server sync:setup`, after
 * `migrate`.
 */
import { createPool, poolDatabase } from "../src/db";
import { SYNCED_TABLES, setupReplication, setupStorage, syncPasswords } from "../src/sync-setup";
import { fail } from "./cli";

const databaseUrl = process.env.DATABASE_URL?.trim();
if (!databaseUrl) fail("DATABASE_URL is required");

try {
  const passwords = syncPasswords(process.env, new URL(databaseUrl).hostname);
  const pool = createPool(databaseUrl);
  try {
    const db = poolDatabase(pool);
    await setupReplication(db, passwords);
    await setupStorage(db);
  } finally {
    await pool.end();
  }
  console.log(`PowerSync can read: ${SYNCED_TABLES.join(", ")}`);
} catch (error) {
  fail(error);
}
