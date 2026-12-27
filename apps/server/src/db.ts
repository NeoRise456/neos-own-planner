import pg from "pg";
import { getMigrations } from "better-auth/db/migration";
import type { Auth } from "./auth";

/** One connection pool for the whole process (Better Auth and, later, the write API). */
export function createPool(databaseUrl: string): pg.Pool {
  return new pg.Pool({ connectionString: databaseUrl, max: 10 });
}

/**
 * Creates or updates Better Auth's tables (`user`, `session`, `account`,
 * `verification`, `jwks`, `rateLimit`). Only adds tables and columns, never drops.
 * Returns what it changed, for the log.
 */
export async function migrateAuth(auth: Auth): Promise<string[]> {
  const { toBeCreated, toBeAdded, runMigrations } = await getMigrations(auth.options);
  const changes = [
    ...toBeCreated.map((t) => `create table ${t.table}`),
    ...toBeAdded.map((t) => `add to ${t.table}: ${Object.keys(t.fields).join(", ")}`),
  ];
  await runMigrations();
  return changes;
}
