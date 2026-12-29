import { TABLES } from "@planner/data/schema";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChangeResult, UploadedChange } from "../src/upload";
import { bearer, startServer, type TestServer } from "./setup";

const PASSWORD = "correct horse battery";
let server: TestServer;
let neo: Account;
let ana: Account;

interface Account {
  id: string;
  token: string;
}

async function account(username: string): Promise<Account> {
  const { id } = await server.createAccount({ username, email: `${username}@example.test`, password: PASSWORD });
  const res = await server.signIn(username, PASSWORD, server.newIp());
  return { id, token: res.headers.get("set-auth-token")! };
}

beforeAll(async () => {
  server = await startServer();
  neo = await account("neo");
  ana = await account("ana");
});
afterAll(() => server.close());
beforeEach(async () => {
  for (const table of Object.keys(TABLES)) await server.db.exec(`DELETE FROM ${table}`);
});

const post = (token: string | null, body: unknown) =>
  server.request("/api/upload", {
    method: "POST",
    headers: { "content-type": "application/json", ...(token ? bearer(token) : {}) },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

async function upload(who: Account, ...changes: unknown[]): Promise<ChangeResult[]> {
  const res = await post(who.token, { owner: who.id, changes });
  expect(res.status).toBe(200);
  return ((await res.json()) as { results: ChangeResult[] }).results;
}

const statuses = (results: ChangeResult[]) => results.map((r) => r.status);
const rows = (table: string, who: Account = neo) =>
  server.db.query<Record<string, unknown>>(`SELECT * FROM ${table} WHERE owner_id = $1 ORDER BY id`, [who.id]);

const put = (table: string, id: string, data: object): UploadedChange => ({ op: "PUT", table, id, data: { ...data } });
const patch = (table: string, id: string, data: object): UploadedChange => ({ op: "PATCH", table, id, data: { ...data } });
const del = (table: string, id: string): UploadedChange => ({ op: "DELETE", table, id });

const done = (at: string) => ({ done_at: at, logged_at: at, cancelled_at: null, state_at: at });
const cancelled = (at: string) => ({ done_at: null, logged_at: null, cancelled_at: at, state_at: at });
const T1 = "2026-12-20T10:00-05:00";
const T2 = "2026-12-20T11:00-05:00";

describe("the tables", () => {
  it("have the app's columns, plus the owner", async () => {
    for (const [table, columns] of Object.entries(TABLES)) {
      const found = await server.db.query<{ column_name: string; data_type: string }>(
        "SELECT column_name, data_type FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1",
        [table],
      );
      const types = Object.fromEntries(found.map((c) => [c.column_name, c.data_type]));
      expect(types).toEqual({ owner_id: "text", id: "text", ...columns });
    }
  });
});

describe("who may upload", () => {
  it("needs a session: 401", async () => {
    expect((await post(null, { owner: neo.id, changes: [] })).status).toBe(401);
    expect((await post("made-up", { owner: neo.id, changes: [] })).status).toBe(401);
  });

  it("refuses data that belongs to another account: 409, nothing written", async () => {
    const res = await post(ana.token, { owner: neo.id, changes: [put("tasks", "t1", { title: "Neo's" })] });
    expect(res.status).toBe(409);
    expect(await rows("tasks", ana)).toEqual([]);
    expect(await rows("tasks", neo)).toEqual([]);
  });

  it("takes the owner from the session, never from the change", async () => {
    await upload(neo, put("tasks", "t1", { title: "Mine", owner_id: ana.id }));
    expect(await rows("tasks", ana)).toEqual([]);
    expect(await rows("tasks", neo)).toMatchObject([{ id: "t1", owner_id: neo.id }]);
  });

  it("keeps accounts apart even with the same ids", async () => {
    await upload(neo, put("tasks", "same", { title: "Neo's" }), put("settings", "settings", { before_start: 5 }));
    expect(statuses(await upload(ana, put("tasks", "same", { title: "Ana's" }), put("settings", "settings", { before_start: 20 })))).toEqual(["applied", "applied"]);
    await upload(ana, del("tasks", "same"));
    expect(await rows("tasks", neo)).toMatchObject([{ title: "Neo's" }]);
    expect(await rows("settings", neo)).toMatchObject([{ before_start: 5 }]);
  });
});

describe("applying changes", () => {
  it("creates, edits only the columns sent, and deletes", async () => {
    await upload(neo, put("tasks", "t1", { title: "Essay", notes: "long", tag_ids: "[]" }));
    await upload(neo, patch("tasks", "t1", { title: "Essay 2" }));
    expect(await rows("tasks")).toMatchObject([{ title: "Essay 2", notes: "long" }]);
    await upload(neo, patch("tasks", "t1", { notes: null }));
    expect(await rows("tasks")).toMatchObject([{ title: "Essay 2", notes: null }]);
    await upload(neo, del("tasks", "t1"));
    expect(await rows("tasks")).toEqual([]);
  });

  it("is safe to repeat: the same upload twice gives the same rows", async () => {
    const changes = [
      put("tags", "g1", { name: "uni", color: "blue" }),
      put("tasks", "t1", { title: "Essay", tag_ids: '["g1"]' }),
      patch("tasks", "t1", { title: "Essay, final" }),
      put("tasks", "t2", { title: "Gone soon" }),
      del("tasks", "t2"),
    ];
    await upload(neo, ...changes);
    const first = [await rows("tasks"), await rows("tags")];
    expect(statuses(await upload(neo, ...changes))).not.toContain("rejected");
    expect([await rows("tasks"), await rows("tags")]).toEqual(first);
  });

  it("deleting what isn't there, or editing what was deleted, is ignored (deletes win)", async () => {
    expect(await upload(neo, del("tasks", "never"), patch("tasks", "never", { title: "x" }))).toEqual([
      { status: "ignored", code: "already_deleted" },
      { status: "ignored", code: "deleted_elsewhere" },
    ]);
  });

  it("a task may come back right after its delete (Undo)", async () => {
    await upload(neo, put("tasks", "t1", { title: "Essay" }), del("tasks", "t1"), put("tasks", "t1", { title: "Essay" }));
    expect(await rows("tasks")).toMatchObject([{ title: "Essay" }]);
  });

  it("accepts a task before its routine, protocol or tag", async () => {
    const early = { title: "Gym", tag_ids: '["g9"]', protocol_id: "p9", routine_entry_id: "e9", occurrence_date: "2026-12-20", occurrence_slot: 1, start_date: "2026-12-20" };
    expect(statuses(await upload(neo, put("tasks", "t1", early)))).toEqual(["applied"]);
  });

  it("accepts two tags with the same name (a PC's data joining an account's)", async () => {
    expect(statuses(await upload(neo, put("tags", "a", { name: "uni", color: "blue" }), put("tags", "b", { name: "Uni", color: "red" })))).toEqual(["applied", "applied"]);
  });
});

describe("merging or deleting a tag that a routine uses", () => {
  const version = (from: string, tags: string[]) => ({ from, title: "Gym", tags, rule: { freq: "daily", interval: 1 }, perDay: { kind: "times", times: [{}] } });
  const versions = (...tags: string[][]) => JSON.stringify(tags.map((t, i) => version(`2026-12-${10 + i}`, t)));

  it("the tasks, every version of the entry and the tag change together, and Undo brings them back", async () => {
    await upload(neo, put("tags", "sport", { name: "Sport", color: "moss" }), put("tags", "health", { name: "Health", color: "sky" }));
    await upload(neo, put("routine_entries", "e", { routine_id: "r", versions: versions(["sport"], ["health", "sport"]) }), put("tasks", "t", { title: "Run", tag_ids: '["sport"]' }));

    const merge = [patch("tasks", "t", { tag_ids: '["health"]' }), patch("routine_entries", "e", { versions: versions(["health"], ["health"]) }), del("tags", "sport")];
    expect(statuses(await upload(neo, ...merge))).toEqual(["applied", "applied", "applied"]);
    expect((await rows("routine_entries"))[0]).toMatchObject({ routine_id: "r", versions: versions(["health"], ["health"]) });
    expect((await rows("tasks"))[0]).toMatchObject({ title: "Run", tag_ids: '["health"]' });
    expect((await rows("tags")).map((t) => t.id)).toEqual(["health"]);

    await upload(neo, patch("routine_entries", "e", { versions: versions([], []) }), del("tags", "health"));
    const undo = [put("tags", "health", { name: "Health", color: "sky" }), patch("routine_entries", "e", { versions: versions(["health"], ["health"]) })];
    expect(statuses(await upload(neo, ...undo))).toEqual(["applied", "applied"]);
    expect((await rows("routine_entries"))[0]).toMatchObject({ versions: versions(["health"], ["health"]) });
  });
});

describe("a task's state: the latest action wins", () => {
  beforeEach(() => upload(neo, put("tasks", "t1", { title: "Essay" })));

  it("whichever arrives first", async () => {
    await upload(neo, patch("tasks", "t1", done(T2)));
    // Cancelled earlier on a phone that was offline: arrives later, loses.
    expect(statuses(await upload(neo, patch("tasks", "t1", { ...cancelled(T1), notes: "from the phone" })))).toEqual(["applied"]);
    expect(await rows("tasks")).toMatchObject([{ done_at: T2, cancelled_at: null, state_at: T2, notes: "from the phone" }]);
  });

  it("a newer one replaces the whole block", async () => {
    await upload(neo, patch("tasks", "t1", done(T1)));
    await upload(neo, patch("tasks", "t1", cancelled(T2)));
    expect(await rows("tasks")).toMatchObject([{ done_at: null, logged_at: null, cancelled_at: T2, state_at: T2 }]);
  });
});

/**
 * PowerSync's queue holds only the columns that changed (`sync.rs`'s test sees it in the real
 * one), and it has held every change since long before there was an account.
 */
describe("a device's old queue", () => {
  const queue = (...changes: UploadedChange[]) => [put("tasks", "t1", { title: "Gym" }), ...changes];
  const state = async () => {
    const [{ done_at, logged_at, cancelled_at, state_at }] = (await rows("tasks")) as [Record<string, unknown>];
    return { done_at, logged_at, cancelled_at, state_at };
  };
  const tick = patch("tasks", "t1", { done_at: T1, logged_at: T1, state_at: T1 });
  const untick = { done_at: null, logged_at: null }; // the same minute: `state_at` didn't change
  const open = { done_at: null, logged_at: null, cancelled_at: null, state_at: T1 };

  it("as it is, loses an untick made in the same minute", async () => {
    await upload(neo, ...queue(tick, patch("tasks", "t1", untick)));
    expect(await state()).toEqual(done(T1));
  });

  it("with the state whole, as devices send it, ends like the device", async () => {
    const changes = queue(patch("tasks", "t1", open), patch("tasks", "t1", open));
    expect(statuses(await upload(neo, ...changes))).toEqual(["applied", "applied", "applied"]);
    expect(await state()).toEqual(open);
    // Cut off and sent again: the same.
    await upload(neo, ...changes);
    expect(await state()).toEqual(open);
  });

  it("a tick after another device's cancel needs to say that it isn't cancelled", async () => {
    const elsewhere = queue(patch("tasks", "t1", cancelled(T1)));
    await upload(neo, ...elsewhere);
    const { cancelled_at: _, ...partial } = done(T2);
    await upload(neo, patch("tasks", "t1", partial));
    expect(await state()).toEqual(cancelled(T1));
    await upload(neo, patch("tasks", "t1", done(T2)));
    expect(await state()).toEqual(done(T2));
  });
});

describe("settings", () => {
  it("a device's first write adds its choices and keeps the account's", async () => {
    await upload(neo, put("settings", "settings", { utc_offset: -300, before_start: 10 }));
    await upload(neo, put("settings", "settings", { before_start: 15, utc_offset: null }));
    expect(await rows("settings")).toMatchObject([{ utc_offset: -300, before_start: 15 }]);
    await upload(neo, patch("settings", "settings", { before_start: null }));
    expect(await rows("settings")).toMatchObject([{ utc_offset: -300, before_start: null }]);
  });

  it("has only one row", async () => {
    expect(statuses(await upload(neo, put("settings", "other", { before_start: 10 })))).toEqual(["rejected"]);
  });
});

describe("a change that can never work", () => {
  it("is rejected with a reason, and the rest still applies", async () => {
    const results = await upload(
      neo,
      put("tasks", "t1", { title: "First" }),
      put("tasks", "bad", { title: "  " }),
      put("tasks", "t2", { title: "Last" }),
    );
    expect(statuses(results)).toEqual(["applied", "rejected", "applied"]);
    expect(results[1]).toMatchObject({ code: "title_required", message: "The title can't be empty." });
    expect((await rows("tasks")).map((r) => r.id)).toEqual(["t1", "t2"]);
  });

  it.each<[string, unknown]>([
    ["not an object", 7],
    ["an unknown operation", { op: "MERGE", table: "tasks", id: "x", data: {} }],
    ["an unknown table", put("user", "x", { name: "x" })],
    ["a table name from Object's prototype", put("constructor", "x", {})],
    ["no id", { op: "PUT", table: "tasks", data: { title: "x" } }],
    ["no data", { op: "PUT", table: "tasks", id: "x" }],
    ["a wrong type", put("tasks", "x", { title: { a: 1 } })],
    ["text in a number", put("tasks", "x", { title: "x", duration: "soon" })],
    ["a NUL character", put("tasks", "x", { title: "a\0b" })],
    ["a number Postgres can't hold", put("tasks", "x", { title: "x", duration: 99999999999 })],
    ["a date that isn't one", put("tasks", "x", { title: "x", start_date: "2026-13-40" })],
    ["done and cancelled at once", put("tasks", "x", { title: "x", done_at: T1, cancelled_at: T1 })],
    ["a routine without an end", put("routines", "x", { title: "Gym", start_date: "2026-12-01" })],
    ["an entry whose content can't be read", put("routine_entries", "x", { routine_id: "r", versions: "[{}]" })],
    ["an entry with broken JSON", put("routine_entries", "x", { routine_id: "r", versions: "{" })],
  ])("never fails the request: %s", async (_what, change) => {
    const results = await upload(neo, put("tasks", "before", { title: "Before" }), change, put("tasks", "after", { title: "After" }));
    expect(statuses(results)).toEqual(["applied", "rejected", "applied"]);
    expect(await rows("tasks")).toHaveLength(2);
  });

  it("ignores columns it doesn't know (a newer app)", async () => {
    expect(statuses(await upload(neo, put("tasks", "t1", { title: "x", mood: "good" })))).toEqual(["applied"]);
  });
});

describe("the request itself", () => {
  it("400 when it isn't an upload, 413 when it wasn't split", async () => {
    expect((await post(neo.token, "not json")).status).toBe(400);
    expect((await post(neo.token, { changes: [] })).status).toBe(400);
    expect((await post(neo.token, { owner: neo.id, changes: Array(1001).fill(del("tasks", "x")) })).status).toBe(413);
  });

  it("5xx while the database is down, with nothing written: the device repeats it", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    server.setDatabaseUp(false);
    const res = await post(neo.token, { owner: neo.id, changes: [put("tasks", "t1", { title: "x" })] });
    server.setDatabaseUp(true);
    log.mockRestore();
    expect(res.status).toBe(500);
    expect(await res.text()).not.toMatch(/down/);
    expect(await rows("tasks")).toEqual([]);
  });
});
