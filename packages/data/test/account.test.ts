import { describe, expect, test } from "vitest";
import { localAccount, runQuery } from "../src/index";
import { schema } from "../src/powersync-schema";
import { testDb } from "./sqlite";

const neo = { id: "u1", username: "neo" };

describe("whose data this is", () => {
  test("nobody's until it's claimed", async () => {
    const local = localAccount(testDb());
    expect(await local.owner()).toBeNull();
    await local.claim(neo, 12);
    expect(await local.owner()).toEqual({ userId: "u1", username: "neo", firstUploadTotal: 12, signingOut: false, undoable: false });
  });

  test("another account can't take it", async () => {
    const local = localAccount(testDb());
    await local.claim(neo, null);
    await expect(local.claim({ id: "u2", username: "ana" }, null)).rejects.toThrow("another account");
    expect((await local.owner())?.userId).toBe("u1");
  });

  test("the same account again keeps the row and takes its new username", async () => {
    const local = localAccount(testDb());
    await local.claim(neo, 5);
    await local.claim({ id: "u1", username: "neo2" }, null);
    expect(await local.owner()).toEqual({ userId: "u1", username: "neo2", firstUploadTotal: 5, signingOut: false, undoable: false });
  });

  test("the first upload ends, and a sign-out is remembered", async () => {
    const local = localAccount(testDb());
    await local.claim(neo, 5);
    await local.firstUploadDone();
    await local.markSigningOut();
    expect(await local.owner()).toMatchObject({ firstUploadTotal: null, signingOut: true });
  });
});

describe("undoing a claim", () => {
  async function claimed(undoable = true) {
    const db = testDb();
    await db.execute("CREATE TABLE ps_oplog (op_id INTEGER)");
    await db.execute("CREATE TABLE ps_sync_state (priority INTEGER)");
    await db.execute("INSERT INTO tasks (id, title) VALUES ('a', 'A')");
    const local = localAccount(db);
    await local.claim(neo, 1, undoable);
    return { db, local };
  }

  test("with nothing sent and nothing received, the data is nobody's again", async () => {
    const { db, local } = await claimed();
    expect(await local.undoClaim()).toBe(true);
    expect(await local.owner()).toBeNull();
    expect((await local.counts()).tasks).toBe(1);
    await local.claim({ id: "u2", username: "ana" }, null);
    expect((await local.owner())?.userId).toBe("u2");
    expect(db.writes.map((w) => w.sql).filter((sql) => sql.includes("tasks"))).toHaveLength(1);
  });

  test("not once an upload may have left, nor by claiming again afterwards", async () => {
    const { local } = await claimed();
    await local.claimIsFinal();
    expect(await local.undoClaim()).toBe(false);
    await local.claim(neo, null, true);
    expect(await local.undoClaim()).toBe(false);
    expect(await local.owner()).toMatchObject({ userId: "u1", firstUploadTotal: 1, undoable: false });
  });

  test.each(["ps_oplog", "ps_sync_state"])("not once something of the account is here (%s)", async (table) => {
    const { db, local } = await claimed();
    await db.execute(`INSERT INTO ${table} VALUES (1)`);
    expect(await local.undoClaim()).toBe(false);
    expect(await local.owner()).toMatchObject({ userId: "u1" });
  });

  test("not where it was never promised (the desktop), nor with nobody's data", async () => {
    const { local } = await claimed(false);
    expect(await local.undoClaim()).toBe(false);
    const db = testDb();
    await db.execute("CREATE TABLE ps_oplog (op_id INTEGER)");
    await db.execute("CREATE TABLE ps_sync_state (priority INTEGER)");
    expect(await localAccount(db).undoClaim()).toBe(false);
  });
});

test("counts what the device holds", async () => {
  const db = testDb();
  await db.execute("INSERT INTO tasks (id, title) VALUES ('a', 'A'), ('b', 'B')");
  await db.execute("INSERT INTO tags (id, name) VALUES ('t', 'uni')");
  expect(await localAccount(db).counts()).toEqual({ tasks: 2, routines: 0, protocols: 0, tags: 1 });
});

test("lists the refused changes, newest first, until dismissed", async () => {
  const db = testDb();
  const local = localAccount(db);
  await db.execute(
    `INSERT INTO unsynced_changes (id, table_name, row_id, title, reason, refused_at) VALUES
     ('1', 'tasks', 'a', 'Essay', 'The deadline is before the start.', '2026-12-26T10:00:00.000Z'),
     ('2', 'settings', 'settings', NULL, 'No.', '2026-12-26T11:00:00.000Z')`,
  );
  expect(await runQuery(db, local.refused())).toEqual([
    { id: "2", table: "settings", title: null, reason: "No.", at: "2026-12-26T11:00:00.000Z" },
    { id: "1", table: "tasks", title: "Essay", reason: "The deadline is before the start.", at: "2026-12-26T10:00:00.000Z" },
  ]);
  await local.dismissRefused("2");
  expect((await runQuery(db, local.refused())).map((r) => r.id)).toEqual(["1"]);
});

test("the device's own tables never upload", () => {
  const localOnly = Object.fromEntries(schema.tables.map((t) => [t.name, t.localOnly]));
  expect(localOnly).toMatchObject({ account_owner: true, unsynced_changes: true, tasks: false, settings: false });
});
