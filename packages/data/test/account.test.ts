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
    expect(await local.owner()).toEqual({ userId: "u1", username: "neo", firstUploadTotal: 12, signingOut: false });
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
    expect(await local.owner()).toEqual({ userId: "u1", username: "neo2", firstUploadTotal: 5, signingOut: false });
  });

  test("the first upload ends, and a sign-out is remembered", async () => {
    const local = localAccount(testDb());
    await local.claim(neo, 5);
    await local.firstUploadDone();
    await local.markSigningOut();
    expect(await local.owner()).toMatchObject({ firstUploadTotal: null, signingOut: true });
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
