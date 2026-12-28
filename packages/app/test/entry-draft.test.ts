import { type EntryBlueprint, type Routine, type Rule, FLOATING_ONCE, validateBlueprint } from "@planner/core";
import { describe, expect, test } from "vitest";
import {
  EMPTY_SLOT,
  type EntryDraft,
  type SlotDraft,
  addSlot,
  changeSlot,
  digits,
  entryDraft,
  entryFormNote,
  entryMoments,
  entryRemovedText,
  entrySavedText,
  entrySummary,
  readEntryDraft,
  removeEntryQuestion,
  removeSlot,
  toggleWeekday,
  withDeadlines,
  withSlotStart,
} from "../src/index";

/** A Wednesday. */
const today = "2026-11-04";
const draft: Routine = { id: "r1", title: "Exercise plan", startDate: "2026-11-01", endDate: "2026-12-31", lineage: "r1" };
const published: Routine = { ...draft, publishedAt: "2026-11-01T09:00:00+01:00" };

const gym: EntryBlueprint = {
  title: "Gym",
  notes: "Legs on Friday",
  tags: [],
  protocolId: "p1",
  remindStart: 30,
  rule: { freq: "weekly", interval: 1, weekdays: [1, 3, 5] },
  perDay: { kind: "times", times: [{ startTime: "18:00", duration: 60 }] },
};
const water: EntryBlueprint = { title: "Water", tags: [], duration: 5, rule: { freq: "daily", interval: 1 }, perDay: { kind: "count", count: 4, dueTime: "22:00" } };
const pills: EntryBlueprint = {
  title: "Pills",
  tags: [],
  rule: { freq: "daily", interval: 2 },
  perDay: { kind: "times", times: [{ startTime: "08:00", duration: 15, dueTime: "09:00" }, { startTime: "20:00" }, { duration: 20 }, {}] },
};

const open = (b?: EntryBlueprint, change: Partial<EntryDraft> = {}): EntryDraft => ({ ...entryDraft(b, today), ...change });
/** A new one with a title: only what's being tried can be wrong. */
const fresh = (change: Partial<EntryDraft> = {}) => open(undefined, { title: "Gym", ...change });
const errorsOf = (d: EntryDraft) => {
  const read = readEntryDraft(d);
  return "errors" in read ? read.errors : {};
};
const saved = (d: EntryDraft, before?: EntryBlueprint) => {
  const read = readEntryDraft(d, before);
  if ("errors" in read) throw new Error(JSON.stringify(read.errors));
  return read.blueprint;
};

describe("opening it", () => {
  test("a new one: weekly on today's weekday, one time without an hour, and the rest from today", () => {
    expect(open()).toMatchObject({
      freq: "weekly",
      interval: "1",
      weekdays: [3],
      monthBy: "day",
      monthDay: "4",
      nth: 1,
      nthWeekday: 3,
      yearMonth: 11,
      yearDay: "4",
      perDay: "times",
      slots: [EMPTY_SLOT],
      deadlineOpen: false,
      count: "4",
    });
    expect(saved(fresh())).toEqual({ title: "Gym", tags: [], rule: { freq: "weekly", interval: 1, weekdays: [3] }, perDay: FLOATING_ONCE });
  });

  const rules: Rule[] = [
    { freq: "daily", interval: 3 },
    { freq: "weekly", interval: 2, weekdays: [2, 7] },
    { freq: "monthly", interval: 1, by: "day", day: 31 },
    { freq: "monthly", interval: 2, by: "weekday", n: -1, weekday: 5 },
    { freq: "yearly", interval: 1, month: 2, day: 29 },
  ];
  test.each([gym, water, pills, ...rules.map((rule) => ({ ...gym, rule }))])("what's saved goes in and comes out the same: $title $rule.freq", (b) => {
    expect(validateBlueprint(b).errors).toEqual([]);
    expect(saved(open(b), b)).toEqual(b);
  });

  test("times show an end with a start, and a length without one", () => {
    expect(open(pills).slots).toEqual([
      { startTime: "08:00", endTime: "08:15", length: "", dueTime: "09:00" },
      { startTime: "20:00", endTime: "", length: "", dueTime: "" },
      { startTime: "", endTime: "", length: "20m", dueTime: "" },
      EMPTY_SLOT,
    ]);
    expect(open(pills).deadlineOpen).toBe(true);
  });

  test("the shared length of entries saved before each time had its own goes to every time", () => {
    const old: EntryBlueprint = { ...gym, duration: 60, perDay: { kind: "times", times: [{ startTime: "18:00" }, {}] } };
    expect(open(old)).toMatchObject({ slots: [{ endTime: "19:00" }, { length: "1h" }], countLength: "" });
    const b = saved(open(old), old);
    expect(b.duration).toBeUndefined();
    expect(b.perDay).toEqual({ kind: "times", times: [{ startTime: "18:00", duration: 60 }, { duration: 60 }] });
  });
});

describe("what a change does to the rest", () => {
  test("the start moves its end along, and the length survives losing or getting a start", () => {
    const at18: SlotDraft = { ...EMPTY_SLOT, startTime: "18:00", endTime: "19:00", dueTime: "20:00" };
    expect(withSlotStart(at18, "18:30")).toEqual({ ...at18, startTime: "18:30", endTime: "19:30" });
    const floating = withSlotStart(at18, "");
    expect(floating).toEqual({ ...EMPTY_SLOT, length: "1h", dueTime: "20:00" });
    expect(withSlotStart(floating, "07:00")).toMatchObject({ startTime: "07:00", endTime: "08:00", length: "" });
    // It never runs past midnight.
    expect(withSlotStart(at18, "23:30").endTime).toBe("23:59");
  });

  test("with no length, or one that can't be read, only the start changes", () => {
    expect(withSlotStart(EMPTY_SLOT, "18:00")).toEqual({ ...EMPTY_SLOT, startTime: "18:00" });
    expect(withSlotStart({ ...EMPTY_SLOT, length: "a while" }, "18:00")).toEqual({ ...EMPTY_SLOT, startTime: "18:00" });
    // An end before the start is still there to be fixed.
    const wrong: SlotDraft = { ...EMPTY_SLOT, startTime: "18:00", endTime: "17:00" };
    expect(withSlotStart(wrong, "16:00")).toMatchObject({ startTime: "16:00", endTime: "17:00" });
    expect(withSlotStart(wrong, "")).toEqual(EMPTY_SLOT);
  });

  test("times are added, changed and removed one by one, and one always stays", () => {
    const two = changeSlot(addSlot(fresh()), 1, (s) => withSlotStart(s, "20:00"));
    expect(two.slots.map((s) => s.startTime)).toEqual(["", "20:00"]);
    const one = removeSlot(two, 0);
    expect(one.slots.map((s) => s.startTime)).toEqual(["20:00"]);
    expect(removeSlot(one, 0)).toEqual(one);
  });

  test("hiding the deadlines clears them", () => {
    const shown = changeSlot(withDeadlines(fresh(), true), 0, (s) => ({ ...s, dueTime: "09:00" }));
    expect(saved(shown).perDay).toEqual({ kind: "times", times: [{ dueTime: "09:00" }] });
    const hidden = withDeadlines(shown, false);
    expect(hidden.slots).toEqual([EMPTY_SLOT]);
    expect(withDeadlines(hidden, true).slots).toEqual([EMPTY_SLOT]);
  });

  test("a weekday goes on and off; they're always in order, so off and on again changes nothing", () => {
    expect(toggleWeekday(toggleWeekday(open(gym), 1), 1)).toEqual(open(gym));
    const d = toggleWeekday(toggleWeekday(fresh(), 7), 1);
    expect(saved(d).rule).toMatchObject({ weekdays: [1, 3, 7] });
    expect(saved(toggleWeekday(d, 3)).rule).toMatchObject({ weekdays: [1, 7] });
  });

  test("another frequency or kind of day saves only its own, and the other's is still there on the way back", () => {
    const count = open(gym, { perDay: "count" });
    expect(saved(count, gym).perDay).toEqual({ kind: "count", count: 4 });
    expect(saved({ ...count, perDay: "times" }, gym)).toEqual(gym);
    const yearly = open(gym, { freq: "yearly" });
    expect(saved(yearly, gym).rule).toEqual({ freq: "yearly", interval: 1, month: 11, day: 4 });
    expect(saved({ ...yearly, freq: "weekly" }, gym)).toEqual(gym);
  });

  test("a number's field takes only digits", () => {
    expect(digits("1a2 -.")).toBe("12");
    expect(digits("x")).toBe("");
  });
});

describe("reminders", () => {
  const custom = { choice: "custom", amount: "", unit: 1 };

  test("there's a field only for the moments its tasks have", () => {
    expect(entryMoments(fresh())).toEqual({ start: false, due: false });
    expect(entryMoments(open(gym))).toEqual({ start: true, due: false });
    expect(entryMoments(open(pills))).toEqual({ start: true, due: true });
    expect(entryMoments(open(water))).toEqual({ start: false, due: true });
    expect(entryMoments(open(gym, { perDay: "count" }))).toEqual({ start: false, due: false });
    expect(entryMoments(open(pills, { deadlineOpen: false })).due).toBe(false);
  });

  test("one whose field isn't on screen keeps what it had, and isn't asked for", () => {
    const noStart = changeSlot(open(gym), 0, (s) => withSlotStart(s, ""));
    expect(saved({ ...noStart, remindStart: custom }, gym).remindStart).toBe(30);
    expect(saved(noStart)).not.toHaveProperty("remindStart");
  });

  test("on screen, what it says is saved: the default is no setting", () => {
    const off = { choice: "off", amount: "", unit: 1 };
    expect(saved(open(gym, { remindStart: off }), gym).remindStart).toBe("off");
    expect(saved(open(gym, { remindStart: { ...off, choice: "default" } }), gym)).not.toHaveProperty("remindStart");
    expect(saved(open(water, { remindDue: { choice: "custom", amount: "2", unit: 60 } }), water).remindDue).toBe(120);
  });

  test("a custom one without its number, or too long before, is wrong", () => {
    expect(errorsOf(open(gym, { remindStart: custom }))).toEqual({ remindStart: "How long before? Type a number." });
    expect(errorsOf(open(water, { remindDue: custom }))).toHaveProperty("remindDue");
    expect(errorsOf(open(gym, { remindStart: { choice: "custom", amount: "8", unit: 1440 } }))).toHaveProperty("remindStart");
  });
});

describe("what's wrong shows under its field", () => {
  test.each<[string, Partial<EntryDraft>]>([
    ["title", { title: "  " }],
    ["interval", { interval: "" }],
    ["interval", { interval: "0" }],
    ["weekdays", { weekdays: [] }],
    ["day", { freq: "monthly", monthDay: "32" }],
    ["day", { freq: "monthly", monthDay: "" }],
    ["day", { freq: "yearly", yearMonth: 2, yearDay: "30" }],
    ["count", { perDay: "count", count: "0" }],
    ["count", { perDay: "count", count: "" }],
    ["duration", { perDay: "count", countLength: "a while" }],
  ])("%s: %o", (field, change) => {
    expect(errorsOf(fresh(change))).toEqual({ [field]: expect.any(String) });
  });

  test("several at once", () => {
    expect(Object.keys(errorsOf(open(undefined, { interval: "0", weekdays: [] }))).sort()).toEqual(["interval", "title", "weekdays"]);
  });

  test("what isn't on screen can't be wrong", () => {
    expect(errorsOf(fresh({ freq: "daily", weekdays: [], monthDay: "99", yearDay: "99", count: "0", countLength: "a while" }))).toEqual({});
    expect(errorsOf(fresh({ freq: "monthly", monthBy: "weekday", monthDay: "99" }))).toEqual({});
    expect(errorsOf(fresh({ perDay: "count", slots: [{ ...EMPTY_SLOT, length: "a while" }] }))).toEqual({});
  });

  test("a time's says which one", () => {
    const second = (s: Partial<SlotDraft>) => fresh({ slots: [EMPTY_SLOT, { ...EMPTY_SLOT, ...s }], deadlineOpen: true });
    expect(readEntryDraft(second({ startTime: "18:00", endTime: "18:00" }))).toEqual({ errors: { times: "Time 2: the end has to be after the start." }, slot: 1 });
    expect(readEntryDraft(second({ length: "a while" }))).toEqual({ errors: { times: "Time 2: use minutes or hours for the length, like 20m or 1h." }, slot: 1 });
    expect(readEntryDraft(second({ startTime: "18:00", dueTime: "17:00" }))).toEqual({ errors: { times: "Time 2: the deadline can't be before the start." }, slot: 1 });
  });
});

describe("the summary", () => {
  test("the next three days, from today or the routine's start to its end", () => {
    expect(entrySummary(open(gym), published, today)).toEqual({ next: "Next: Wed 4 Nov · Fri 6 Nov · Mon 9 Nov", warnings: [] });
    expect(entrySummary(open(gym), draft, today).next).toBe("Next: Wed 4 Nov · Fri 6 Nov · Mon 9 Nov (once published)");
    expect(entrySummary(open(gym), { ...published, startDate: "2026-11-09" }, today).next).toBe("Next: Mon 9 Nov · Wed 11 Nov · Fri 13 Nov");
    expect(entrySummary(open(gym), { ...published, endDate: "2026-11-07" }, today).next).toBe("Next: Wed 4 Nov · Fri 6 Nov");
    expect(entrySummary(open(gym), { ...published, endDate: "2026-11-03" }, today).next).toBe("");
  });

  test("it doesn't wait for the title, nor for a length that's half written", () => {
    const next = "Next: Wed 4 Nov · Wed 11 Nov · Wed 18 Nov";
    expect(entrySummary(open(), published, today).next).toBe(next);
    expect(entrySummary(fresh({ perDay: "count", countLength: "a" }), published, today)).toEqual({ next, warnings: [] });
    expect(entrySummary(fresh({ interval: "" }), published, today).next).toBe("");
  });

  test("a deadline inside its block is a warning, not an error", () => {
    const d = fresh({ deadlineOpen: true, slots: [{ ...EMPTY_SLOT, startTime: "09:00", endTime: "10:00", dueTime: "09:30" }] });
    expect(entrySummary({ ...d, title: "" }, published, today).warnings).toEqual(["Time 1: the deadline (09:30) is before it ends (10:00)."]);
    expect(errorsOf(d)).toEqual({});
  });
});

test("what it says depends on the routine: a draft has no history", () => {
  expect(entryFormNote(draft, true)).toBe(entryFormNote(draft, false));
  expect(entryFormNote(draft, true)).toContain("(draft)");
  expect(entryFormNote(published, true)).toContain("from today");
  expect(entryFormNote(published, false)).toContain("past tasks keep what they were");
  expect(entrySavedText(published, true)).toBe("Entry added.");
  expect(entrySavedText(draft, false)).toBe("Entry saved.");
  expect(entrySavedText(published, false)).toContain("from today on");
  expect(entryRemovedText(draft)).toBe("Entry removed.");
  expect(entryRemovedText(published)).toContain("the past stays");
  expect(removeEntryQuestion("Gym").title).toBe("Remove “Gym”?");
  expect(removeEntryQuestion("").title).toBe("Remove “this entry”?");
});
