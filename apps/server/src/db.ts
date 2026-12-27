import { readFile, readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { getMigrations } from "better-auth/db/migration";
import type { Auth } from "./auth";

export type SqlValue = string | number | null;

/** The little the server needs from Postgres. Tests put PGlite behind the same shape. */
export interface Sql {
  /** One statement, with `$1`-style parameters. */
  query<T = Record<string, unknown>>(text: string, params?: SqlValue[]): Promise<T[]>;
  /** Several statements at once, without parameters (migration files). */
  exec(text: string): Promise<void>;
}

export interface Database extends Sql {
  /** Commits when `fn` resolves, rolls back when it throws. Resolves only after the commit. */
  transaction<T>(fn: (tx: Sql) => Promise<T>): Promise<T>;
}

/** One connection pool for the whole process (Better Auth and the write API). */
export function createPool(databaseUrl: string): pg.Pool {
  const pool = new pg.Pool({ connectionString: databaseUrl, max: 10 });
  // Postgres restarting drops the idle connections; without a listener that would end the
  // process. The pool opens new ones by itself.
  pool.on("error", (error) => console.error("Lost a database connection:", error.message));
  return pool;
}

export function poolDatabase(pool: pg.Pool): Database {
  const on = (client: pg.Pool | pg.PoolClient): Sql => ({
    query: async <T>(text: string, params: SqlValue[] = []) => (await client.query(text, params)).rows as T[],
    exec: async (text) => {
      await client.query(text);
    },
  });
  return {
    ...on(pool),
    async transaction(fn) {
      const client = await pool.connect();
      let broken: Error | undefined;
      try {
        await client.query("BEGIN");
        const result = await fn(on(client));
        await client.query("COMMIT");
        return result;
      } catch (error) {
        // A connection that can't even roll back is thrown away instead of going back to the pool.
        await client.query("ROLLBACK").catch((e: Error) => {
          broken = e;
        });
        throw error;
      } finally {
        client.release(broken);
      }
    },
  };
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

const MIGRATIONS = fileURLToPath(new URL("../migrations/", import.meta.url));

/**
 * Runs the files in `migrations/` that haven't run yet, in name order, each in its own
 * transaction. A file that already ran anywhere is never edited: a change is a new file.
 * Run it after `migrateAuth` (the app's tables point at `user`).
 */
export async function migrateApp(db: Database): Promise<string[]> {
  await db.exec("CREATE TABLE IF NOT EXISTS app_migrations (name text PRIMARY KEY, ran_at timestamptz NOT NULL DEFAULT now())");
  const done = new Set((await db.query<{ name: string }>("SELECT name FROM app_migrations")).map((r) => r.name));
  const pending = (await readdir(MIGRATIONS)).filter((f) => f.endsWith(".sql") && !done.has(f)).sort();
  for (const name of pending) {
    const sql = await readFile(MIGRATIONS + name, "utf8");
    await db.transaction(async (tx) => {
      await tx.exec(sql);
      await tx.query("INSERT INTO app_migrations (name) VALUES ($1)", [name]);
    });
  }
  return pending;
}
