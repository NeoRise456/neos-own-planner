/**
 * Development only (`pnpm --filter server sync:setup`): what PowerSync needs in the local
 * Postgres — its roles, the publication and its storage database. Run it after `migrate`;
 * safe to run again (a new synced table is added). Production does the same by hand, with
 * real passwords: docs/SERVER-SETUP.md §6.2.
 */
import { TABLES } from "@planner/data/schema";
import { loadConfig } from "../src/config";
import { createPool } from "../src/db";
import { fail } from "./cli";

const DEV_PASSWORD = "powersync"; // the one in docker-compose.yml
const tables = Object.keys(TABLES).join(", ");

const { databaseUrl } = loadConfig();
if (!["localhost", "127.0.0.1"].includes(new URL(databaseUrl).hostname)) {
  fail("sync:setup is only for the local development database.");
}
const pool = createPool(databaseUrl);
const exists = async (sql: string) => (await pool.query(sql)).rowCount !== 0;

try {
  if (!(await exists("SELECT 1 FROM pg_roles WHERE rolname = 'powersync_role'"))) {
    await pool.query(`CREATE ROLE powersync_role WITH REPLICATION BYPASSRLS LOGIN PASSWORD '${DEV_PASSWORD}'`);
  }
  // Only the app's tables: Better Auth's hold sessions and signing keys.
  await pool.query(`GRANT SELECT ON ${tables} TO powersync_role`);
  const verb = (await exists("SELECT 1 FROM pg_publication WHERE pubname = 'powersync'")) ? "ALTER PUBLICATION powersync SET" : "CREATE PUBLICATION powersync FOR";
  await pool.query(`${verb} TABLE ${tables}`);
  if (!(await exists("SELECT 1 FROM pg_roles WHERE rolname = 'powersync_storage_user'"))) {
    await pool.query(`CREATE ROLE powersync_storage_user LOGIN PASSWORD '${DEV_PASSWORD}'`);
  }
  if (!(await exists("SELECT 1 FROM pg_database WHERE datname = 'powersync_storage'"))) {
    await pool.query("CREATE DATABASE powersync_storage");
  }
  await pool.query("GRANT CREATE ON DATABASE powersync_storage TO powersync_storage_user");
  console.log(`PowerSync can read: ${tables}`);
} catch (error) {
  fail(error);
} finally {
  await pool.end();
}
