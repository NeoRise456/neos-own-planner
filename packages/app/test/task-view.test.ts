import { expect, test } from "vitest";
import { dayLabel } from "../src/index";

test("a date field shows the year only when it isn't this one", () => {
  expect(dayLabel("2026-11-11", "2026-12-27")).toBe("Wed 11 Nov");
  expect(dayLabel("2027-01-04", "2026-12-27")).toBe("Mon 4 Jan 2027");
});
