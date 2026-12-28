import { type Clock, type Routine, type RoutineEntry, type Task, copyId, routineConsistency } from "@planner/core";
import { expect, test, vi } from "vitest";
import { scoreKeeper } from "../src/routine-scores";

const clock: Clock = { at: "2026-11-11T12:00", offset: -300 };
const later: Clock = { at: "2026-11-11T12:01", offset: -300 };
const routine = (id: string, endDate: string): Routine => ({ id, title: id, startDate: "2026-11-02", endDate, lineage: id, publishedAt: "2026-11-02T08:00-05:00" });
const entry = (routineId: string): RoutineEntry => ({
  id: `e-${routineId}`,
  routineId,
  versions: [{ from: "2026-11-02", title: "Gym", tags: [], rule: { freq: "daily", interval: 1 }, perDay: { kind: "times", times: [{}] } }],
});
const done = (routineId: string, day: string, startDate = day): Task => ({
  id: copyId(`e-${routineId}`, day, 1),
  title: "Gym",
  tags: [],
  startDate,
  routineEntryId: `e-${routineId}`,
  occurrenceDate: day,
  occurrenceSlot: 1,
  doneAt: `${day}T10:00-05:00`,
});

const running = routine("running", "2026-11-30");
const over = routine("over", "2026-11-08");
const entries = [entry("running"), entry("over")];
const saved = [done("running", "2026-11-03"), done("over", "2026-11-04")];

function watched() {
  const work = vi.fn(routineConsistency);
  const keeper = scoreKeeper(work);
  const worked = () => work.mock.calls.splice(0).map(([input]) => input.routine.id);
  return { keeper, worked };
}

test("the same numbers as each routine's own page", () => {
  const scores = scoreKeeper().scores([running, over], entries, saved, clock);
  for (const r of [running, over]) {
    const mine = saved.filter((t) => t.routineEntryId === `e-${r.id}`);
    expect(scores.get(r.id)).toEqual(routineConsistency({ routine: r, entries, saved: mine, now: clock }).overall);
  }
  expect(scores.get("over")).toEqual({ done: 1, missed: 6, rate: 1 / 7 });
});

test("only the routine that changed is worked out again", () => {
  const { keeper, worked } = watched();
  keeper.scores([running, over], entries, saved, clock);
  expect(worked()).toEqual(["running", "over"]);
  keeper.scores([running, over], [...entries], [...saved], clock);
  expect(worked()).toEqual([]);
  const more = [...saved, done("over", "2026-11-05")];
  const scores = keeper.scores([running, over], entries, more, clock);
  expect(worked()).toEqual(["over"]);
  expect(scores.get("over")!.done).toBe(2);
  keeper.scores([{ ...running, endDate: "2026-12-10" }, over], entries, more, clock);
  expect(worked()).toEqual(["running"]);
});

test("time only matters while something in it can still run out", () => {
  const { keeper, worked } = watched();
  keeper.scores([running, over], entries, saved, clock);
  worked();
  keeper.scores([running, over], entries, saved, later);
  expect(worked()).toEqual(["running"]);
  // A task of the one that's over, moved to today.
  const moved = [...saved, { ...done("over", "2026-11-06", "2026-11-11"), doneAt: undefined }];
  keeper.scores([over], entries, moved, clock);
  worked();
  keeper.scores([over], entries, moved, later);
  expect(worked()).toEqual(["over"]);
});

test("a deleted routine leaves, and the last ones can be read without working", () => {
  const { keeper, worked } = watched();
  keeper.scores([running, over], entries, saved, clock);
  keeper.scores([running], entries, saved, clock);
  worked();
  expect([...keeper.last().keys()]).toEqual(["running"]);
  expect(worked()).toEqual([]);
});
