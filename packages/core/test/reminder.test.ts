import { describe, expect, it } from "vitest";
import {
  type Clock,
  type EntryBlueprint,
  type Reminder,
  type ReminderDefaults,
  type Routine,
  type RoutineEntry,
  type Sent,
  type Task,
  DEFAULT_REMINDERS,
  createTask,
  dueMorningSummary,
  dueReminders,
  expandRoutineTasks,
  leadFor,
  phoneReminderText,
  reminderMoments,
  reminderRange,
  reminderText,
  summaryText,
  validateBlueprint,
  validateReminderDefaults,
} from "../src";

// TASK.md "Reminders". 2026-12-16 is a Wednesday.
const at = (local: string): Clock => ({ at: local, offset: 60 });
const D = DEFAULT_REMINDERS;

const task = (fields: Partial<Task> & { id: string }): Task => ({ title: fields.id, tags: [], ...fields });
const dentist = task({ id: "dentist", startDate: "2026-12-16", startTime: "16:00", duration: 60 });
const essay = task({ id: "essay", dueDate: "2026-12-16", dueTime: "23:59" });

const due = (tasks: Task[], now: string, defaults: ReminderDefaults = D, sent?: Sent) =>
  dueReminders({ tasks, defaults, now: at(now), sent });
const keys = (rs: Reminder[]) => rs.map((r) => r.key);

describe("a task's reminder moments (what the apps show)", () => {
  it("the start and the deadline, each with its lead; off stays listed, without a time", () => {
    const both = task({ ...essay, id: "both", startDate: "2026-12-15", startTime: "18:00", remindStart: "off" });
    expect(reminderMoments(both, D)).toEqual([
      { kind: "start", at: "2026-12-15T18:00", lead: null, firesAt: null },
      { kind: "deadline", at: "2026-12-16T23:59", lead: 30, firesAt: "2026-12-16T23:29" },
    ]);
  });

  it("none for an anytime task, a day with no time or a deadline with no time", () => {
    for (const t of [task({ id: "a" }), task({ id: "b", startDate: "2026-12-16" }), task({ id: "c", dueDate: "2026-12-18" })]) {
      expect(reminderMoments(t, D)).toEqual([]);
    }
  });
});

describe("which tasks remind you", () => {
  it("a timed task: 10 min before its start by default", () => {
    expect(due([dentist], "2026-12-16T15:49")).toEqual([]);
    expect(due([dentist], "2026-12-16T15:50")).toEqual([
      { key: "start:dentist:2026-12-16T16:00", kind: "start", taskId: "dentist", title: "dentist", at: "2026-12-16T16:00", firesAt: "2026-12-16T15:50" },
    ]);
  });

  it("a deadline with a time: 30 min before it by default", () => {
    expect(due([essay], "2026-12-16T23:28")).toEqual([]);
    expect(keys(due([essay], "2026-12-16T23:29"))).toEqual(["deadline:essay:2026-12-16T23:59"]);
  });

  it("a deadline with no time, floating and anytime tasks: no reminder", () => {
    const byFriday = task({ id: "by-fri", dueDate: "2026-12-18" });
    const today = task({ id: "reply", startDate: "2026-12-16" });
    const milk = task({ id: "milk" });
    for (const now of ["2026-12-16T08:00", "2026-12-18T23:30", "2026-12-18T23:59"]) {
      expect(due([byFriday, today, milk], now)).toEqual([]);
    }
  });

  it("a start and a deadline: both, each at its own moment", () => {
    // A timed task due on a later day: the start on Monday, the deadline on Friday.
    const report = task({ id: "report", startDate: "2026-12-14", startTime: "08:30", dueDate: "2026-12-18", dueTime: "17:00" });
    expect(keys(due([report], "2026-12-14T08:20"))).toEqual(["start:report:2026-12-14T08:30"]);
    expect(keys(due([report], "2026-12-18T16:30"))).toEqual(["deadline:report:2026-12-18T17:00"]);
  });

  it("goes out until its moment — a task made too late for its reminder gets it at once", () => {
    expect(keys(due([dentist], "2026-12-16T15:55"))).toEqual(["start:dentist:2026-12-16T16:00"]);
    expect(keys(due([dentist], "2026-12-16T16:00"))).toEqual(["start:dentist:2026-12-16T16:00"]);
    expect(due([dentist], "2026-12-16T16:01")).toEqual([]);
  });

  it("a reminder at the moment itself still goes out a few minutes late (scheduler down)", () => {
    const now0 = task({ ...dentist, remindStart: 0 });
    expect(keys(due([now0], "2026-12-16T16:00"))).toHaveLength(1);
    expect(keys(due([now0], "2026-12-16T16:05"))).toHaveLength(1);
    expect(due([now0], "2026-12-16T16:06")).toEqual([]);
  });

  it("never twice while its setting stays", () => {
    for (const last of ["2026-12-16T15:50", "2026-12-16T15:51", null]) {
      expect(due([dentist], "2026-12-16T15:52", D, new Map([["start:dentist:2026-12-16T16:00", last]]))).toEqual([]);
    }
  });

  it("changed to a later time, it goes out again; to an earlier one, it doesn't", () => {
    const with_ = (remindStart: Task["remindStart"]) => [task({ ...dentist, remindStart })];
    const sentAt = (last: string) => new Map([["start:dentist:2026-12-16T16:00", last]]);
    // "1 day before" went out yesterday, now it's 10 minutes before.
    expect(due(with_(10), "2026-12-16T15:49", D, sentAt("2026-12-15T16:00"))).toEqual([]);
    expect(keys(due(with_(10), "2026-12-16T15:50", D, sentAt("2026-12-15T16:00")))).toEqual(["start:dentist:2026-12-16T16:00"]);
    expect(due(with_(10), "2026-12-16T15:51", D, sentAt("2026-12-16T15:50"))).toEqual([]);
    // The one 10 minutes before went out: an hour or a day before has nothing to add.
    expect(due(with_(60), "2026-12-16T15:52", D, sentAt("2026-12-16T15:50"))).toEqual([]);
    expect(due(with_("off"), "2026-12-16T15:50", D, sentAt("2026-12-15T16:00"))).toEqual([]);
    // The default from Settings counts the same.
    expect(due([dentist], "2026-12-16T15:55", { ...D, beforeStart: 5 }, sentAt("2026-12-16T15:50"))).toHaveLength(1);
  });

  it("made too late, it went out at once: changed to a time already gone, it doesn't repeat", () => {
    const sent = new Map([["start:dentist:2026-12-16T16:00", "2026-12-16T15:56"]]);
    expect(due([task({ ...dentist, remindStart: 5 })], "2026-12-16T15:57", D, sent)).toEqual([]);
  });

  it("moving a task gives it a new reminder", () => {
    const moved = task({ ...dentist, startTime: "17:00" });
    const sent = new Map([["start:dentist:2026-12-16T16:00", "2026-12-16T15:50"]]);
    expect(keys(due([moved], "2026-12-16T16:50", D, sent))).toEqual(["start:dentist:2026-12-16T17:00"]);
  });

  it("never for a task that's done, cancelled or missed", () => {
    const done = task({ ...dentist, doneAt: "2026-12-16T15:00+01:00", loggedAt: "2026-12-16T15:00+01:00" });
    const cancelled = task({ ...dentist, cancelledAt: "2026-12-16T15:00+01:00" });
    // Its deadline (09:00) passed before the start (16:00): already missed when the reminder is due.
    const missed = task({ ...dentist, id: "late", dueDate: "2026-12-16", dueTime: "09:00", remindDue: "off" });
    expect(due([done, cancelled, missed], "2026-12-16T15:50")).toEqual([]);
  });
});

describe("the default, and a task's own setting", () => {
  it("leadFor: own minutes, else the default; off = none", () => {
    expect(leadFor(undefined, 10)).toBe(10);
    expect(leadFor(45, 10)).toBe(45);
    expect(leadFor(0, 10)).toBe(0);
    expect(leadFor("off", 10)).toBeNull();
  });

  it("a task can ask for more time, or for none", () => {
    const early = task({ ...dentist, remindStart: 60 });
    const off = task({ ...dentist, id: "off", remindStart: "off" });
    expect(keys(due([early, off], "2026-12-16T15:00"))).toEqual(["start:dentist:2026-12-16T16:00"]);
    expect(due([off], "2026-12-16T15:50")).toEqual([]);
  });

  it("changing the default moves every task left on default", () => {
    const fifteen = { ...D, beforeStart: 15 };
    expect(keys(due([dentist], "2026-12-16T15:45", fifteen))).toHaveLength(1);
    expect(keys(due([task({ ...dentist, remindStart: 10 })], "2026-12-16T15:45", fifteen))).toEqual([]);
  });

  it("validation: off or 0 to a week before", () => {
    expect(createTask("a", { title: "A", remindStart: 30, remindDue: "off" }).ok).toBe(true);
    expect(createTask("a", { title: "A", remindStart: 0 }).ok).toBe(true);
    for (const bad of [-5, 1.5, 7 * 24 * 60 + 1]) {
      const r = createTask("a", { title: "A", remindStart: bad });
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.errors[0]!.code).toBe("reminder_invalid");
    }
    expect(validateReminderDefaults(D).errors).toEqual([]);
    expect(validateReminderDefaults({ ...D, beforeDue: -1, summaryAt: "8am" }).errors.map((e) => e.field)).toEqual([
      "beforeDue",
      "summaryAt",
    ]);
  });
});

describe("routine tasks", () => {
  const uni: Routine = {
    id: "uni",
    title: "Uni",
    startDate: "2026-12-01",
    endDate: "2027-03-31",
    lineage: "uni",
    publishedAt: "2026-11-30T20:00+01:00",
  };
  const entryOf = (id: string, b: EntryBlueprint): RoutineEntry => ({ id, routineId: uni.id, versions: [{ ...b, from: uni.startDate }] });
  const expand = (entries: RoutineEntry[], saved: Task[] = []) =>
    expandRoutineTasks({ routines: [uni], entries, saved, from: "2026-12-16", to: "2026-12-16" });

  const calculus = entryOf("calculus", {
    title: "Calculus",
    tags: [],
    remindStart: 30,
    rule: { freq: "weekly", interval: 1, weekdays: [3] },
    perDay: { kind: "times", times: [{ startTime: "09:00", duration: 120 }] },
  });
  const water = entryOf("water", {
    title: "Water",
    tags: [],
    rule: { freq: "daily", interval: 1 },
    perDay: { kind: "count", count: 4, dueTime: "20:00" },
  });

  it("inherit their entry's setting", () => {
    const tasks = expand([calculus]);
    expect(tasks[0]!.remindStart).toBe(30);
    expect(keys(due(tasks, "2026-12-16T08:30"))).toEqual(["start:calculus:2026-12-16T09:00"]);
  });

  it("copies of one entry at the same moment send one reminder, with their progress", () => {
    const [w1, w2, w3] = expand([water]);
    const saved = [
      { ...w1!, doneAt: "2026-12-16T10:00+01:00", loggedAt: "2026-12-16T10:00+01:00" },
      { ...w3!, cancelledAt: "2026-12-16T11:00+01:00" },
    ];
    const rs = due(expand([water], saved), "2026-12-16T19:30");
    expect(rs).toHaveLength(1);
    expect(rs[0]).toMatchObject({ key: "deadline:water:2026-12-16T20:00", taskId: w2!.id, progress: { done: 1, total: 3 } });
    expect(reminderText(rs[0]!, at("2026-12-16T19:30")).title).toBe("Water 1/3");
  });

  it("all copies done → no reminder", () => {
    const copies = expand([water]).map((t) => ({ ...t, doneAt: "2026-12-16T10:00+01:00", loggedAt: "2026-12-16T10:00+01:00" }));
    expect(due(expand([water], copies), "2026-12-16T19:30")).toEqual([]);
  });

  it("an entry's setting is validated like a task's", () => {
    const bad = validateBlueprint({ ...calculus.versions[0]!, remindDue: -1 });
    expect(bad.errors.map((e) => e.code)).toEqual(["reminder_invalid"]);
  });
});

describe("the range the scheduler expands", () => {
  it("from a few minutes back to a week ahead", () => {
    expect(reminderRange(at("2026-12-16T00:02"))).toEqual({ from: "2026-12-15", to: "2026-12-23" });
    expect(reminderRange(at("2026-12-16T12:00"))).toEqual({ from: "2026-12-16", to: "2026-12-23" });
  });
});

describe("what the notification says", () => {
  const r = (fields: Partial<Reminder>): Reminder => ({
    key: "k",
    kind: "start",
    taskId: "t",
    title: "Gym",
    at: "2026-12-16T18:00",
    firesAt: "2026-12-16T17:50",
    ...fields,
  });

  it("the time, and how long until it", () => {
    expect(reminderText(r({}), at("2026-12-16T17:50"))).toEqual({ title: "Gym", body: "Starts 18:00 · in 10m" });
    expect(reminderText(r({ kind: "deadline", title: "Essay", at: "2026-12-16T23:59" }), at("2026-12-16T22:29"))).toEqual({
      title: "Essay",
      body: "Due 23:59 · in 1h 30m",
    });
    expect(reminderText(r({}), at("2026-12-16T18:00")).body).toBe("Starts now · 18:00");
  });

  it("another day: tomorrow, or the weekday and date", () => {
    expect(reminderText(r({ at: "2026-12-17T00:05" }), at("2026-12-16T23:55")).body).toBe("Starts tomorrow 00:05 · in 10m");
    expect(reminderText(r({ kind: "deadline", at: "2026-12-18T17:00" }), at("2026-12-16T17:00")).body).toBe("Due Fri 18 Dec 17:00 · in 48h");
  });

  it("on a phone, only what's still true if it's shown later", () => {
    const body = (fields: Partial<Reminder>, now: string) => phoneReminderText(r(fields), at(now)).body;
    expect(body({}, "2026-12-16T17:50")).toBe("Starts 18:00");
    expect(body({}, "2026-12-16T18:00")).toBe("Starts 18:00");
    expect(body({ kind: "deadline", at: "2026-12-17T00:05" }, "2026-12-16T23:55")).toBe("Due Thu 17 Dec 00:05");
    expect(phoneReminderText(r({ progress: { done: 1, total: 3 } }), at("2026-12-16T17:50")).title).toBe("Gym 1/3");
  });
});

describe("the morning summary", () => {
  const today = "2026-12-16";
  const tasks: Task[] = [
    task({ id: "class", startDate: today, startTime: "09:00", duration: 120 }),
    task({ id: "lunch", startDate: today, startTime: "13:00" }),
    task({ id: "reply", startDate: today }),
    task({ id: "homework", dueDate: today, dueTime: "23:59" }), // a deadline (no start)
    task({ id: "vitamins", startDate: today, dueDate: today, dueTime: "12:00" }), // during the day, not a flag
    task({ id: "milk" }), // anytime: not counted
    task({ id: "done", startDate: today, doneAt: "2026-12-16T07:00+01:00", loggedAt: "2026-12-16T07:00+01:00" }),
  ];
  const summary = (now: string, defaults: ReminderDefaults = D, sent?: Sent) =>
    dueMorningSummary({ tasks, defaults, now: at(now), sent });

  it("at 08:00: the open tasks of the day, the first one ahead, the deadlines", () => {
    const s = summary("2026-12-16T08:00");
    expect(s).toEqual({ key: "summary:2026-12-16", day: today, tasks: 5, firstAt: "09:00", deadlines: 1 });
    expect(summaryText(s!)).toEqual({ title: "Today", body: "5 tasks · first at 09:00 · 1 deadline" });
  });

  it("only around its time, once a day, and only when it's on", () => {
    expect(summary("2026-12-16T07:59")).toBeNull();
    expect(summary("2026-12-16T08:05")).not.toBeNull();
    expect(summary("2026-12-16T08:06")).toBeNull();
    expect(summary("2026-12-16T08:00", D, new Map([["summary:2026-12-16", "2026-12-16T08:00"]]))).toBeNull();
    // Moved to later the same day: still one a day.
    expect(summary("2026-12-16T09:00", { ...D, summaryAt: "09:00" }, new Map([["summary:2026-12-16", "2026-12-16T08:00"]]))).toBeNull();
    expect(summary("2026-12-16T08:00", { ...D, summaryOn: false })).toBeNull();
    expect(summary("2026-12-16T07:30", { ...D, summaryAt: "07:30" })).not.toBeNull();
  });

  it("nothing to do that day → no summary", () => {
    expect(dueMorningSummary({ tasks: [task({ id: "milk" })], defaults: D, now: at("2026-12-16T08:00") })).toBeNull();
  });

  it("copies of one entry count once", () => {
    const copies = [1, 2, 3, 4].map((n) =>
      task({ id: `w${n}`, title: "Water", startDate: today, routineEntryId: "water", occurrenceDate: today, occurrenceSlot: n }),
    );
    const s = dueMorningSummary({ tasks: copies, defaults: D, now: at("2026-12-16T08:00") });
    expect(summaryText(s!).body).toBe("1 task");
  });
});
