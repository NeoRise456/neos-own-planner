import type { Clock, Task } from "@planner/core";
import { expect, test } from "vitest";
import { dayLabel, doneAheadLabel, momentLabel } from "../src/index";

test("a moment reads in its own local time, with its day", () => {
  expect(momentLabel("2026-11-06T23:59-05:00")).toBe("Fri 6 Nov 23:59");
});

test("a date field shows the year only when it isn't this one", () => {
  expect(dayLabel("2026-11-11", "2026-12-27")).toBe("Wed 11 Nov");
  expect(dayLabel("2027-01-04", "2026-12-27")).toBe("Mon 4 Jan 2027");
});

test("ticking a task of a later day says which day it's for", () => {
  const clock: Clock = { at: "2026-12-31T23:50", offset: -300 };
  const on = (dates: Partial<Task>) => doneAheadLabel({ id: "t", title: "Gym", tags: [], ...dates }, clock);
  expect(on({ startDate: "2027-01-01" })).toBe("Done, for tomorrow");
  expect(on({ startDate: "2027-01-04" })).toBe("Done, for Mon 4 Jan");
  // Today's, a range already open, only a deadline, no date.
  expect(on({ startDate: "2026-12-31" })).toBeNull();
  expect(on({ startDate: "2026-12-28", dueDate: "2027-01-03" })).toBeNull();
  expect(on({ dueDate: "2027-01-03" })).toBeNull();
  expect(on({})).toBeNull();
});
