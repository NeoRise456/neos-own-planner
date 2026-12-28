import { type Clock, clockAt, expandRoutineTasks } from "@planner/core";
import { type Repositories, createRepositories, runQuery } from "@planner/data";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { type TestDb, testDb } from "../../data/test/sqlite";
import { type SyncState, accountStore, tickReminder, untilInStep, untilSent } from "../src/index";

const DAY = "2026-12-16";
let db: TestDb;
let repos: Repositories;
let now: Clock;
/** What sync brings down when it's waited for, and whether that was everything. */
let sync: () => Promise<boolean>;
let waited: number;

const at = (time: string, day = DAY) => {
  now = clockAt(Date.parse(`${day}T${time}:00Z`), 0);
};
const done = (taskId: string, day = DAY) => tickReminder({ type: "reminder", taskId, day }, { db, repos, inStep: () => (waited++, sync()) });
const stored = (id: string) => repos.tasks.get(id);

beforeEach(() => {
  db = testDb();
  let n = 0;
  repos = createRepositories(db, { clock: () => now, newId: () => `id-${++n}` });
  sync = async () => true;
  waited = 0;
  at("17:50");
});

const gym = () => repos.tasks.create({ title: "Gym", tags: [], startDate: DAY, startTime: "18:00", duration: 60 });
type Entry = Parameters<Repositories["routines"]["addEntry"]>[1];
async function routine(entry: Pick<Entry, "title" | "perDay">) {
  at("09:00");
  const { id } = await repos.routines.create({ title: "Health", startDate: "2026-12-01", endDate: "2026-12-31" });
  await repos.routines.addEntry(id, { tags: [], rule: { freq: "daily", interval: 1 }, ...entry });
  await repos.routines.publish(id);
  at("19:30");
}
const water = () => routine({ title: "Water", perDay: { kind: "count", count: 4, dueTime: "20:00" } });
async function copies(day = DAY) {
  const [routines, entries, saved] = await Promise.all([runQuery(db, repos.routines.all()), runQuery(db, repos.routines.entries()), runQuery(db, repos.tasks.savedCopies(day, day))]);
  return expandRoutineTasks({ routines, entries, saved, from: day, to: day }).sort((a, b) => a.occurrenceSlot! - b.occurrenceSlot!);
}
const doneSlots = async (day = DAY) => (await copies(day)).filter((t) => t.doneAt).map((t) => t.occurrenceSlot);

describe("Done on a reminder", () => {
  test("ticks a one-off as done now, without waiting for the server", async () => {
    const { id } = await gym();
    expect(await done(id)).toBe("ticked");
    expect(await stored(id)).toMatchObject({ doneAt: "2026-12-16T17:50+00:00", loggedAt: "2026-12-16T17:50+00:00" });
    expect(waited).toBe(0);
  });

  test("its time ran out, on another day too: done now", async () => {
    const { id } = await gym();
    at("09:15", "2026-12-17");
    expect(await done(id)).toBe("ticked");
    expect(await stored(id)).toMatchObject({ startDate: DAY, doneAt: "2026-12-17T09:15+00:00" });
  });

  test("done or cancelled already: it stays exactly as it was", async () => {
    const ticked = await gym();
    await repos.tasks.tick(ticked);
    const cancelled = await gym();
    await repos.tasks.cancel(cancelled);
    const before = [await stored(ticked.id), await stored(cancelled.id)];
    at("17:55");
    expect(await done(ticked.id)).toBe("nothing");
    expect(await done(cancelled.id)).toBe("nothing");
    expect([await stored(ticked.id), await stored(cancelled.id)]).toEqual(before);
  });

  test("a routine task nobody touched is saved from its day", async () => {
    await routine({ title: "Pills", perDay: { kind: "times", times: [{ startTime: "08:00" }, { startTime: "20:00" }] } });
    const evening = (await copies())[1]!;
    expect(await stored(evening.id)).toBeNull();
    expect(await done(evening.id)).toBe("ticked");
    expect(await stored(evening.id)).toMatchObject({ title: "Pills", startTime: "20:00", occurrenceDate: DAY, doneAt: "2026-12-16T19:30+00:00" });
    // Two times a day are two tasks, not a count: the morning's stays missed.
    expect(await done(evening.id)).toBe("nothing");
    expect(await doneSlots()).toEqual([evening.occurrenceSlot]);
  });

  test("a count ticks its next copy, whichever the reminder was about", async () => {
    await water();
    const first = (await copies())[0]!;
    expect(await done(first.id)).toBe("ticked");
    expect(await doneSlots()).toHaveLength(1);
    // The reminder still on another screen names the first one.
    expect(await done(first.id)).toBe("ticked");
    const all = await copies();
    await repos.tasks.cancel(all[2]!);
    expect(await done(first.id)).toBe("ticked");
    expect((await copies()).map((t) => (t.doneAt ? "done" : t.cancelledAt ? "cancelled" : "open"))).toEqual(["done", "done", "cancelled", "done"]);
    expect(await done(first.id)).toBe("nothing");
    expect(await doneSlots("2026-12-17")).toEqual([]);
  });

  test("a copy moved to another day isn't counted with the ones that stayed", async () => {
    await water();
    const [first] = await copies();
    await repos.tasks.move(first!, { startDate: "2026-12-18", dueDate: "2026-12-18", dueTime: "20:00" });
    expect(await done(first!.id)).toBe("ticked");
    expect((await stored(first!.id))!.doneAt).toBeDefined();
    expect(await doneSlots()).toEqual([]);
  });

  test("one made on the PC comes down first", async () => {
    let id = "";
    sync = async () => {
      id = (await gym()).id;
      return true;
    };
    expect(await done("id-1")).toBe("ticked");
    expect((await stored(id))!.doneAt).toBeDefined();
  });

  test("one that isn't here: deleted if everything came down, else it can't be known", async () => {
    expect(await done("elsewhere")).toBe("nothing");
    sync = async () => false;
    expect(await done("elsewhere")).toBe("not-here");
    expect(waited).toBe(2);
    expect(db.writes).toEqual([]);
  });

  test("changed by sync while it was being ticked: nothing; any other failure is told", async () => {
    const { id } = await gym();
    const tick = repos.tasks.tick;
    repos.tasks.tick = async (ref) => {
      await repos.tasks.cancel(id);
      return tick(ref);
    };
    expect(await done(id)).toBe("nothing");
    expect((await stored(id))!.doneAt).toBeUndefined();

    const other = await gym();
    repos.tasks.tick = () => Promise.reject(new Error("database or disk is full"));
    await expect(done(other.id)).rejects.toThrow("disk is full");
  });
});

describe("waiting for sync", () => {
  const SYNC: SyncState = { connection: "online", caughtUp: true, firstDownload: "done", firstUpload: null, pending: 0, canUndo: false, lastSyncedAt: "2026-12-16T17:50:00.000Z", rejected: [] };
  const user = { id: "u1", username: "neo" };
  const signedIn = (sync: Partial<SyncState> = {}) => accountStore.set({ status: "signed-in", user, sync: { ...SYNC, ...sync } });
  const PRESSED = Date.parse("2026-12-16T18:30:00Z");

  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    accountStore.set({ status: "loading" });
  });

  test("in step already, or as soon as it is", async () => {
    signedIn();
    expect(await untilInStep(8_000)).toBe(true);
    accountStore.set({ status: "loading" });
    const waiting = untilInStep(8_000);
    signedIn({ caughtUp: false });
    signedIn();
    expect(await waiting).toBe(true);
  });

  test("a connection from before the press doesn't count: it may be dead", async () => {
    signedIn();
    const waiting = untilInStep(8_000, PRESSED);
    signedIn({ caughtUp: false });
    signedIn({ lastSyncedAt: "2026-12-16T18:30:02.000Z" });
    expect(await waiting).toBe(true);
  });

  test("no session, or too long: it isn't", async () => {
    accountStore.set({ status: "expired", user, pending: 0 });
    expect(await untilInStep(8_000)).toBe(false);
    signedIn({ caughtUp: false, connection: "offline" });
    const waiting = untilInStep(8_000);
    await vi.advanceTimersByTimeAsync(8_000);
    expect(await waiting).toBe(false);
  });

  test("sent once the queue is empty; it gives up in time, and at once with no session", async () => {
    await db.execute("CREATE TABLE ps_crud (id INTEGER PRIMARY KEY, data TEXT)");
    signedIn();
    expect(await untilSent(db, 5_000)).toBe(true);
    await db.execute("INSERT INTO ps_crud (data) VALUES ('{}')");
    const late = untilSent(db, 5_000);
    await vi.advanceTimersByTimeAsync(6_000);
    expect(await late).toBe(false);
    const sent = untilSent(db, 5_000);
    await db.execute("DELETE FROM ps_crud");
    await vi.advanceTimersByTimeAsync(500);
    expect(await sent).toBe(true);
    await db.execute("INSERT INTO ps_crud (data) VALUES ('{}')");
    accountStore.set({ status: "expired", user, pending: 1 });
    expect(await untilSent(db, 5_000)).toBe(false);
  });
});
