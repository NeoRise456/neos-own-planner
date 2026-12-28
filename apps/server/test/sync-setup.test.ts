import { readFile } from "node:fs/promises";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SYNCED_TABLES, setupReplication, syncPasswords } from "../src/sync-setup";
import { type TestServer, startServer } from "./setup";

const PASSWORDS = { replication: "one", storage: "two" };
const synced = [...SYNCED_TABLES].sort();

describe("setupReplication", () => {
  let server: TestServer;
  beforeAll(async () => {
    server = await startServer();
  });
  afterAll(() => server.close());

  const names = async (sql: string) => (await server.db.query<{ name: string }>(sql)).map((r) => r.name).sort();
  const published = () => names("SELECT tablename AS name FROM pg_publication_tables WHERE pubname = 'powersync'");
  const readable = () =>
    names(
      "SELECT c.relname AS name FROM pg_class c WHERE c.relkind = 'r' AND c.relnamespace = 'public'::regnamespace AND has_table_privilege('powersync_role', c.oid, 'SELECT')",
    );

  it("lets PowerSync read the app's tables and nothing else", async () => {
    await setupReplication(server.db, PASSWORDS);
    expect(await published()).toEqual(synced);
    expect(await readable()).toEqual(synced);
    expect(await names("SELECT rolname AS name FROM pg_roles WHERE rolname LIKE 'powersync%' AND rolcanlogin")).toEqual([
      "powersync_role",
      "powersync_storage_user",
    ]);
  });

  it("corrects what was there before", async () => {
    await server.db.exec(`
      GRANT SELECT ON ALL TABLES IN SCHEMA public TO powersync_role;
      ALTER ROLE powersync_role NOREPLICATION;
      DROP PUBLICATION powersync;
      CREATE PUBLICATION powersync FOR ALL TABLES;
    `);
    await setupReplication(server.db, { replication: "it's new", storage: "two" });
    expect(await published()).toEqual(synced);
    expect(await readable()).toEqual(synced);
    expect(await names("SELECT rolname AS name FROM pg_roles WHERE rolname = 'powersync_role' AND rolreplication")).toHaveLength(1);
  });

  it("adds a table missing from the publication", async () => {
    await server.db.query("ALTER PUBLICATION powersync SET TABLE tasks");
    await setupReplication(server.db, PASSWORDS);
    expect(await published()).toEqual(synced);
  });
});

describe("powersync.yaml", () => {
  it("syncs exactly the published tables, each limited to its owner", async () => {
    const yaml = await readFile(new URL("../powersync/powersync.yaml", import.meta.url), "utf8");
    const queries = [...yaml.matchAll(/^ +- SELECT \* FROM (\w+) (.*)$/gm)];
    expect(queries.map((q) => q[1]).sort()).toEqual(synced);
    expect(new Set(queries.map((q) => q[2]))).toEqual(new Set(["WHERE owner_id = auth.user_id()"]));
  });
});

describe("syncPasswords", () => {
  it("has a default on this machine only", () => {
    expect(syncPasswords({}, "localhost")).toEqual({ replication: "powersync", storage: "powersync" });
    expect(() => syncPasswords({}, "planner-postgres")).toThrow(
      /POWERSYNC_REPL_PASSWORD is required[\s\S]*POWERSYNC_STORAGE_PASSWORD is required/,
    );
  });

  it("refuses what would break the connection URL, without showing it", () => {
    const env = { POWERSYNC_REPL_PASSWORD: "a/b@c", POWERSYNC_STORAGE_PASSWORD: "abc123" };
    expect(() => syncPasswords(env, "planner-postgres")).toThrow(/POWERSYNC_REPL_PASSWORD can only/);
    expect(() => syncPasswords(env, "planner-postgres")).not.toThrow(/a\/b@c/);
  });
});
