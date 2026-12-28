import { type Clock, DEFAULT_REMINDERS, clockAt, dueMorningSummary, dueReminders, expandRoutineTasks } from "@planner/core";
import { type Repositories, createRepositories, runQuery } from "@planner/data";
import { beforeEach, describe, expect, test } from "vitest";
import { type TestDb, testDb } from "../../data/test/sqlite";
import { readNotice, staleNotices, tagOnScreen, tapStep } from "../src/index";

describe("what a tap opens", () => {
  test("a reminder's task on its day, or the summary's day", () => {
    // What Android adds to `data` when the notification opens the app is ignored.
    const extra = { tag: "start:gym:2026-12-16T18:00", "google.message_id": "0:1", from: "123" };
    expect(readNotice({ type: "reminder", taskId: "gym", day: "2026-12-16", ...extra })).toEqual({ type: "reminder", taskId: "gym", day: "2026-12-16" });
    expect(readNotice({ type: "summary", day: "2026-12-16", ...extra })).toEqual({ type: "summary", day: "2026-12-16" });
  });

  test("anything else opens nothing", () => {
    const wrong = [
      null,
      undefined,
      "reminder",
      {},
      { type: "reminder", taskId: "gym" },
      { type: "reminder", taskId: "gym", day: "2026-02-30" },
      { type: "reminder", taskId: "", day: "2026-12-16" },
      { type: "reminder", taskId: 7, day: "2026-12-16" },
      { type: "reminder", taskId: "x".repeat(101), day: "2026-12-16" },
      { type: "summary", day: "../settings" },
      { type: "settings", day: "2026-12-16" },
    ];
    for (const data of wrong) expect(readNotice(data)).toBeNull();
  });

  test("it waits under the account's screens, and is forgotten without an account", () => {
    expect(tapStep("loading", false)).toBe("wait");
    expect(tapStep("signed-in", true)).toBe("wait");
    expect(tapStep("signed-in", false)).toBe("open");
    // The session ended, but the data is here.
    expect(tapStep("expired", false)).toBe("open");
    expect(tapStep("confirm-upload", true)).toBe("wait");
    expect(tapStep("signing-out", true)).toBe("drop");
    expect(tapStep("guest", false)).toBe("drop");
  });
});

test("the tag of a notification, drawn by the app or by Android", () => {
  expect(tagOnScreen("start:gym:2026-12-16T18:00")).toBe("start:gym:2026-12-16T18:00");
  expect(tagOnScreen("expo-notifications://foreign_notifications?tag=start%3Agym%3A2026-12-16T18%3A00&id=0")).toBe("start:gym:2026-12-16T18:00");
  expect(tagOnScreen("expo-notifications://foreign_notifications?id=3")).toBe("");
  expect(tagOnScreen("expo-notifications://foreign_notifications?tag=%E0%A4%A&id=0")).toBe("");
});

describe("which ones go", () => {
  let db: TestDb;
  let repos: Repositories;
  let now: Clock;
  let inStep: boolean;
  let found: Set<string>;

  const at = (time: string, day = "2026-12-16") => {
    now = clockAt(Date.parse(`${day}T${time}:00Z`), 0);
  };
  const stale = (...tags: string[]) => staleNotices(tags, { db, repos, clock: () => now, inStep: () => inStep }, found);

  beforeEach(() => {
    db = testDb();
    let n = 0;
    repos = createRepositories(db, { clock: () => now, newId: () => `id-${++n}` });
    inStep = true;
    found = new Set();
    at("17:50");
  });

  /** Gym at 18:00 for an hour, and the tag the server gives its reminder. */
  async function gym() {
    const task = await repos.tasks.create({ title: "Gym", tags: [], startDate: "2026-12-16", startTime: "18:00", duration: 60 });
    const [reminder] = dueReminders({ tasks: [task], defaults: DEFAULT_REMINDERS, now });
    return { task, tag: reminder!.key };
  }

  /** Water, four times by 20:00: one reminder for all. */
  async function water() {
    at("09:00");
    const routine = await repos.routines.create({ title: "Health", startDate: "2026-12-01", endDate: "2026-12-31" });
    await repos.routines.addEntry(routine.id, { title: "Water", tags: [], rule: { freq: "daily", interval: 1 }, perDay: { kind: "count", count: 4, dueTime: "20:00" } });
    await repos.routines.publish(routine.id);
    at("19:30");
    const [routines, entries] = await Promise.all([runQuery(db, repos.routines.all()), runQuery(db, repos.routines.entries())]);
    const copies = expandRoutineTasks({ routines, entries, saved: [], from: "2026-12-16", to: "2026-12-16" });
    const reminders = dueReminders({ tasks: copies, defaults: DEFAULT_REMINDERS, now });
    expect(reminders).toHaveLength(1);
    return { copies, tag: reminders[0]!.key };
  }

  test("not while its task can still be done, also once it started", async () => {
    const { tag } = await gym();
    expect(await stale(tag)).toEqual([]);
    at("18:30");
    expect(await stale(tag)).toEqual([]);
    at("19:01");
    expect(await stale(tag)).toEqual([tag]);
  });

  test("done or cancelled, also with no connection; undone, it isn't taken away", async () => {
    const { task, tag } = await gym();
    inStep = false;
    await repos.tasks.tick(task);
    expect(await stale(tag)).toEqual([tag]);
    await repos.tasks.untick(task);
    expect(await stale(tag)).toEqual([]);
    await repos.tasks.cancel(task);
    expect(await stale(tag)).toEqual([tag]);
  });

  test("moved: the old one goes, the new one stays", async () => {
    const { task, tag } = await gym();
    await repos.tasks.move(task, { startDate: "2026-12-16", startTime: "21:00" });
    expect(await stale(tag, `start:${task.id}:2026-12-16T21:00`)).toEqual([tag]);
  });

  test("a start and a deadline of the same task are two reminders", async () => {
    const task = await repos.tasks.create({ title: "Essay", tags: [], startDate: "2026-12-16", startTime: "18:00", dueDate: "2026-12-16", dueTime: "22:00" });
    const [start, due] = [`start:${task.id}:2026-12-16T18:00`, `deadline:${task.id}:2026-12-16T22:00`];
    expect(await stale(start, due)).toEqual([]);
    await repos.tasks.edit(task, { dueTime: "23:00" });
    expect(await stale(start, due)).toEqual([due]);
  });

  test("one not here yet stays until everything came down, or its moment passes", async () => {
    const tag = "start:made-on-the-pc:2026-12-16T18:00";
    inStep = false;
    expect(await stale(tag)).toEqual([]);
    at("18:01");
    expect(await stale(tag)).toEqual([tag]);
    at("17:50");
    inStep = true;
    expect(await stale(tag)).toEqual([tag]);
  });

  test("deleted or moved with no connection: it was here before, so it goes", async () => {
    const { task, tag } = await gym();
    inStep = false;
    expect(await stale(tag)).toEqual([]);
    await repos.tasks.remove(task);
    expect(await stale(tag)).toEqual([tag]);
  });

  test("copies that share a reminder: it goes with the last one", async () => {
    const { copies, tag } = await water();
    expect(await stale(tag)).toEqual([]);
    for (const copy of copies.slice(0, 3)) await repos.tasks.tick(copy);
    expect(await stale(tag)).toEqual([]);
    await repos.tasks.cancel(copies[3]!);
    expect(await stale(tag)).toEqual([tag]);
  });

  test("a routine task moved to another day has its reminder there", async () => {
    const { copies, tag } = await water();
    for (const copy of copies) await repos.tasks.move(copy, { startDate: "2026-12-18", dueDate: "2026-12-18", dueTime: "20:00" });
    expect(await stale(tag, tag.replace("12-16", "12-18"))).toEqual([tag]);
  });

  test("a routine that was unpublished takes its reminders with it", async () => {
    const { tag } = await water();
    const [routine] = await runQuery(db, repos.routines.all());
    await repos.routines.unpublish(routine!.id);
    expect(await stale(tag)).toEqual([tag]);
  });

  test("summaries: only today's stays", async () => {
    await gym();
    at("08:00");
    const tasks = await runQuery(db, repos.tasks.aroundDay("2026-12-16"));
    const tag = dueMorningSummary({ tasks, defaults: DEFAULT_REMINDERS, now })!.key;
    expect(await stale(tag, "summary:2026-12-15")).toEqual(["summary:2026-12-15"]);
    at("00:01", "2026-12-17");
    expect(await stale(tag)).toEqual([tag]);
  });

  test("a tag that isn't a reminder's is left alone, and reads nothing", async () => {
    const other = ["", "u3Jk2-code-of-an-old-server", "start:gym", "start:gym:2026-13-40T18:00", "summary:today"];
    const read = { ...db, getAll: () => Promise.reject(new Error("read")) };
    expect(await staleNotices(other, { db: read, repos, clock: () => now, inStep: () => true }, found)).toEqual([]);
  });
});
