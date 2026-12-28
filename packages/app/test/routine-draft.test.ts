import type { Routine, Task } from "@planner/core";
import { expect, test } from "vitest";
import { changedWords, datesForm, datesSaved, datesToSave, earliestEnd, newRoutineDates, restartDates, routineErrors, routineWords } from "../src/index";

const draft: Routine = { id: "r", title: "Term 1", purpose: "Pass", startDate: "2026-09-08", endDate: "2026-09-18", lineage: "r", color: "sky" };
const published: Routine = { ...draft, publishedAt: "2026-09-08T08:00-05:00" };
const doneOn = (day: string): Task => ({ id: day, title: "Class", tags: [], startDate: day, occurrenceDate: day, doneAt: `${day}T10:00-05:00` });

test("a new one lasts 12 weeks from today", () => {
  expect(newRoutineDates("2026-11-11")).toEqual({ startDate: "2026-11-11", endDate: "2027-02-02" });
});

test("a copy lasts as long, from the day after the old one ends or from today", () => {
  expect(restartDates(draft, "2026-09-10")).toEqual({ startDate: "2026-09-19", endDate: "2026-09-29" });
  expect(restartDates(draft, "2026-11-11")).toEqual({ startDate: "2026-11-11", endDate: "2026-11-21" });
});

test("what's wrong goes to its field", () => {
  expect(routineErrors({ title: " ", startDate: "2026-11-11", endDate: "2026-11-20" })).toEqual({ title: "The title can't be empty." });
  expect(routineErrors({ title: "Gym", startDate: "2026-11-11", endDate: "2026-11-10" })).toEqual({ endDate: "The end date can't be before the start date." });
  expect(routineErrors({ title: "Gym", startDate: "2026-11-11", endDate: "2026-11-11" })).toBeNull();
});

test("an edit saves only what was changed", () => {
  const opened = routineWords(draft);
  expect(changedWords(opened, opened)).toEqual({});
  expect(changedWords(opened, { ...opened, purpose: "" })).toEqual({ purpose: "" });
  expect(routineWords({ ...draft, color: undefined }).color).toBe("stone");
});

test("once published only the end moves", () => {
  const dates = { startDate: "2026-09-01", endDate: "2026-09-30" };
  expect(datesForm(draft).title).toBe("Change dates");
  expect(datesForm(published).title).toBe("Change end date");
  expect(datesToSave(draft, dates)).toEqual(dates);
  expect(datesToSave(published, dates)).toEqual({ endDate: "2026-09-30" });
  expect(datesSaved(draft)).toBe("Tue 8 Sep → Fri 18 Sep.");
  expect(datesSaved(published)).toBe("Ends Fri 18 Sep.");
});

test("it can't end before its last done task", () => {
  expect(earliestEnd(published, "2026-09-08", [doneOn("2026-09-14"), doneOn("2026-09-10")])).toEqual({ day: "2026-09-14", why: "Its last done task is on Mon 14 Sep." });
  expect(earliestEnd(published, "2026-09-08", [])).toEqual({ day: "2026-09-08" });
  expect(earliestEnd(draft, "2026-09-12", [])).toEqual({ day: "2026-09-12" });
});
