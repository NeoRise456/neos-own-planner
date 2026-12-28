/** Reading PowerSync's status: the tests of the desktop's `sync.rs`, and the follower with a clock. */
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { REOPENS_WITHIN_MS, type Seen, type SyncReport, Tracker, followStatus, reopening } from "../src/index";
import { engine, task } from "./engine";

const DOWN: Seen = { connected: false, failed: false, uploadsFailing: false, progress: null, lastSyncedAt: null };
const up = (lastSyncedAt: number | null): Seen => ({ ...DOWN, connected: true, lastSyncedAt });

describe("the tracker", () => {
  test("catches up once all is sent and received", () => {
    const t = new Tracker();
    expect(t.read(DOWN, 3).connection).toBe("connecting");
    expect(t.read(up(null), 3)).toMatchObject({ connection: "online", caughtUp: false, synced: false });
    expect(t.read(up(null), 0).caughtUp).toBe(false); // sent, not received yet
    expect(t.read(up(10), 0)).toMatchObject({ caughtUp: true, synced: true });
  });

  test("an edit does not undo catching up", () => {
    const t = new Tracker();
    t.read(up(null), 0);
    expect(t.read(up(10), 0).caughtUp).toBe(true);
    expect(t.read(up(10), 1)).toMatchObject({ caughtUp: true, pending: 1 });
  });

  test("an old sync does not count for a new connection", () => {
    const t = new Tracker();
    t.read({ ...DOWN, lastSyncedAt: 10 }, 0);
    expect(t.read(up(10), 0).caughtUp).toBe(false);
    expect(t.read(up(20), 0).caughtUp).toBe(true);
    expect(t.read({ ...DOWN, lastSyncedAt: 20 }, 0).caughtUp).toBe(false);
    expect(t.read(up(20), 0).caughtUp).toBe(false);
  });

  test("a break counts though PowerSync still says connected", () => {
    const t = new Tracker();
    t.read(up(null), 0);
    t.read(up(10), 0);
    expect(t.read({ ...up(10), failed: true }, 0)).toMatchObject({ connection: "offline", caughtUp: false });
    // Trying again: still offline, then back with the old error not cleared yet.
    expect(t.read({ ...DOWN, failed: true, lastSyncedAt: 10 }, 0).connection).toBe("offline");
    expect(t.read({ ...up(10), failed: true }, 0)).toMatchObject({ connection: "online", caughtUp: false });
    expect(t.read(up(20), 0).caughtUp).toBe(true);
  });

  test("receiving without being able to send is offline", () => {
    const t = new Tracker();
    t.read(up(null), 0);
    expect(t.read(up(10), 0).caughtUp).toBe(true);
    expect(t.read({ ...up(10), uploadsFailing: true }, 1)).toMatchObject({ connection: "offline", caughtUp: false });
    expect(t.read(up(10), 0)).toMatchObject({ connection: "online", caughtUp: true });
  });

  test("a new token is not a lost connection", () => {
    const t = new Tracker();
    t.read(up(null), 0);
    const inStep = t.read(up(10), 0);
    const down = { ...DOWN, lastSyncedAt: 10 };
    expect(reopening(t.read(down, 0), inStep)).toBe(true);
    expect(reopening(t.read(up(10), 0), inStep)).toBe(true);
    expect(reopening(t.read(up(20), 0), inStep)).toBe(false);
    expect(reopening(t.read({ ...down, failed: true }, 0), inStep)).toBe(false);
    expect(reopening(new Tracker().read(DOWN, 0), null)).toBe(false);
  });
});

describe("the follower", () => {
  beforeEach(() => void vi.useFakeTimers({ now: Date.UTC(2026, 11, 27) }));
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });
  const flush = () => vi.advanceTimersByTimeAsync(0);

  async function inStep() {
    const db = await engine();
    const told: SyncReport[] = [];
    const follower = await followStatus(db, (r) => told.push(r));
    db.setStatus({ connected: true });
    db.setStatus({ lastSyncedAt: 10 });
    await flush();
    expect(told.at(-1)).toMatchObject({ connection: "online", caughtUp: true });
    told.length = 0;
    return { db, told, follower };
  }

  test("reports before it resolves, with what's waiting, also with no connection", async () => {
    const db = await engine();
    await db.write(task("a"), task("b"));
    db.setStatus({ lastSyncedAt: 5 });
    const told: SyncReport[] = [];
    await followStatus(db, (r) => told.push(r));
    expect(told).toEqual([{ connection: "connecting", caughtUp: false, synced: true, progress: null, pending: 2, lastSyncedAt: 5 }]);
    await db.write(task("c"));
    await flush();
    expect(told.at(-1)).toMatchObject({ pending: 3 });
  });

  test("tells the first download's progress, and nothing twice", async () => {
    const db = await engine();
    const told: SyncReport[] = [];
    await followStatus(db, (r) => told.push(r));
    db.setStatus({ connected: true, progress: [0, 0] });
    await flush();
    for (let i = 0; i < 3; i++) {
      db.setStatus({ progress: [1, 4] });
      await flush();
    }
    expect(told.map((r) => r.progress)).toEqual([null, null, 0.25]);
  });

  test("a connection that reopens within 2 s isn't told", async () => {
    const { db, told } = await inStep();
    db.setStatus({ connected: false });
    await vi.advanceTimersByTimeAsync(500);
    db.setStatus({ connected: true });
    await vi.advanceTimersByTimeAsync(500);
    db.setStatus({ lastSyncedAt: 20 });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(told).toEqual([expect.objectContaining({ connection: "online", caughtUp: true, lastSyncedAt: 20 })]);
  });

  test("one that doesn't is told after 2 s, with nothing else happening", async () => {
    const { db, told } = await inStep();
    db.setStatus({ connected: false });
    await vi.advanceTimersByTimeAsync(REOPENS_WITHIN_MS - 1);
    expect(told).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(told).toEqual([expect.objectContaining({ connection: "connecting", caughtUp: false })]);
  });

  test("a failure is told at once", async () => {
    const { db, told } = await inStep();
    db.setStatus({ connected: false, downloadError: new Error("cut") });
    await flush();
    expect(told).toEqual([expect.objectContaining({ connection: "offline", caughtUp: false })]);
  });

  test("failing uploads are offline, until one gets through", async () => {
    const { told, follower } = await inStep();
    follower.uploadsFailing(true);
    await flush();
    expect(told.at(-1)).toMatchObject({ connection: "offline", caughtUp: false });
    follower.uploadsFailing(false);
    await flush();
    expect(told.at(-1)).toMatchObject({ connection: "online", caughtUp: true });
  });

  test("a connection that closed and opened while counting is another connection", async () => {
    const { db, told } = await inStep();
    db.setStatus({ connected: false });
    db.setStatus({ connected: true });
    await vi.advanceTimersByTimeAsync(REOPENS_WITHIN_MS);
    expect(told.at(-1)).toMatchObject({ connection: "online", caughtUp: false });
  });

  test("after a sleep the old connection doesn't count, and there are no 2 s", async () => {
    const { db, told, follower } = await inStep();
    follower.distrust(); // PowerSync still says connected
    await flush();
    expect(told).toEqual([expect.objectContaining({ connection: "connecting", caughtUp: false })]);
    db.setStatus({ connected: false });
    db.setStatus({ connected: true });
    await flush();
    expect(told.at(-1)).toMatchObject({ connection: "online", caughtUp: false });
    db.setStatus({ lastSyncedAt: 20 });
    await flush();
    expect(told.at(-1)).toMatchObject({ connection: "online", caughtUp: true });
  });

  test("a count that fails is taken again with the next change", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { db, told } = await inStep();
    vi.spyOn(db, "getOptional").mockRejectedValueOnce(new Error("busy"));
    db.setStatus({ connected: false, downloadError: new Error("cut") });
    await flush();
    expect(told).toEqual([]);
    await db.write(task("a"));
    await flush();
    expect(told.at(-1)).toMatchObject({ connection: "offline", pending: 1 });
  });
});
