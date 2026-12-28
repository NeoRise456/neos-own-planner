import { expect, test } from "vitest";
import { momentLabel } from "../src/index";

test("a moment reads in its own local time, with its day", () => {
  expect(momentLabel("2026-11-06T23:59-05:00")).toBe("Fri 6 Nov 23:59");
});
