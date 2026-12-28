import { type Task, createTask } from "@planner/core";
import { expect, test } from "vitest";
import { type TaskDraft, changedTags, draftSummary, readTaskDraft, taskDraft, withDueDate, withStartDate, withStartTime } from "../src/index";

const dentist = { title: "Dentist", startDate: "2026-11-12", startTime: "15:00", duration: 60 };
const made = (fields: Parameters<typeof createTask>[1]): Task => {
  const result = createTask("t1", fields);
  if (!result.ok) throw new Error(result.errors[0].message);
  return result.value;
};

/** Opens the form on `task`, changes it, and saves when the task is already `now`. */
const edit = (task: Task, change: (d: TaskDraft) => TaskDraft, now = task) => readTaskDraft(change(taskDraft(task)), { task: now, opened: taskDraft(task) });

test("a task goes into the form and comes out the same", () => {
  const draft = taskDraft(dentist);
  expect(draft).toMatchObject({ startTime: "15:00", endTime: "16:00", duration: "" });
  expect(readTaskDraft(draft)).toEqual({ fields: expect.objectContaining(dentist) });
  expect(taskDraft({ title: "Read", duration: 90 })).toMatchObject({ endTime: "", duration: "1h 30m" });
});

test("the start moves its end along, and the length survives losing or getting a time", () => {
  const moved = withStartTime(taskDraft(dentist), "09:30");
  expect(moved.endTime).toBe("10:30");
  const floating = withStartTime(moved, "");
  expect(floating).toMatchObject({ startTime: "", endTime: "", duration: "1h" });
  expect(withStartTime(floating, "20:00")).toMatchObject({ endTime: "21:00" });
  // No length, or one that can't be read: just the time.
  expect(withStartTime({ ...floating, duration: "abc" }, "20:00")).toMatchObject({ startTime: "20:00", endTime: "" });
});

test("clearing a day clears its time", () => {
  expect(withStartDate(taskDraft(dentist), "")).toMatchObject({ startDate: "", startTime: "", endTime: "", duration: "1h" });
  expect(withStartDate(taskDraft(dentist), "2026-11-13")).toMatchObject({ startDate: "2026-11-13", startTime: "15:00" });
  const due = taskDraft({ title: "Essay", dueDate: "2026-11-13", dueTime: "23:59" });
  expect(withDueDate(due, "2026-11-14").dueTime).toBe("23:59");
  expect(withDueDate(due, "")).toMatchObject({ dueDate: "", dueTime: "" });
});

test("what's wrong shows under its field", () => {
  expect(readTaskDraft(taskDraft({}))).toEqual({ errors: { title: "The title can't be empty." } });
  expect(readTaskDraft({ ...taskDraft(dentist), endTime: "14:00" })).toEqual({ errors: { endTime: "The end has to be after the start." } });
  expect(readTaskDraft({ ...taskDraft({ title: "Read" }), duration: "a while" })).toHaveProperty("errors.duration");
  const custom = { choice: "custom", amount: "", unit: 1 };
  expect(readTaskDraft({ ...taskDraft(dentist), remindStart: custom })).toHaveProperty("errors.remindStart");
  // Hidden (no deadline time): not asked for.
  expect(readTaskDraft({ ...taskDraft(dentist), remindDue: custom })).toHaveProperty("fields");
});

test("a routine task has to stay on a day", () => {
  const gym = made({ title: "Gym", startDate: "2026-11-09", tags: [] });
  const copy: Task = { ...gym, routineEntryId: "e1", occurrenceDate: "2026-11-09", occurrenceSlot: 1 };
  expect(edit(copy, (d) => withStartDate(d, ""))).toHaveProperty("errors");
  expect(edit(copy, (d) => ({ ...d, notes: "Legs" }))).toEqual({ fields: { notes: "Legs" } });
});

test("a reminder whose time was removed keeps what it had", () => {
  const task = made({ ...dentist, remindStart: 30, tags: [] });
  expect(edit(task, (d) => withStartTime(d, ""))).toEqual({ fields: { startTime: undefined } });
});

test("saving sends only what was changed: a change made meanwhile elsewhere is kept", () => {
  const task = made({ ...dentist, notes: "Bring the x-ray", remindStart: 30, tags: [] });
  expect(edit(task, (d) => d)).toEqual({ fields: {} });
  // The PC moved it to 17:00 while the notes were being written here.
  expect(edit(task, (d) => ({ ...d, notes: "Bring the card" }), { ...task, startTime: "17:00" })).toEqual({ fields: { notes: "Bring the card" } });
  // Moving the start keeps the length, so the length isn't sent.
  expect(edit(task, (d) => withStartTime(d, "16:00"))).toEqual({ fields: { startTime: "16:00" } });
  expect(edit(task, (d) => ({ ...d, notes: "" }))).toEqual({ fields: { notes: "" } });
  expect(edit(task, (d) => ({ ...d, remindStart: { choice: "off", amount: "", unit: 1 } }))).toEqual({ fields: { remindStart: "off" } });
  // A block that stops at midnight has a shorter end on screen: not a change.
  expect(edit(made({ ...dentist, startTime: "23:30", tags: [] }), (d) => d)).toEqual({ fields: {} });
});

test("a date and its time go together, whatever changed meanwhile", () => {
  const { startTime: _, ...noTime } = dentist;
  const floating = made({ ...noTime, tags: [] });
  // A time was set on the PC; here the day is cleared.
  expect(edit(floating, (d) => withStartDate(d, ""), { ...floating, startTime: "17:00" })).toEqual({ fields: { startDate: undefined, startTime: undefined } });
  // The day was cleared on the PC; here a time is set.
  const { startDate: __, ...anytime } = floating;
  expect(edit(floating, (d) => withStartTime(d, "10:00"), anytime)).toEqual({ fields: { startDate: "2026-11-12", startTime: "10:00" } });
  // The day was moved on the PC: a new time here stays on the new day.
  expect(edit(floating, (d) => withStartTime(d, "10:00"), { ...floating, startDate: "2026-11-20" })).toEqual({ fields: { startTime: "10:00" } });
});

test("tags are sent only when they changed", () => {
  const uni = { id: "g1", name: "Uni", color: "sky" };
  expect(changedTags([uni], [uni])).toBeUndefined();
  expect(changedTags([], [uni])).toEqual([]);
  expect(changedTags([uni, { name: "home", color: "rose" }], [uni])).toEqual([{ id: "g1" }, { name: "home", color: "rose" }]);
});

test("the summary follows the form, and waits while something can't be read", () => {
  expect(draftSummary(taskDraft({}))?.text).toMatch(/^Anytime/);
  expect(draftSummary(taskDraft(dentist))?.text).toBe("Thu 12 Nov, 15:00–16:00 · missed after 16:00");
  expect(draftSummary({ ...taskDraft(dentist), endTime: "14:00" })).toBeNull();
});
