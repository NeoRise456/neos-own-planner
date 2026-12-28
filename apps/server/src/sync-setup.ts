import pg from "pg";
import { TABLES } from "@planner/data/schema";
import type { Database } from "./db";

/** The tables PowerSync may read: the app's, never Better Auth's (sessions, signing keys). */
export const SYNCED_TABLES = Object.keys(TABLES);

export interface SyncPasswords {
  /** Of `powersync_role`, which reads the changes. */
  replication: string;
  /** Of `powersync_storage_user`, which owns what PowerSync keeps for itself. */
  storage: string;
}

/** Used when nothing is set, on this machine only. The same one is in docker-compose.yml. */
const DEV_PASSWORD = "powersync";

/** The passwords of PowerSync's two roles, from the environment. */
export function syncPasswords(env: Record<string, string | undefined>, databaseHost: string): SyncPasswords {
  const local = ["localhost", "127.0.0.1"].includes(databaseHost);
  const problems: string[] = [];
  const read = (name: string): string => {
    const value = env[name]?.trim() || (local ? DEV_PASSWORD : "");
    if (!value) problems.push(`${name} is required`);
    // PowerSync gets it inside a connection URL, where other characters would break it.
    else if (!/^[\w.~-]+$/.test(value)) problems.push(`${name} can only have letters and digits (openssl rand -hex 32)`);
    return value;
  };
  const passwords = { replication: read("POWERSYNC_REPL_PASSWORD"), storage: read("POWERSYNC_STORAGE_PASSWORD") };
  if (problems.length > 0) throw new Error(`Invalid sync settings:\n- ${problems.join("\n- ")}`);
  return passwords;
}

/**
 * PowerSync's roles, what it may read, and the publication, on the app's database. Needs a
 * superuser and the app's tables (`migrate`). Running it again brings everything to this same
 * state, whatever was there: other passwords, a role made by hand, a table added since.
 */
export async function setupReplication(db: Database, passwords: SyncPasswords): Promise<void> {
  const tables = SYNCED_TABLES.join(", ");
  await db.transaction(async (tx) => {
    const exists = async (sql: string) => (await tx.query(sql)).length > 0;
    const role = async (name: string, attributes: string, password: string) => {
      const verb = (await exists(`SELECT 1 FROM pg_roles WHERE rolname = '${name}'`)) ? "ALTER" : "CREATE";
      await tx.query(`${verb} ROLE ${name} WITH LOGIN ${attributes} PASSWORD ${pg.escapeLiteral(password)}`);
    };
    await role("powersync_role", "REPLICATION BYPASSRLS", passwords.replication);
    await role("powersync_storage_user", "", passwords.storage);

    await tx.query("REVOKE ALL ON ALL TABLES IN SCHEMA public FROM powersync_role");
    await tx.query(`GRANT SELECT ON ${tables} TO powersync_role`);

    // One made FOR ALL TABLES can't be narrowed down, only made again.
    if (await exists("SELECT 1 FROM pg_publication WHERE pubname = 'powersync' AND puballtables")) {
      await tx.query("DROP PUBLICATION powersync");
    }
    const publication = await exists("SELECT 1 FROM pg_publication WHERE pubname = 'powersync'");
    await tx.query(`${publication ? "ALTER PUBLICATION powersync SET" : "CREATE PUBLICATION powersync FOR"} TABLE ${tables}`);
  });
}

/** The database PowerSync keeps its own data in. Apart, because a database can't be made in a transaction. */
export async function setupStorage(db: Database): Promise<void> {
  if ((await db.query("SELECT 1 FROM pg_database WHERE datname = 'powersync_storage'")).length === 0) {
    await db.query("CREATE DATABASE powersync_storage");
  }
  await db.query("GRANT CREATE ON DATABASE powersync_storage TO powersync_storage_user");
}
