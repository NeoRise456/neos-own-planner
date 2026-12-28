import { afterEach, expect, test } from "vitest";
import { currentClock, offsetByIntl, readOffsetWith, systemOffset } from "../src";

const winter = new Date("2026-12-28T17:00:00Z");
const summer = new Date("2026-07-01T17:00:00Z");

test.each([
  ["America/Bogota", winter, -300],
  ["UTC", winter, 0],
  ["Asia/Kolkata", winter, 330],
  ["America/St_Johns", winter, -210],
  ["Pacific/Kiritimati", winter, 840],
  ["Europe/Madrid", winter, 60],
  ["Europe/Madrid", summer, 120],
])("the offset by Intl: %s", (zone, at, offset) => {
  expect(offsetByIntl(at, zone)).toBe(offset);
});

afterEach(() => readOffsetWith(() => -new Date().getTimezoneOffset()));

test("a trip moves now at once", () => {
  let zone = "America/Bogota";
  readOffsetWith(() => offsetByIntl(new Date(), zone)!);
  expect(currentClock().offset).toBe(-300);
  zone = "Asia/Tokyo";
  expect(systemOffset()).toBe(540);
  expect(currentClock().offset).toBe(540);
});
