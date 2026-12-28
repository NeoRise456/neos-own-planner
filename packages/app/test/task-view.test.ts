import { expect, test } from "vitest";
import { dayLabel, momentLabel } from "../src/index";

test("a moment reads in its own local time, with its day", () => {
  expect(momentLabel("2026-11-06T23:59-05:00")).toBe("Fri 6 Nov 23:59");
});

test("a date field shows the year only when it isn't this one", () => {
  expect(dayLabel("2026-11-11", "2026-12-27")).toBe("Wed 11 Nov");
  expect(dayLabel("2027-01-04", "2026-12-27")).toBe("Mon 4 Jan 2027");
});
