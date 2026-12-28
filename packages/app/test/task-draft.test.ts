import { type Task, createTask } from "@planner/core";
import { expect, test } from "vitest";
import { draftSummary, readTaskDraft, taskDraft, withDueDate, withStartDate, withStartTime } from "../src/index";

const dentist = { title: "Dentist", startDate: "2026-11-12", startTime: "15:00", duration: 60 };
const made = (fields: Parameters<typeof createTask>[1]): Task => {
  const result = createTask("t1", fields);
  if (!result.ok) throw new Error(result.errors[0].message);
  return result.value;
};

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
  expect(readTaskDraft(withStartDate(taskDraft(copy), ""), copy)).toHaveProperty("errors");
  expect(readTaskDraft({ ...taskDraft(copy), notes: "Legs" }, copy)).toHaveProperty("fields.notes", "Legs");
});

test("a reminder whose time was removed keeps what it had", () => {
  const task = made({ ...dentist, remindStart: 30, tags: [] });
  expect(readTaskDraft(withStartTime(taskDraft(task), ""), task)).toHaveProperty("fields.remindStart", 30);
});

test("the summary follows the form, and waits while something can't be read", () => {
  expect(draftSummary(taskDraft({}))?.text).toMatch(/^Anytime/);
  expect(draftSummary(taskDraft(dentist))?.text).toBe("Thu 12 Nov, 15:00–16:00 · missed after 16:00");
  expect(draftSummary({ ...taskDraft(dentist), endTime: "14:00" })).toBeNull();
});
