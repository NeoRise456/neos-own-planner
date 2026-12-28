/**
 * The account and the connector against the server's own code (apps/server, on PGlite): what
 * both sides say to each other. PowerSync's service isn't here: `engine.ts` pretends it.
 */
import { localAccount } from "@planner/data";
import type { DataContextValue } from "@planner/data/react";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { type TestServer, startServer } from "../../../apps/server/test/setup";
import { type AccountActions, type AccountState, type SyncBackend, createAccount, createSyncBackend } from "../src/index";
import { type Engine, engine, task } from "./engine";

const PASSWORD = "correct horse battery";
let server: TestServer;
const id: Record<string, string> = {};

let db: Engine;
let backend: SyncBackend;
let state: AccountState;
let account: AccountActions;
let kept: Map<string, string>;
let up: boolean;

beforeAll(async () => {
  server = await startServer();
  for (const username of ["neo", "ana"]) id[username] = (await server.createAccount({ username, email: `${username}@example.test`, password: PASSWORD })).id;
});
afterAll(() => server.close());

beforeEach(async () => {
  await server.db.exec("DELETE FROM tasks");
  db = await engine(20);
  kept = new Map();
  up = true;
  state = { status: "loading" };
  const ip = server.newIp();
  backend = createSyncBackend({
    apiUrl: "http://localhost:3000",
    syncUrl: "http://localhost:8080",
    database: "planner.db",
    store: { get: async (k) => kept.get(k) ?? null, set: async (k, v) => void kept.set(k, v), delete: async (k) => void kept.delete(k) },
    fetch: async (url, init) => {
      if (!up) throw new Error("No connection.");
      return server.app.fetch(new Request(url, init), { socketIp: ip });
    },
  });
  account = createAccount(backend, { get: () => state, set: (s) => void (state = s) });
  account.attach({ db, repos: null } as unknown as DataContextValue);
  await vi.waitFor(() => expect(state.status).toBe("guest"));
  return () => db.disconnect();
});

const inStep = () => vi.waitFor(() => expect(state).toMatchObject({ status: "signed-in", sync: { connection: "online", caughtUp: true, pending: 0 } }));
const onServer = (who: string) => server.db.query<{ id: string; title: string }>("SELECT id, title FROM tasks WHERE owner_id = $1 ORDER BY id", [id[who]!]);

test("the first upload, an edit, a refused change and the way out", async () => {
  await db.write(task("t1", { title: "Essay" }), task("t2", { title: "Gym" }));
  expect(await account.signIn("Neo", PASSWORD)).toEqual({ ok: true });
  expect(state).toMatchObject({ status: "confirm-upload", user: { username: "neo" } });
  expect(await onServer("neo")).toEqual([]);
  await account.confirmUpload(true);
  await inStep();
  expect(await onServer("neo")).toEqual([{ id: "t1", title: "Essay" }, { id: "t2", title: "Gym" }]);

  await db.write({ op: "PATCH", table: "tasks", id: "t1", data: { title: "Essay, draft" } }, { op: "DELETE", table: "tasks", id: "t2" });
  await vi.waitFor(async () => expect(await onServer("neo")).toEqual([{ id: "t1", title: "Essay, draft" }]));

  await db.write({ op: "PATCH", table: "tasks", id: "t1", data: { title: "" } });
  await inStep();
  await vi.waitFor(() => expect(state).toMatchObject({ sync: { rejected: [{ what: expect.stringContaining("Task"), reason: expect.any(String) }] } }));
  expect(await onServer("neo")).toEqual([{ id: "t1", title: "Essay, draft" }]);

  expect(await account.signOut()).toEqual({ ok: true });
  expect(state).toEqual({ status: "guest" });
  expect(await db.getAll("SELECT id FROM tasks")).toEqual([]);
  expect(kept.size).toBe(0);
  expect(await server.db.query('SELECT id FROM "session"')).toEqual([]);
});

test("wrong password, then a session ended from elsewhere; only the same account goes on", async () => {
  expect(await account.signIn("neo", "wrong password")).toEqual({ ok: false, reason: "wrong-credentials" });
  expect(await account.signIn("neo", PASSWORD)).toEqual({ ok: true });
  await inStep();

  await server.db.exec('DELETE FROM "session"');
  await db.write(task("t1", { title: "Written after" }));
  await vi.waitFor(() => expect(state).toMatchObject({ status: "expired", user: { username: "neo" }, pending: 1 }));
  expect(await onServer("neo")).toEqual([]);

  expect(await account.signIn("ana", PASSWORD)).toEqual({ ok: false, reason: "other-account", owner: "neo" });
  expect(state).toMatchObject({ status: "expired" });
  expect(await server.db.query('SELECT id FROM "session"')).toEqual([]);

  expect(await account.signIn("neo", PASSWORD)).toEqual({ ok: true });
  await inStep();
  expect(await onServer("neo")).toEqual([{ id: "t1", title: "Written after" }]);
  expect(await onServer("ana")).toEqual([]);
  expect((await localAccount(db).owner())?.userId).toBe(id.neo);
});

test("the database down (5xx), then no connection: it waits, and sends it all once", async () => {
  await account.signIn("neo", PASSWORD);
  await inStep();
  vi.spyOn(console, "error").mockImplementation(() => {});
  server.setDatabaseUp(false);
  await db.write(task("t1"));
  await vi.waitFor(() => expect(state).toMatchObject({ status: "signed-in", sync: { connection: "offline", caughtUp: false, pending: 1 } }));
  server.setDatabaseUp(true);
  backend.wake(0); // or it waits its turn: up to 30 s
  await inStep();
  expect((await onServer("neo")).map((t) => t.id)).toEqual(["t1"]);

  up = false;
  await db.write(task("t2"));
  await vi.waitFor(() => expect(state).toMatchObject({ sync: { connection: "offline", pending: 1 } }));
  up = true;
  backend.wake(0);
  await inStep();
  expect((await onServer("neo")).map((t) => t.id)).toEqual(["t1", "t2"]);
  vi.restoreAllMocks();
});

test("a queue of 1200 changes arrives whole", async () => {
  await account.signIn("neo", PASSWORD);
  await inStep();
  await db.write(...Array.from({ length: 1200 }, (_, i) => task(`t${i}`)));
  await vi.waitFor(async () => expect(await db.waiting()).toEqual([]), { timeout: 20_000 });
  expect((await onServer("neo")).length).toBe(1200);
}, 30_000);
