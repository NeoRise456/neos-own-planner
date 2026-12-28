/**
 * What happens to a phone in a pocket (docs/EDGE-CASES-MOBILE.md, by number): the account, the
 * connector and the real repositories, against the server's own code on PGlite. PowerSync is
 * `engine.ts`, so nothing here proves a download.
 */
import { type Clock, clockAt } from "@planner/core";
import { type Repositories, createRepositories } from "@planner/data";
import type { DataContextValue } from "@planner/data/react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { type TestServer, bearer, startServer } from "../../../apps/server/test/setup";
import { type AccountActions, type AccountState, type SessionStore, type SyncBackend, createAccount, createSyncBackend } from "../src/index";
import { type Engine, engine } from "./engine";

const PASSWORD = "correct horse battery";
const BOGOTA = -300;
let server: TestServer;
let neo: string;

let db: Engine;
let repos: Repositories;
let now: number;
let app: { state: AccountState };
let account: AccountActions;
let backend: SyncBackend;
let store: SessionStore & { kept: Map<string, string> };
let ip: string;
/** What stands between the phone and the server. */
let network: (path: string, ask: () => Promise<Response>, signal: AbortSignal) => Promise<Response>;
const good: typeof network = (_, ask) => ask();
const noNetwork: typeof network = () => Promise.reject(new Error("No connection."));

const clock = (): Clock => clockAt(now, BOGOTA);
const at = (time: string) => (now = Date.parse(`2026-12-27T${time}-05:00`));

/** The app opens: the database and the store are what they were. */
async function open() {
  backend = createSyncBackend({
    apiUrl: "http://localhost:3000",
    syncUrl: "http://localhost:8080",
    database: "planner.db",
    store,
    fetch: (url, init) => network(new URL(url).pathname, async () => server.app.fetch(new Request(url, init), { socketIp: ip }), init.signal),
  });
  // Each opening has its own: one that was killed must not go on writing in the next one's.
  const mine = { state: { status: "loading" } as AccountState };
  app = mine;
  account = createAccount(backend, { get: () => mine.state, set: (s) => void (mine.state = s) });
  account.attach({ db, repos: null } as unknown as DataContextValue);
  await vi.waitFor(() => expect(app.state.status).not.toBe("loading"));
}
/** Android kills it. */
const kill = () => void db.disconnect();

const inStep = () => vi.waitFor(() => expect(app.state).toMatchObject({ status: "signed-in", sync: { connection: "online", caughtUp: true, pending: 0 } }), { timeout: 4_000 });
const offline = () => vi.waitFor(() => expect(app.state).toMatchObject({ status: "signed-in", sync: { connection: "offline", caughtUp: false } }));
const back = async () => {
  network = good;
  backend.wake(0);
  await inStep();
};
type Row = Record<string, unknown> & { id: string };
const onServer = () => server.db.query<Row>("SELECT * FROM tasks WHERE owner_id = $1 ORDER BY id", [neo]);
const here = () => db.getAll<Row>("SELECT * FROM tasks ORDER BY id");
/** The server ends with exactly what the phone shows. */
async function sameOnBoth() {
  const clean = (rows: Row[]) => rows.map(({ owner_id: _, ...row }) => Object.fromEntries(Object.entries(row).filter(([, v]) => v !== null)));
  expect(clean(await onServer())).toEqual(clean(await here()));
}

beforeAll(async () => {
  server = await startServer();
  neo = (await server.createAccount({ username: "neo", email: "neo@example.test", password: PASSWORD })).id;
});
afterAll(() => server.close());

beforeEach(async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  await server.db.exec('DELETE FROM tasks; DELETE FROM "session"');
  db = await engine(20);
  await db.record();
  let made = 0;
  repos = createRepositories(db, { clock, newId: () => `t${String(++made).padStart(3, "0")}`, nowUtc: () => new Date(now).toISOString() });
  const kept = new Map<string, string>();
  store = { kept, get: async (k) => kept.get(k) ?? null, set: async (k, v) => void kept.set(k, v), delete: async (k) => void kept.delete(k) };
  ip = server.newIp();
  network = good;
  at("10:00");
  await open();
});
afterEach(async () => {
  await backend.signOut(db);
  vi.restoreAllMocks();
});

const signIn = async () => {
  expect(await account.signIn("neo", PASSWORD)).toEqual({ ok: true });
  await inStep();
};

test("P41: closed right after a tick, it goes up on the next opening", async () => {
  await signIn();
  const task = await repos.tasks.quickAdd("Gym");
  await inStep();
  at("10:07");
  network = (_, __, signal) => new Promise((_ok, no) => signal.addEventListener("abort", () => no(new Error("Aborted")))); // still in the air
  await repos.tasks.tick(task.id);
  kill();
  expect((await onServer())[0]!.done_at).toBeNull();

  network = good;
  at("18:00");
  await open();
  await inStep();
  expect((await onServer())[0]!.done_at).toBe("2026-12-27T10:07-05:00");
  await sameOnBoth();
});

test("P62: ten hours offline keep the time of each tick", async () => {
  await signIn();
  const tasks = [];
  for (let i = 0; i < 10; i++) tasks.push(await repos.tasks.quickAdd(`Task ${i}`));
  await inStep();
  network = noNetwork;
  for (const [i, task] of tasks.entries()) {
    at(`${11 + i}:0${i}`);
    await repos.tasks.tick(task.id);
  }
  await offline();
  at("22:30");
  await back();
  expect((await onServer()).map((r) => r.done_at)).toEqual(tasks.map((_, i) => `2026-12-27T${11 + i}:0${i}-05:00`));
  await sameOnBoth();
});

describe("P66: a Wi-Fi that wants its page accepted first", () => {
  const page = "<!doctype html><title>Welcome</title>";
  const portals: [string, () => Promise<Response>][] = [
    ["200 with a page", async () => new Response(page, { headers: { "content-type": "text/html" } })],
    ["401 with a page", async () => new Response(page, { status: 401 })],
    ["511 with a page", async () => new Response(page, { status: 511 })],
    // `redirect: "error"`: fetch fails instead of following it with the password.
    ["a redirect", async () => Promise.reject(new TypeError("redirected"))],
  ];
  test.each(portals)("%s: signing in isn't a wrong password nor a session", async (name, portal) => {
    network = portal;
    const answer = await account.signIn("neo", PASSWORD);
    expect(answer).toMatchObject({ ok: false, reason: name.startsWith("511") ? "unknown" : "unreachable" });
    expect(app.state).toEqual({ status: "guest" });
    expect(store.kept.size).toBe(0);
  });

  test.each(portals)("%s: signed in, it's offline and the session goes on", async (_, portal) => {
    await signIn();
    network = portal;
    await repos.tasks.quickAdd("Coffee");
    await offline();
    expect(app.state).toMatchObject({ sync: { pending: 1, rejected: [] } });
    backend.wake(120_000); // also asking for a new token
    await vi.waitFor(() => expect(app.state).toMatchObject({ status: "signed-in", sync: { connection: "offline" } }));
    await back();
    expect((await onServer()).map((r) => r.title)).toEqual(["Coffee"]);
  });
});

test("P69: the network goes after the server took it but before its answer: nothing twice, nothing lost", async () => {
  await signIn();
  const gym = await repos.tasks.quickAdd("Gym");
  await inStep();
  let taken = 0;
  network = async (path, ask) => {
    const answer = await ask();
    if (path !== "/api/upload") return answer;
    expect(answer.status).toBe(200);
    taken++;
    throw new Error("Wi-Fi gone");
  };
  await repos.tasks.quickAdd("Bread");
  await repos.tasks.tick(gym.id);
  const milk = await repos.tasks.quickAdd("Milk");
  await repos.tasks.remove(milk.id);
  await offline();
  expect(taken).toBeGreaterThan(0);
  expect(app.state).toMatchObject({ sync: { rejected: [] } });
  await back();
  expect((await onServer()).map((r) => [r.title, r.done_at])).toEqual([["Gym", "2026-12-27T10:00-05:00"], ["Bread", null]]);
  await sameOnBoth();
  expect(app.state).toMatchObject({ sync: { rejected: [] } });
});

test("P71: only the sync address is blocked: signs in, says it's offline, and can go back", async () => {
  await repos.tasks.quickAdd("Before");
  db.serviceUp = false;
  await account.signIn("neo", PASSWORD);
  await account.confirmUpload(true);
  await offline();
  expect(app.state).toMatchObject({ sync: { firstDownload: { progress: null } } }); // not "done", and not connecting for ever
  const seen = new Set<string>();
  for (let i = 0; i < 20; i++) {
    if (app.state.status === "signed-in") seen.add(app.state.sync.connection);
    await new Promise((r) => setTimeout(r, 10));
  }
  expect([...seen]).toEqual(["offline"]);
  // The first sync can't finish without it, so nothing leaves and signing in can still be undone (P64).
  expect(await onServer()).toEqual([]);
  expect(app.state).toMatchObject({ sync: { canUndo: true, pending: 1 } });
  db.serviceUp = true;
  await inStep();
  expect((await onServer()).map((r) => r.title)).toEqual(["Before"]);
});

test("P71: blocked later on, it says it's offline and still sends", async () => {
  await signIn();
  await inStep();
  db.serviceUp = false;
  db.breakOff(new Error("Blocked."));
  await offline();
  await repos.tasks.quickAdd("After");
  await vi.waitFor(async () => expect((await onServer()).map((r) => r.title)).toEqual(["After"]));
  expect(app.state).toMatchObject({ sync: { connection: "offline" } });
});

test("P74: 200 changes after a week, with the PC used in between", async () => {
  await signIn();
  const tasks = [];
  for (let i = 0; i < 50; i++) tasks.push(await repos.tasks.quickAdd(`Task ${i}`));
  await inStep();
  network = noNetwork;

  // The phone: 200 changes at noon.
  at("12:00");
  for (const [i, task] of tasks.entries()) {
    await repos.tasks.edit(task.id, { notes: `phone ${i}` });
    await repos.tasks.tick(task.id);
    await repos.tasks.untick(task.id);
    if (i % 2 === 0) await repos.tasks.tick(task.id);
    else await repos.tasks.quickAdd(`New ${i}`);
  }
  expect((await db.waiting()).length).toBe(200);

  // The PC, connected: some earlier that day, some later, one deleted.
  const pc = await server.signIn("neo", PASSWORD, server.newIp());
  const patch = (id: string, data: object) => ({ op: "PATCH", table: "tasks", id, data });
  const cancelledAt = (time: string) => ({ cancelled_at: `2026-12-27T${time}-05:00`, done_at: null, logged_at: null, state_at: `2026-12-27T${time}-05:00` });
  const [earlier, later, renamed, deleted] = tasks as unknown as [{ id: string }, { id: string }, { id: string }, { id: string }];
  const res = await server.request("/api/upload", {
    method: "POST",
    headers: { "content-type": "application/json", ...bearer(pc.headers.get("set-auth-token")!) },
    body: JSON.stringify({
      owner: neo,
      changes: [
        patch(earlier.id, cancelledAt("11:00")),
        patch(later.id, cancelledAt("13:00")),
        patch(renamed.id, { title: "Renamed on the PC" }),
        { op: "DELETE", table: "tasks", id: deleted.id },
      ],
    }),
  });
  expect(((await res.json()) as { results: { status: string }[] }).results.map((r) => r.status)).toEqual(Array(4).fill("applied"));

  at("23:00");
  await back();
  const rows = new Map((await onServer()).map((r) => [r.id, r]));
  expect(rows.size).toBe(50 - 1 + 25);
  expect(rows.get(earlier.id)).toMatchObject({ done_at: "2026-12-27T12:00-05:00", cancelled_at: null, notes: "phone 0" }); // the phone was later
  expect(rows.get(later.id)).toMatchObject({ done_at: null, cancelled_at: "2026-12-27T13:00-05:00", notes: "phone 1" }); // the PC was later
  expect(rows.get(renamed.id)).toMatchObject({ title: "Renamed on the PC", notes: "phone 2", done_at: "2026-12-27T12:00-05:00" });
  expect(rows.has(deleted.id)).toBe(false); // deleted wins
  for (const [i, task] of tasks.entries()) if (i > 3) expect(rows.get(task.id)).toMatchObject({ notes: `phone ${i}`, done_at: i % 2 === 0 ? "2026-12-27T12:00-05:00" : null });
  expect(app.state).toMatchObject({ sync: { rejected: [] } });
});

describe("P135: the kept session can't be read any more", () => {
  test.each([
    ["it fails", async () => Promise.reject(new Error("Could not decrypt"))],
    ["it's gone", async () => null],
    ["it's rubbish", async () => "%%%"],
  ])("%s: asks for the password, deletes nothing, and what waited goes up", async (_, get) => {
    await signIn();
    network = noNetwork;
    await repos.tasks.quickAdd("Written offline");
    await offline();
    kill();

    const { get: read, set: write } = store;
    // Android's store: a broken entry also refuses to be written over until it's deleted.
    let broken = true;
    store.get = async (k) => (broken ? get() : read(k));
    store.set = async (k, v) => (broken ? Promise.reject(new Error("Could not encrypt")) : write(k, v));
    const remove = store.delete;
    store.delete = async (k) => ((broken = false), remove(k));

    network = good;
    await open();
    expect(app.state).toMatchObject({ status: "expired", user: { username: "neo" }, pending: 1 });
    expect((await here()).map((r) => r.title)).toEqual(["Written offline"]);
    expect(await onServer()).toEqual([]);
    await signIn();
    expect((await onServer()).map((r) => r.title)).toEqual(["Written offline"]);
    kill();
    await open();
    await inStep();
  });
});

test.each(["online", "offline"])("P149: 20 ticks and unticks end as the last one (%s)", async (how) => {
  await signIn();
  const [odd, even] = [await repos.tasks.quickAdd("Odd"), await repos.tasks.quickAdd("Even")];
  await inStep();
  if (how === "offline") network = noNetwork;
  // All within the same minute, which is all a tick's time says.
  for (let i = 0; i < 20; i++) {
    for (const { id } of [odd, even]) await (i % 2 === 0 ? repos.tasks.tick(id) : repos.tasks.untick(id));
    if (i % 5 === 0) await new Promise((r) => setTimeout(r, 3)); // so uploads get in between
  }
  await repos.tasks.tick(odd.id);
  if (how === "offline") await back();
  else await inStep();
  expect((await onServer()).map((r) => r.done_at)).toEqual(["2026-12-27T10:00-05:00", null]);
  await sameOnBoth();
});
