/**
 * The backend that syncs from TypeScript, on a pretend PowerSync (`engine.ts`) and a pretend
 * server: the session, the gate between a database and an account, and what happens when things
 * break, wait or stop halfway (docs/EDGE-CASES.md C1–C13, H14).
 */
import { localAccount } from "@planner/data";
import type { DataContextValue } from "@planner/data/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  type AccountState,
  type SessionStore,
  type SyncBackend,
  type SyncReport,
  STALE_AFTER_MS,
  createAccount,
  createSyncBackend,
  refusal,
} from "../src/index";
import { type Engine, engine, task } from "./engine";
import { API, type FakeServer, SYNC, fakeServer } from "./fake-server";

const NEO = { id: "u1", username: "neo" };
const DATABASE = "planner.db";

/** The phone's encrypted store: what's in it stays when the app closes. */
function memoryStore() {
  const kept = new Map<string, string>();
  const store: SessionStore = {
    get: async (key) => kept.get(key) ?? null,
    set: async (key, value) => void kept.set(key, value),
    delete: async (key) => void kept.delete(key),
  };
  return Object.assign(store, { kept });
}

let db: Engine;
let server: FakeServer;
let store: ReturnType<typeof memoryStore>;
let backend: SyncBackend;
let told: SyncReport[];
let expired: number;
let starts: number;
let logged: ReturnType<typeof vi.spyOn>;

function newBackend(options: Partial<Parameters<typeof createSyncBackend>[0]> = {}) {
  return createSyncBackend({ apiUrl: API, syncUrl: SYNC, database: DATABASE, store, fetch: server.fetch, ...options });
}
/** The app opens: what was in memory is gone, the database and the store aren't. */
async function open() {
  backend = newBackend();
  told = [];
  expired = 0;
  starts = 0;
  await backend.follow(db, { report: (r) => void told.push(r), expired: () => void expired++, uploadStarts: () => void starts++ });
}
const signIn = (username = "neo", owner: string | null = null, stop = new AbortController().signal) =>
  backend.signIn({ username, password: "right", owner, stop });
const claim = (user = NEO) => localAccount(db).claim(user, null);
const flush = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
const token = () => [...server.sessions.keys()].at(-1)!;

async function syncing() {
  await signIn();
  await claim();
  await backend.connect(db);
  await flush();
  expect(told.at(-1)).toMatchObject({ connection: "online", caughtUp: true, pending: 0 });
  server.log.length = 0;
  told.length = 0;
  db.calls.length = 0;
}

beforeEach(async () => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 27) });
  logged = vi.spyOn(console, "error").mockImplementation(() => {});
  db = await engine();
  server = fakeServer();
  store = memoryStore();
  await open();
});
afterEach(async () => {
  // Whatever a test did, no log says a token.
  expect(JSON.stringify(logged.mock.calls.map((c: unknown[]) => c.map((x) => (x instanceof Error ? `${x.stack} ${String(x.cause)}` : x))))).not.toContain("secret");
  const closing = db.disconnect();
  await flush(60_000); // the longest a try waits its turn
  await closing;
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("signing in", () => {
  test("keeps the session, and only says who it is", async () => {
    const answer = await signIn();
    expect(answer).toEqual({ result: "ok", user: NEO });
    expect(server.log[0]).toMatchObject({ path: "/api/auth/sign-in/username", token: null, credentials: "omit" });
    expect(await newBackend().openSession()).toEqual(NEO);
    expect(db.calls).toEqual([]);
  });

  test("one session per database file and server, under a name every store takes", async () => {
    await signIn();
    expect([...store.kept.keys()][0]).toMatch(/^[\w.-]+$/);
    expect(await newBackend({ database: "copy.db" }).openSession()).toBeNull();
    expect(await newBackend({ apiUrl: "http://other.test" }).openSession()).toBeNull();
  });

  test("says why it was refused", () => {
    expect(refusal(200, null)).toBeNull();
    expect(refusal(401, null)).toEqual({ result: "wrong-credentials" });
    expect(refusal(422, null)).toEqual({ result: "wrong-credentials" });
    expect(refusal(502, null)).toEqual({ result: "unreachable" });
    expect(refusal(511, null)).toEqual({ result: "unreachable" });
    expect(refusal(500, null)).toEqual({ result: "unknown", message: "The server answered with an error (500)." });
  });

  test("waits as long as the server says", () => {
    expect(refusal(429, "17")).toEqual({ result: "rate-limited", retryAfterSeconds: 17 });
    expect(refusal(429, null)).toEqual({ result: "rate-limited", retryAfterSeconds: 60 });
    expect(refusal(429, "soon")).toEqual({ result: "rate-limited", retryAfterSeconds: 60 });
  });

  test("with no server, or one that never answers", async () => {
    server.next.signIn = ["cut", "never"];
    expect(await signIn()).toEqual({ result: "unreachable" });
    const waiting = signIn();
    await flush(30_000);
    expect(await waiting).toEqual({ result: "unreachable" });
    expect(store.kept.size).toBe(0);
  });

  test("an answer without a session isn't one", async () => {
    server.next.signIn = [() => new Response("{}"), () => new Response(JSON.stringify({ user: NEO }))];
    for (let i = 0; i < 2; i++) expect(await signIn()).toEqual({ result: "unknown", message: "The server's answer wasn't understood." });
    expect(store.kept.size).toBe(0);
  });

  test("another account than the data's: its new session is ended, nothing is kept (C2)", async () => {
    expect(await signIn("ana", "u1")).toEqual({ result: "other-account" });
    expect(server.sessions.size).toBe(0);
    expect(store.kept.size).toBe(0);
    expect(await backend.openSession()).toBeNull();
  });

  test("cancelled: the session that still comes is ended, and another sign-in doesn't wait for it", async () => {
    let answer!: () => void;
    const late = new Promise<void>((r) => (answer = r));
    let first = true;
    backend = newBackend({
      fetch: async (url, init) => {
        const made = await server.fetch(url, init);
        if (first) {
          first = false;
          await late;
        }
        return made;
      },
    });
    const cancel = new AbortController();
    const cancelled = signIn("neo", null, cancel.signal);
    cancel.abort();
    expect(await signIn("ana")).toMatchObject({ result: "ok" });
    answer();
    expect(await cancelled).toEqual({ result: "cancelled" });
    expect([...server.sessions.values()]).toEqual(["u2"]);
    expect(await newBackend().openSession()).toEqual({ id: "u2", username: "ana" });
  });

  test("cancelled while the session was being kept: it isn't", async () => {
    const cancel = new AbortController();
    const set = store.set;
    store.set = async (key, value) => {
      cancel.abort();
      await set(key, value);
    };
    expect(await signIn("neo", null, cancel.signal)).toEqual({ result: "cancelled" });
    expect(store.kept.size).toBe(0);
    expect(server.sessions.size).toBe(0);
  });

  test("a store that fails: the session is ended, not half kept", async () => {
    store.set = () => Promise.reject(new Error("no secret-u1-1"));
    expect(await signIn()).toEqual({ result: "unknown", message: "The session couldn't be kept on this device." });
    expect(server.sessions.size).toBe(0);
  });

  test("a stored session that can't be read, or isn't one", async () => {
    store.get = () => Promise.reject(new Error("secret"));
    await expect(backend.openSession()).rejects.toThrow("The stored session couldn't be read.");
    for (const text of ["", "{", "null", '{"user":{"id":"u1"},"token":"x"}', '{"user":{"id":"u1","username":"neo"}}']) {
      store.get = async () => text;
      expect(await backend.openSession()).toBeNull();
    }
  });
});

describe("whose data it is (C1, C2)", () => {
  test("doesn't connect without a session, without an owner, or with another one", async () => {
    await expect(backend.connect(db)).rejects.toThrow("Not signed in.");
    await signIn();
    await expect(backend.connect(db)).rejects.toThrow("doesn't belong");
    await claim({ id: "u2", username: "ana" });
    await expect(backend.connect(db)).rejects.toThrow("doesn't belong");
    expect(db.calls).toEqual([]);
  });

  test("asks again before every upload and every download", async () => {
    await syncing();
    await db.execute("UPDATE account_owner SET user_id = 'u2'");
    await db.write(task("t1"));
    await flush();
    db.breakOff(new Error("cut"));
    await flush(60_000);
    expect(server.log).toEqual([]);
    expect(await db.waiting()).toEqual(["tasks/t1"]);
  });
});

describe("syncing", () => {
  test("connecting doesn't wait for a server that isn't there", async () => {
    await signIn();
    await claim();
    server.up = false;
    await backend.connect(db);
    await flush();
    expect(told.at(-1)).toMatchObject({ connection: "offline" });
  });

  test("gives PowerSync its own token, not the session's", async () => {
    await signIn();
    await claim();
    let given: unknown;
    db.connect = async (connector) => void (given = await connector.fetchCredentials());
    await backend.connect(db);
    await flush();
    expect(given).toEqual({ endpoint: SYNC, token: "sync-secret-u1" });
  });

  test("an edit is sent at once", async () => {
    await syncing();
    await db.write(task("t1"));
    await flush();
    expect(server.received).toEqual(["tasks/t1"]);
    expect(told.at(-1)).toMatchObject({ connection: "online", caughtUp: true, pending: 0 });
  });

  test("the server down: it says offline, waits longer each time, and catches up alone", async () => {
    await syncing();
    server.next.upload = Array(6).fill(503);
    server.times.length = 0;
    await db.write(task("t1"));
    await flush(200_000);
    expect(server.times.map((t, i) => (t - server.times[Math.max(0, i - 1)]!) / 1_000)).toEqual([0, 5, 10, 20, 30, 30, 30]);
    expect(told.some((r) => r.connection === "offline" && !r.caughtUp && r.pending === 1)).toBe(true);
    expect(server.received).toEqual(["tasks/t1"]);
    expect(told.at(-1)).toMatchObject({ connection: "online", caughtUp: true, pending: 0 });
  });

  test("offline for hours: keeps trying, never more than 30 s apart, and nothing is lost", async () => {
    await syncing();
    server.up = false;
    db.breakOff(new Error("cut"));
    await db.write(task("t1"));
    await flush(3 * 3_600_000);
    await db.write(task("t2"));
    expect(told.at(-1)).toMatchObject({ connection: "offline" });
    server.up = true;
    await flush(31_000);
    expect(server.received).toEqual(["tasks/t1", "tasks/t2"]);
    expect(told.at(-1)).toMatchObject({ connection: "online", caughtUp: true, pending: 0 });
    expect(expired).toBe(0);
  });

  test("closed halfway through a long upload: the next opening sends all that wasn't taken", async () => {
    await signIn();
    await claim();
    for (let i = 0; i < 3; i++) await db.write(...Array.from({ length: 500 }, (_, j) => task(`${i}-${j}`)));
    server.next.upload = [(sent) => new Response(JSON.stringify({ results: sent.map(() => ({ status: "applied" })) })), "never"];
    await backend.connect(db);
    await flush();
    expect((await db.waiting()).length).toBe(1000);

    // Android kills it: nothing of the old app goes on.
    void db.disconnect();
    await open();
    expect(told.at(-1)).toMatchObject({ pending: 1000 });
    expect(await backend.openSession()).toEqual(NEO);
    await backend.connect(db);
    await flush();
    expect(await db.waiting()).toEqual([]);
    expect(server.received.length).toBe(1000);
  });
});

describe("until something is sent, signing in can be undone (EDGE-CASES-MOBILE P64)", () => {
  /** Signed in with a change waiting, while PowerSync can't connect. */
  async function stuck() {
    await db.write(task("t1"));
    await signIn();
    await localAccount(db).claim(NEO, 1, true);
    db.serviceUp = false;
    await backend.connect(db);
    await flush();
  }
  const undoable = async () => (await localAccount(db).owner())?.undoable;

  test("with no connection nothing leaves, however long it takes", async () => {
    await stuck();
    await flush(3 * 3_600_000);
    expect(server.uploads()).toEqual([]);
    expect(starts).toBe(0);
    expect(await undoable()).toBe(true);
    expect(told.at(-1)).toMatchObject({ connection: "offline", pending: 1 });
    await Promise.all([backend.signOut(db), flush(60_000)]);
  });

  test("connected, it's written down before the request leaves", async () => {
    await stuck();
    let before: boolean | undefined;
    server.next.upload = ["cut"];
    const send = server.fetch;
    server.fetch = async (url, init) => {
      if (url.endsWith("/upload")) before ??= await undoable();
      return send(url, init);
    };
    db.serviceUp = true;
    backend.wake(STALE_AFTER_MS);
    await flush();
    // It may have been applied, with the answer lost.
    expect(server.uploads()).toEqual([1]);
    expect(await undoable()).toBe(false);
    expect(starts).toBe(1);
    await flush(30_000);
    expect(server.received).toEqual(["tasks/t1"]);
    expect(starts).toBe(1);
  });

  test.each([
    ["signing out", () => backend.signOut(db)],
    ["the session's end", async () => (server.sessions.clear(), backend.wake(STALE_AFTER_MS))],
  ])("%s ends the wait, with nothing sent", async (_, happens) => {
    await stuck();
    await Promise.all([happens(), flush(60_000)]);
    expect(db.running()).toBe(false);
    let stopped = false;
    void db.disconnect().then(() => (stopped = true));
    await flush();
    expect(stopped).toBe(true);
    db.serviceUp = true;
    await flush(60_000);
    expect(server.uploads()).toEqual([]);
    expect(await undoable()).toBe(true);
    expect(await db.waiting()).toEqual(["tasks/t1"]);
  });

  test("a new connection takes over the wait, and sends once", async () => {
    await stuck();
    backend.wake(STALE_AFTER_MS);
    await flush();
    db.serviceUp = true;
    backend.wake(STALE_AFTER_MS);
    await flush(30_000);
    expect(server.uploads()).toEqual([1]);
    expect(await db.waiting()).toEqual([]);
  });

  test("stopped while waiting, an upload fails: PowerSync must not take it as sent", async () => {
    await stuck();
    let connector!: Parameters<Engine["connect"]>[0];
    db.connect = async (c) => void (connector = c);
    backend.wake(STALE_AFTER_MS);
    await flush();
    const upload = connector.uploadData().then(() => "sent", (e: Error) => e.message);
    await flush();
    await Promise.all([backend.signOut(db), flush(60_000)]);
    expect(await upload).toBe("Syncing was stopped.");
  });

  test("the owner is asked after the wait, not before", async () => {
    await stuck();
    await db.execute("UPDATE account_owner SET user_id = 'u2'");
    db.serviceUp = true;
    await flush(60_000);
    expect(server.uploads()).toEqual([]);
    expect(await undoable()).toBe(true);
    await Promise.all([backend.signOut(db), flush(60_000)]);
  });
});

describe("the session's end", () => {
  test.each([
    ["asking for the sync token", async () => db.breakOff()],
    ["uploading", async () => db.write(task("t1"))],
  ])("401 when %s: forgotten, told once, stopped, nothing deleted", async (_, act) => {
    await syncing();
    server.sessions.clear();
    await act();
    await flush(60_000);
    if (expired === 0) {
      // Only a new connection asks for a token: PowerSync keeps the one it has.
      backend.wake(STALE_AFTER_MS);
      await flush();
    }
    expect(expired).toBe(1);
    expect(store.kept.size).toBe(0);
    expect(await backend.openSession()).toBeNull();
    expect(db.running()).toBe(false);
    server.log.length = 0;
    await flush(120_000);
    expect(server.log).toEqual([]);
  });

  test("409 ends it too", async () => {
    await syncing();
    server.next.upload = [409];
    await db.write(task("t1"));
    await flush();
    expect(expired).toBe(1);
    expect(await db.waiting()).toEqual(["tasks/t1"]);
  });

  test("signing in again sends what was waiting", async () => {
    await syncing();
    server.sessions.clear();
    await db.write(task("t1"));
    await flush();
    expect(await signIn("neo", "u1")).toEqual({ result: "ok", user: NEO });
    await backend.connect(db);
    await flush();
    expect(server.received).toEqual(["tasks/t1"]);
    expect(told.at(-1)).toMatchObject({ connection: "online", caughtUp: true });
    expect(await newBackend().openSession()).toEqual(NEO);
  });

  test("a late answer about an old token doesn't end the new session", async () => {
    await signIn();
    await claim();
    let answer!: () => void;
    const late = new Promise<void>((r) => (answer = r));
    let first = true;
    backend = newBackend({
      fetch: async (url, init) => {
        if (!url.endsWith("/token") || !first) return server.fetch(url, init);
        first = false;
        await late; // deaf to being cut
        return new Response("{}", { status: 401 });
      },
    });
    await backend.follow(db, { report: () => {}, expired: () => void expired++, uploadStarts: () => {} });
    await backend.openSession();
    db.connect = async (connector) => void (await connector.fetchCredentials().catch(() => {}));
    await backend.connect(db);
    await flush();
    await signIn("neo", "u1");
    answer();
    await flush();
    expect(expired).toBe(0);
    expect(await backend.openSession()).toEqual(NEO);
  });
});

describe("coming back to the front", () => {
  test("after hours asleep: not in step until a new connection is", async () => {
    await syncing();
    server.next.token = [];
    db.serviceUp = false; // while it was away
    backend.wake(5 * 3_600_000);
    await flush();
    expect(told.some((r) => r.connection === "online" && r.caughtUp)).toBe(false);
    expect(told[0]).toMatchObject({ connection: "connecting", caughtUp: false });
    db.serviceUp = true;
    await flush(30_000);
    expect(told.at(-1)).toMatchObject({ connection: "online", caughtUp: true });
  });

  test("a moment away changes nothing", async () => {
    await syncing();
    backend.wake(STALE_AFTER_MS - 1);
    await flush();
    expect(db.calls).toEqual([]);
    expect(told).toEqual([]);
  });

  test("offline, it tries at once instead of waiting its turn", async () => {
    await syncing();
    server.up = false;
    db.breakOff(new Error("cut"));
    await db.write(task("t1"));
    await flush(120_000);
    server.up = true;
    server.log.length = 0;
    backend.wake(1_000);
    await flush();
    expect(server.received).toEqual(["tasks/t1"]);
    expect(told.at(-1)).toMatchObject({ connection: "online", caughtUp: true });
  });

  test("cuts an upload that was hanging, and sends it again", async () => {
    await syncing();
    server.next.upload = ["never"];
    await db.write(task("t1"));
    await flush();
    backend.wake(STALE_AFTER_MS);
    await flush();
    expect(server.uploads()).toEqual([1, 1]);
    expect(await db.waiting()).toEqual([]);
  });

  test("signed out, expired or never connected: nothing", async () => {
    backend.wake(STALE_AFTER_MS);
    await signIn();
    backend.wake(STALE_AFTER_MS);
    expect(db.calls).toEqual([]);
    await claim();
    await backend.connect(db);
    await flush();
    const leaving = backend.signOut(db);
    await flush();
    await leaving;
    db.calls.length = 0;
    backend.wake(STALE_AFTER_MS);
    await flush();
    expect(db.calls).toEqual([]);
  });
});

describe("signing out", () => {
  test("forgets, stops, then tells the server", async () => {
    await syncing();
    const was = token();
    const leaving = backend.signOut(db);
    expect(await Promise.race([backend.connect(db).then(() => "connected", (e: Error) => e.message)])).toBe("Not signed in.");
    await flush();
    await leaving;
    expect(store.kept.size).toBe(0);
    expect(db.running()).toBe(false);
    expect(server.log).toEqual([{ path: "/api/auth/sign-out", token: was, body: {}, credentials: "omit" }]);
    expect(server.sessions.size).toBe(0);
  });

  test("with an upload in the air: it's cut, and nothing is written afterwards (C13)", async () => {
    await syncing();
    server.next.upload = ["never"];
    await db.write(task("t1"));
    await flush();
    const leaving = backend.signOut(db);
    await flush();
    await leaving;
    await db.disconnectAndClear();
    db.writes.length = 0;
    await flush(300_000);
    expect(db.writes).toEqual([]);
    expect(server.paths()).toEqual(["upload", "sign-out"]);
    expect(told.at(-1)).toMatchObject({ caughtUp: false, pending: 0 });
  });

  test("with no server, or one that never answers, it still ends", async () => {
    await syncing();
    server.next.signOut = ["never"];
    let done = false;
    void backend.signOut(db).then(() => (done = true));
    await flush(7_999);
    expect(done).toBe(false);
    await flush(1);
    expect(done).toBe(true);
  });

  test("a store that won't delete keeps nothing useful", async () => {
    await signIn();
    store.delete = () => Promise.reject(new Error("busy"));
    await backend.signOut(null);
    expect(await newBackend().openSession()).toBeNull();
    store.set = () => Promise.reject(new Error("busy"));
    await signIn();
    await backend.signOut(null);
    expect(logged).not.toHaveBeenCalledWith(expect.stringContaining("secret"));
  });
});

describe("where to send the reminders", () => {
  const phone = { token: "google-1", timeZone: "America/Bogota" };

  test("with the session, and true once the server knows", async () => {
    await open();
    expect(await backend.registerPush(phone)).toBe(false);
    expect(server.log).toEqual([]);
    await signIn();
    expect(await backend.registerPush(phone)).toBe(true);
    expect(server.log.at(-1)).toMatchObject({ path: "/api/devices/push", token: token(), body: phone });
  });

  test("an ended session is told; an error or no connection only fails", async () => {
    await open();
    await signIn();
    server.next.push.push(500, "cut");
    await expect(backend.registerPush(phone)).rejects.toThrow("(500)");
    await expect(backend.registerPush(phone)).rejects.toThrow("didn't answer");
    expect(expired).toBe(0);
    server.sessions.clear();
    expect(await backend.registerPush(phone)).toBe(false);
    expect(expired).toBe(1);
  });
});

describe("with the account's steps", () => {
  let state: AccountState;
  async function openApp() {
    backend = newBackend();
    state = { status: "loading" };
    const account = createAccount(backend, { get: () => state, set: (s) => void (state = s) });
    account.attach({ db, repos: null } as unknown as DataContextValue);
    await flush();
    return account;
  }

  test("the first upload, closed halfway, goes on where it was", async () => {
    await db.write(task("t1"), task("t2"));
    let app = await openApp();
    expect(state).toEqual({ status: "guest" });
    await app.signIn("neo", "right");
    expect(state).toMatchObject({ status: "confirm-upload" });
    expect(server.paths()).toEqual(["sign-in/username"]);

    server.next.upload = ["never"];
    await app.confirmUpload(true);
    await flush();
    expect(state).toMatchObject({ status: "signed-in", sync: { firstUpload: { total: 2 }, pending: 2 } });

    void db.disconnect();
    app = await openApp();
    await flush();
    expect(server.received).toEqual(["tasks/t1", "tasks/t2"]);
    expect(state).toMatchObject({ status: "signed-in", sync: { firstUpload: null, pending: 0, caughtUp: true, firstDownload: "done" } });
  });

  test("not now, with no connection: the device as it was, and nothing on the server", async () => {
    await db.write(task("t1"), task("t2"));
    const app = await openApp();
    await app.signIn("neo", "right");
    db.serviceUp = false;
    await app.confirmUpload(true);
    await flush(20_000);
    expect(state).toMatchObject({ status: "signed-in", sync: { connection: "offline", canUndo: true, firstUpload: { total: 2 } } });
    await Promise.all([app.undoSignIn(), flush(60_000)]);
    expect(state).toEqual({ status: "guest" });
    expect(server.sessions.size).toBe(0);
    expect(server.received).toEqual([]);
    expect(await localAccount(db).owner()).toBeNull();
    expect(await db.waiting()).toEqual(["tasks/t1", "tasks/t2"]);

    // With a connection, the same data goes to another account.
    db.serviceUp = true;
    await app.signIn("ana", "right");
    await app.confirmUpload(true);
    await flush();
    expect(state).toMatchObject({ status: "signed-in", sync: { canUndo: false, firstDownload: "done", caughtUp: true } });
    expect(server.received).toEqual(["tasks/t1", "tasks/t2"]);
  });

  test("a sign-out closed halfway finishes on opening, with no server too (C12)", async () => {
    const app = await openApp();
    await app.signIn("neo", "right");
    await flush();
    await db.write(task("t1"));
    await flush();
    server.next.signOut = ["never"];
    void app.signOut();
    await flush();
    expect(state).toMatchObject({ status: "signing-out", step: "server" });

    server.up = false;
    await openApp();
    await flush();
    expect(state).toEqual({ status: "guest" });
    expect(await db.getAll("SELECT id FROM tasks")).toEqual([]);
    expect(await localAccount(db).owner()).toBeNull();
    expect(store.kept.size).toBe(0);
  });

  test("a routine stays editable while the token is renewed, and not after a night asleep", async () => {
    const app = await openApp();
    await app.signIn("neo", "right");
    await flush();
    expect(state).toMatchObject({ status: "signed-in", sync: { caughtUp: true, connection: "online" } });
    db.setStatus({ connected: false });
    await flush(1_000);
    db.setStatus({ connected: true });
    db.setStatus({ lastSyncedAt: Date.now() });
    await flush(5_000);
    expect(state).toMatchObject({ sync: { caughtUp: true, connection: "online" } });
    server.up = false;
    backend.wake(8 * 3_600_000);
    await flush();
    expect(state).toMatchObject({ status: "signed-in", sync: { caughtUp: false } });
  });
});
