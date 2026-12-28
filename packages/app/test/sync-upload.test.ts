/** Sending the queue: the rules and tests of the desktop's `sync.rs`, and a server that answers oddly. */
import { beforeEach, describe, expect, test } from "vitest";
import { MAX_BYTES, MAX_CHANGES, type Session, sendOldest, split, syncServer, utf8Length } from "../src/index";
import { type Engine, engine, task } from "./engine";
import { API, type FakeServer, fakeServer } from "./fake-server";

const session: Session = { user: { id: "u1", username: "neo" }, token: "secret-token" };
let db: Engine;
let server: FakeServer;
let ended: Session[];

beforeEach(async () => {
  db = await engine();
  server = fakeServer();
  server.sessions.set(session.token, "u1");
  ended = [];
});

const send = (stop = new AbortController().signal) =>
  sendOldest(db, syncServer(API, server.fetch), session, (s) => (ended.push(s), new Error("The session has ended.")), stop);

const refused = () => db.getAll("SELECT id, table_name, row_id, title, reason FROM unsynced_changes ORDER BY id");
const ids = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => `t${String(from + i).padStart(4, "0")}`);
const many = (from: number, to: number) => ids(from, to).map((id) => task(id));

describe("cutting a long upload", () => {
  test("splits it in order", () => {
    expect(split([])).toEqual([]);
    expect(split([10, 10])).toEqual([[0, 2]]);
    expect(split(Array(MAX_CHANGES + 1).fill(1))).toEqual([[0, MAX_CHANGES], [MAX_CHANGES, MAX_CHANGES + 1]]);
    // One bigger than the limit travels alone.
    expect(split([10, MAX_BYTES + 1, 10])).toEqual([[0, 1], [1, 2], [2, 3]]);
  });

  test("counts bytes, not letters", () => {
    for (const text of ["plain", "mañana", "日本語", "🏋️ gym", ""]) expect(utf8Length(text)).toBe(Buffer.byteLength(text));
  });

  test("by size: 5 MB of notes go in two requests", async () => {
    const note = "x".repeat(1024 * 1024);
    await db.write(...["a", "b", "c", "d", "e"].map((id) => task(id, { notes: note })));
    await send();
    expect(server.uploads()).toEqual([3, 2]);
    expect(await db.waiting()).toEqual([]);
  });
});

describe("what's sent", () => {
  test("nothing, with nothing waiting", async () => {
    await send();
    expect(server.log).toEqual([]);
  });

  test("whole transactions, oldest first, 500 changes a request", async () => {
    for (let i = 0; i < 4; i++) await db.write(...many(i * 200, i * 200 + 200));
    await send();
    expect(server.uploads()).toEqual([500, 100]);
    expect(server.received).toEqual(ids(0, 600).map((id) => `tasks/${id}`));
    expect(db.completed).toEqual([600]);
    await send();
    expect(server.uploads()).toEqual([500, 100, 200]);
    expect(await db.waiting()).toEqual([]);
  });

  test("the owner, and each change as the server reads it", async () => {
    await db.write(task("t1"));
    await db.write({ op: "PATCH", table: "tasks", id: "t1", data: { title: "New", notes: null } });
    await db.write({ op: "DELETE", table: "tasks", id: "t1" });
    await send();
    expect(server.log).toEqual([
      {
        path: "/api/upload",
        token: "secret-token",
        credentials: "omit",
        body: {
          owner: "u1",
          changes: [
            { op: "PUT", table: "tasks", id: "t1", data: { title: "t1" } },
            { op: "PATCH", table: "tasks", id: "t1", data: { title: "New", notes: null } },
            { op: "DELETE", table: "tasks", id: "t1", data: null },
          ],
        },
      },
    ]);
  });
});

describe("a task's state goes whole, because the server settles it as one block", () => {
  test("from the row as it is now, also for a queue from before there was an account", async () => {
    await db.record();
    // What PowerSync queues, as sync.rs's test sees in the real one.
    await db.execute("INSERT INTO tasks (id, title) VALUES ('minute', 'Gym'), ('cancelled', 'Essay'), ('gone', 'Old')");
    const set = (id: string, sql: string) => db.execute(`UPDATE tasks SET ${sql} WHERE id = ?`, [id]);
    await set("minute", "done_at = '10:00', logged_at = '10:00', state_at = '10:00'");
    await set("minute", "done_at = NULL, logged_at = NULL, state_at = '10:00'");
    await set("minute", "title = 'Gym, legs'");
    await set("cancelled", "cancelled_at = '09:00', state_at = '09:00'");
    await set("cancelled", "cancelled_at = NULL, state_at = '09:30'");
    await set("cancelled", "done_at = '11:00', logged_at = '11:00', state_at = '11:00'");
    await set("gone", "done_at = '08:00', logged_at = '08:00', state_at = '08:00'");
    await db.execute("DELETE FROM tasks WHERE id = 'gone'");
    await db.execute("INSERT INTO tasks (id, title, done_at, logged_at, state_at) VALUES ('new', 'Run', '12:00', '12:00', '12:00')");
    await send();

    const sent = (id: string) => server.log.flatMap((r) => r.body!.changes!.filter((c) => c.id === id).map((c) => c.data));
    const open = { done_at: null, logged_at: null, cancelled_at: null, state_at: "10:00" };
    const done = { done_at: "11:00", logged_at: "11:00", cancelled_at: null, state_at: "11:00" };
    expect(sent("minute")).toEqual([{ title: "Gym" }, open, open, { title: "Gym, legs" }]);
    expect(sent("cancelled")).toEqual([{ title: "Essay" }, done, done, done]);
    expect(sent("gone")).toEqual([{ title: "Old" }, { done_at: "08:00", logged_at: "08:00", state_at: "08:00" }, null]);
    expect(sent("new")).toEqual([{ title: "Run", done_at: "12:00", logged_at: "12:00", cancelled_at: null, state_at: "12:00" }]);
  });
});

describe("too large (413)", () => {
  test("goes again in halves, in order", async () => {
    await db.write(...many(0, 5));
    server.next.upload = [413, 413];
    await send();
    expect(server.uploads()).toEqual([5, 2, 1, 1, 3]);
    expect(server.received).toEqual(ids(0, 5).map((id) => `tasks/${id}`));
    expect(await refused()).toEqual([]);
  });

  test("one that's too large by itself is refused, and the rest goes on", async () => {
    await db.write(...many(0, 3));
    server.next.upload = [413, 413]; // the three, then the first alone
    await send();
    expect(server.received).toEqual(["tasks/t0001", "tasks/t0002"]);
    expect(await refused()).toEqual([{ id: "1", table_name: "tasks", row_id: "t0000", title: "t0000", reason: "It's too big for the server." }]);
    expect(await db.waiting()).toEqual([]);
  });
});

describe("the session's end", () => {
  test.each([401, 409])("%i ends it and keeps everything", async (status) => {
    await db.write(task("t1"));
    server.next.upload = [status];
    await expect(send()).rejects.toThrow("The session has ended.");
    expect(ended).toEqual([session]);
    expect(await db.waiting()).toEqual(["tasks/t1"]);
    expect(await refused()).toEqual([]);
  });
});

describe("a passing problem keeps the queue as it was", () => {
  const html = () => new Response("<html>Sign in to this Wi-Fi</html>");
  const short = () => new Response(JSON.stringify({ results: [{ status: "applied" }] }));
  test.each([
    ["500", 500, "The server answered with an error (500)."],
    ["503", 503, "The server answered with an error (503)."],
    ["400", 400, "The server answered with an error (400)."],
    ["a cut connection", "cut", "The server didn't answer."],
    ["a public Wi-Fi's page", html, "The server didn't answer."],
    ["JSON that isn't ours", () => new Response("{}"), "The server's answer wasn't understood."],
    ["a missing result", short, "The server didn't answer for every change."],
  ] as const)("%s", async (_, odd, message) => {
    await db.write(task("t1"), task("t2"));
    server.next.upload = [odd];
    server.reject.set("t1", "Never written down: it isn't settled yet.");
    const error = await send().then(() => null, (e: unknown) => e as Error);
    expect(error?.message).toBe(message);
    expect(JSON.stringify([error?.message, error?.stack, error?.cause])).not.toContain("secret");
    expect(ended).toEqual([]);
    expect(await db.waiting()).toEqual(["tasks/t1", "tasks/t2"]);
    expect(await refused()).toEqual([]);
  });

  test("cut between two requests: all of it goes again", async () => {
    await db.write(...many(0, 501));
    server.next.upload = [() => new Response(JSON.stringify({ results: Array(500).fill({ status: "applied" }) })), "cut"];
    await expect(send()).rejects.toThrow("The server didn't answer.");
    expect((await db.waiting()).length).toBe(501);
    await send();
    expect(server.uploads()).toEqual([500, 1, 500, 1]);
    expect(await db.waiting()).toEqual([]);
  });

  test("stopping cuts the request", async () => {
    await db.write(task("t1"));
    server.next.upload = ["never"];
    const stop = new AbortController();
    const sending = send(stop.signal);
    await new Promise((r) => setTimeout(r, 5));
    stop.abort();
    await expect(sending).rejects.toThrow("Syncing was stopped.");
    expect(await db.waiting()).toEqual(["tasks/t1"]);
  });
});

describe("refused changes (C5)", () => {
  test("are kept with the row's title as it is now, and the queue goes on", async () => {
    await db.write(
      task("t1", { title: "Essay" }),
      { op: "PUT", table: "tags", id: "g1", data: { name: "Home" } },
      { op: "PUT", table: "routine_entries", id: "e1", data: { versions: JSON.stringify([{ title: "Gym" }, { title: "Gym, legs" }]) } },
      { op: "PUT", table: "routine_entries", id: "e2", data: { versions: "not json" } },
      { op: "PUT", table: "settings", id: "s1", data: {} },
    );
    await db.write({ op: "PATCH", table: "tasks", id: "t1", data: { duration: 30 } });
    await db.write(task("t2", { title: "Deleted since" }), { op: "PUT", table: "tags", id: "g2", data: { name: "Old" } });
    await db.write({ op: "DELETE", table: "tasks", id: "t2" }, { op: "DELETE", table: "tags", id: "g2" });
    await db.write(task("ok"));
    for (const id of ["t1", "g1", "e1", "e2", "s1", "t2", "g2"]) server.reject.set(id, `No ${id}.`);
    server.next.upload = [(sent) => new Response(JSON.stringify({ results: sent.map((c) => ({ status: c.id === "ok" || c.op === "DELETE" ? "applied" : "rejected", message: c.id === "s1" ? undefined : `No ${c.id}.` })) }))];
    await send();
    const row = (id: string, table_name: string, row_id: string, title: string | null, reason = `No ${row_id}.`) => ({ id, table_name, row_id, title, reason });
    expect(await refused()).toEqual([
      row("1", "tasks", "t1", "Essay"),
      row("2", "tags", "g1", "Home"),
      row("3", "routine_entries", "e1", "Gym, legs"),
      row("4", "routine_entries", "e2", null),
      row("5", "settings", "s1", null, "The server refused it."),
      row("6", "tasks", "t1", "Essay"),
      row("7", "tasks", "t2", "Deleted since"),
      row("8", "tags", "g2", "Old"),
    ]);
    const [{ refused_at }] = (await db.getAll<{ refused_at: string }>("SELECT refused_at FROM unsynced_changes")) as [{ refused_at: string }];
    expect(refused_at).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
    expect(await db.waiting()).toEqual([]);
  });

  test("are written down before the queue forgets them; dying in between doesn't repeat them", async () => {
    await db.write(task("t1"));
    server.reject.set("t1", "No.");
    db.failNextComplete = true;
    await expect(send()).rejects.toThrow("The app died.");
    expect(await refused()).toHaveLength(1);
    expect(await db.waiting()).toEqual(["tasks/t1"]);
    await send();
    expect(await refused()).toHaveLength(1);
    expect(await db.waiting()).toEqual([]);
  });
});
