import type { Clock, Routine, RoutineEntry, Task } from "@planner/core";
import { copyId, publishRoutine } from "@planner/core";
import { expect, test, vi } from "vitest";
import {
  consistencyLine,
  entriesLabel,
  entryCounts,
  groupRoutines,
  groupsSummary,
  percentLabel,
  recentStates,
  routineQuestion,
  routineSteps,
  takeRoutineStep,
} from "../src/index";

const clock: Clock = { at: "2026-11-11T12:00", offset: -300 };
const base: Routine = { id: "r", title: "Exercise plan", startDate: "2026-11-02", endDate: "2026-11-30", lineage: "r" };
const published: Routine = { ...base, publishedAt: "2026-11-02T08:00-05:00" };
const entry = (more: Partial<RoutineEntry> = {}): RoutineEntry => ({
  id: "e",
  routineId: "r",
  versions: [{ from: "2026-11-02", title: "Gym", tags: [], rule: { freq: "daily", interval: 1 }, perDay: { kind: "times", times: [{}] } }],
  ...more,
});
/** The task of a day, touched. */
const copy = (day: string, more: Partial<Task> = {}): Task => ({
  id: copyId("e", day, 1),
  title: "Gym",
  tags: [],
  startDate: day,
  routineEntryId: "e",
  occurrenceDate: day,
  occurrenceSlot: 1,
  ...more,
});
const done = (day: string) => copy(day, { doneAt: `${day}T10:00-05:00` });

test("the list's summary counts each group, and leaves out the empty ones", () => {
  const today = "2026-11-11";
  expect(groupsSummary(groupRoutines([published], "2026-11-11"))).toBe("1 active");
  const ended = (id: string, endDate: string): Routine => ({ ...published, id, startDate: "2024-01-01", endDate });
  expect(groupsSummary(groupRoutines([base, { ...base, id: "d" }, ended("a", "2025-02-01"), ended("b", "2026-02-01")], "2026-11-11"))).toBe("0 active · 2 drafts · 2 ended");
});

test("removed entries aren't counted", () => {
  const n = entryCounts([entry(), entry({ id: "gone", removedFrom: "2026-11-11" })], "2026-11-11");
  expect(n.get("r")).toBe(1);
  expect([0, 1, 3].map(entriesLabel)).toEqual(["No entries yet", "1 entry", "3 entries"]);
});

test("the number, and why there's none", () => {
  expect(percentLabel({ done: 23, missed: 5, rate: 23 / 28 })).toBe("82%");
  expect(percentLabel()).toBe("—");
  const none = { done: 0, missed: 0, rate: null };
  expect(consistencyLine(none, "upcoming")).toBe("It hasn't started yet.");
  expect(consistencyLine(none, "active")).toBe("Nothing to count yet.");
  expect(consistencyLine({ done: 23, missed: 5, rate: 23 / 28 }, "active")).toBe("23 of 28 done");
});

test("the squares are what was done or missed, up to today, the latest ones", () => {
  const saved = [done("2026-11-03"), copy("2026-11-04", { cancelledAt: "2026-11-04T10:00-05:00" })];
  const all = recentStates({ routine: published, entry: entry(), saved, clock });
  // 2 to 10 November; the 4th was cancelled, today is still to do.
  expect(all).toEqual(["missed", "done", ...Array(6).fill("missed")]);
  expect(recentStates({ routine: published, entry: entry(), saved, clock }, 3)).toEqual(["missed", "missed", "missed"]);
  expect(recentStates({ routine: { ...published, startDate: "2026-12-01", endDate: "2026-12-31" }, entry: entry(), saved: [], clock })).toEqual([]);
});

test("a draft is published or deleted; without entries, not published yet", () => {
  expect(routineSteps(base, 0, [], clock)).toEqual({ publish: "Add at least one entry to publish.", delete: null });
  expect(routineSteps(base, 2, [], clock)).toEqual({ publish: null, delete: null });
});

test("published with nothing done: everything can be undone", () => {
  expect(routineSteps(published, 1, [copy("2026-11-04")], clock)).toEqual({ end: null, unpublish: null, delete: null });
});

test("published with something done: it can only be ended", () => {
  const steps = routineSteps(published, 1, [done("2026-11-03")], clock);
  expect(steps.end).toBeNull();
  expect(steps.unpublish).toBe("It has done tasks.");
  expect(steps.delete).toBe("It has done tasks. End it to stop it: that keeps its history.");
});

test("ending: not before it starts, nor twice, nor once it's over", () => {
  expect(routineSteps({ ...published, startDate: "2026-11-20" }, 1, [], clock).end).toMatch(/hasn't started/);
  expect(routineSteps({ ...published, endDate: "2026-11-11" }, 1, [], clock).end).toBe("It already ends today.");
  const over = routineSteps({ ...published, endDate: "2026-11-10" }, 1, [done("2026-11-03")], clock);
  expect(over).not.toHaveProperty("end");
  expect(over.delete).toBe("It has done tasks. Its history stays.");
});

test("what's offered agrees with core", () => {
  expect(publishRoutine(base, [entry()], clock).ok).toBe(true);
  expect(publishRoutine(base, [], clock).ok).toBe(false);
});

test("deleting says what goes with it", () => {
  expect(routineQuestion("delete", base, "2026-11-11").body).toMatch(/never published/);
  expect(routineQuestion("delete", published, "2026-11-11").confirm).toBe("Delete routine");
  expect(routineQuestion("publish", base, "2026-11-11").cancel).toBe("Not yet");
});

test("publishing says when its tasks start", () => {
  expect(routineQuestion("publish", base, "2026-11-11").done).toBe("Published. Its tasks start today.");
  expect(routineQuestion("publish", { ...base, startDate: "2026-11-16" }, "2026-11-11").done).toBe("Published. Its tasks start on 16 Nov.");
});

test("each step runs its own action", async () => {
  const repo = { publish: vi.fn(), end: vi.fn(), unpublish: vi.fn(), remove: vi.fn() };
  await takeRoutineStep("delete", "r", repo);
  await takeRoutineStep("end", "r", repo);
  expect(repo.remove).toHaveBeenCalledWith("r");
  expect(repo.end).toHaveBeenCalledWith("r");
  expect(repo.publish).not.toHaveBeenCalled();
});
