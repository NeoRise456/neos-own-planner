import type { OffsetMinutes } from "@planner/core";

export function isTimeZone(name: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: name });
    return true;
  } catch {
    return false;
  }
}

/** Minutes ahead of UTC in an IANA zone at an instant, daylight saving included. */
export function offsetIn(timeZone: string, instant: number): OffsetMinutes {
  const parts = new Intl.DateTimeFormat("en", { timeZone, timeZoneName: "longOffset" }).formatToParts(instant);
  // "GMT-05:00", or just "GMT" at zero.
  const match = /([+-])(\d{2}):(\d{2})/.exec(parts.find((p) => p.type === "timeZoneName")?.value ?? "");
  if (!match) return 0;
  return (match[1] === "-" ? -1 : 1) * (Number(match[2]) * 60 + Number(match[3]));
}
