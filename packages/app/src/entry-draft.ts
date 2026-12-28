/**
 * The form of a routine entry while it's being filled in (SYSTEMS.md "Routine entry"), the same on
 * the desktop and the phone: what a change to one field does to the others, the days it lands on,
 * what it saves and what it says. Whether that's a valid entry is @planner/core's to say
 * (`validateBlueprint`). Tags aren't here: they can't make an entry invalid, and a new one is made
 * when it's saved.
 */
import {
  type EntryBlueprint,
  type LocalDate,
  type LocalTime,
  type PerDay,
  type Routine,
  type Rule,
  type SlotTime,
  endTimeOf,
  formatDuration,
  isDraft,
  isoWeekday,
  minutesBetween,
  parseDate,
  parseDuration,
  slotDuration,
  validateBlueprint,
  validateRule,
} from "@planner/core";
import { type ReminderDraft, readReminder, reminderDraft } from "./reminder-draft";
import { nextDays } from "./routine-view";
import { dayShort } from "./task-view";

export type Freq = Rule["freq"];
/** "The 1st" … "the 4th", or the last one. */
export type Nth = 1 | 2 | 3 | 4 | -1;

export const FREQS: { v: Freq; label: string; sub: string; unit: string }[] = [
  { v: "daily", label: "Daily", sub: "Every N days", unit: "day" },
  { v: "weekly", label: "Weekly", sub: "On some days", unit: "week" },
  { v: "monthly", label: "Monthly", sub: "1st, last Fri…", unit: "month" },
  { v: "yearly", label: "Yearly", sub: "14 March", unit: "year" },
];
export const NTHS: { v: Nth; label: string }[] = [
  { v: 1, label: "1st" },
  { v: 2, label: "2nd" },
  { v: 3, label: "3rd" },
  { v: 4, label: "4th" },
  { v: -1, label: "last" },
];

/** One time of the day as it's written: start → end, or (no start) a length; the deadline when they're shown. */
export interface SlotDraft {
  startTime: LocalTime | "";
  endTime: LocalTime | "";
  length: string;
  dueTime: LocalTime | "";
}
export const EMPTY_SLOT: SlotDraft = { startTime: "", endTime: "", length: "", dueTime: "" };

/** Every field as it's written; "" = empty. What isn't on screen (the other frequencies, the other kind of day) is kept in case it comes back. */
export interface EntryDraft {
  title: string;
  notes: string;
  protocolId: string;
  freq: Freq;
  /** Every N. */
  interval: string;
  /** Weekly: 1 = Mon … 7 = Sun, in order. */
  weekdays: number[];
  /** Monthly: "the 14th" or "the last Friday". */
  monthBy: "day" | "weekday";
  monthDay: string;
  nth: Nth;
  nthWeekday: number;
  /** Yearly. */
  yearMonth: number;
  yearDay: string;
  perDay: PerDay["kind"];
  /** At least one. */
  slots: SlotDraft[];
  deadlineOpen: boolean;
  count: string;
  countDue: LocalTime | "";
  /** How long each one of the count takes. */
  countLength: string;
  remindStart: ReminderDraft;
  remindDue: ReminderDraft;
}

/** The form for an entry as it is now, or for a new one: weekly, on today's weekday. */
export function entryDraft(b: EntryBlueprint | undefined, today: LocalDate): EntryDraft {
  const { day, month } = parseDate(today);
  const rule = b?.rule;
  const per = b?.perDay;
  const byDay = rule?.freq === "monthly" && rule.by === "day" ? rule : undefined;
  const byWeekday = rule?.freq === "monthly" && rule.by === "weekday" ? rule : undefined;
  const yearly = rule?.freq === "yearly" ? rule : undefined;
  return {
    title: b?.title ?? "",
    notes: b?.notes ?? "",
    protocolId: b?.protocolId ?? "",
    freq: rule?.freq ?? "weekly",
    interval: String(rule?.interval ?? 1),
    weekdays: rule?.freq === "weekly" ? [...rule.weekdays].sort() : [isoWeekday(today)],
    monthBy: byWeekday ? "weekday" : "day",
    monthDay: String(byDay?.day ?? day),
    nth: byWeekday?.n ?? 1,
    nthWeekday: byWeekday?.weekday ?? isoWeekday(today),
    yearMonth: yearly?.month ?? month,
    yearDay: String(yearly?.day ?? day),
    perDay: per?.kind ?? "times",
    slots: b && per?.kind === "times" ? per.times.map((t) => slotDraft(b, t)) : [EMPTY_SLOT],
    deadlineOpen: per?.kind === "times" && per.times.some((t) => t.dueTime !== undefined),
    count: String(per?.kind === "count" ? per.count : 4),
    countDue: per?.kind === "count" ? (per.dueTime ?? "") : "",
    countLength: per?.kind === "count" && b?.duration !== undefined ? formatDuration(b.duration) : "",
    remindStart: reminderDraft(b?.remindStart),
    remindDue: reminderDraft(b?.remindDue),
  };
}

function slotDraft(b: EntryBlueprint, t: SlotTime): SlotDraft {
  const length = slotDuration(b, t);
  return {
    startTime: t.startTime ?? "",
    endTime: t.startTime && length !== undefined ? endTimeOf(t.startTime, length) : "",
    length: !t.startTime && length !== undefined ? formatDuration(length) : "",
    dueTime: t.dueTime ?? "",
  };
}

// ── What a change does to the rest ───────────────────────────────────────

/** For the fields that are a number: what's typed, without anything else. */
export const digits = (text: string): string => text.replace(/\D/g, "");

export const toggleWeekday = (d: EntryDraft, day: number): EntryDraft => ({
  ...d,
  weekdays: d.weekdays.includes(day) ? d.weekdays.filter((x) => x !== day) : [...d.weekdays, day].sort(),
});

/** A new start keeps the time's length: 18:00 → 19:00, start 18:30 → end 19:30; no start → "1h". */
export function withSlotStart(s: SlotDraft, startTime: LocalTime | ""): SlotDraft {
  const length = s.startTime ? (s.endTime ? minutesBetween(s.startTime, s.endTime) : null) : parseDuration(s.length);
  if (startTime) return { ...s, startTime, endTime: length !== null ? endTimeOf(startTime, length) : s.endTime, length: "" };
  return { ...s, startTime: "", endTime: "", length: length !== null ? formatDuration(length) : "" };
}

/** One time changed, the others as they were. */
export const changeSlot = (d: EntryDraft, index: number, change: (s: SlotDraft) => SlotDraft): EntryDraft => ({
  ...d,
  slots: d.slots.map((s, i) => (i === index ? change(s) : s)),
});
export const addSlot = (d: EntryDraft): EntryDraft => ({ ...d, slots: [...d.slots, EMPTY_SLOT] });
/** The last one stays: a day gets at least one. */
export const removeSlot = (d: EntryDraft, index: number): EntryDraft => (d.slots.length > 1 ? { ...d, slots: d.slots.filter((_, i) => i !== index) } : d);

/** Deadlines shown or not; hiding them clears them. */
export const withDeadlines = (d: EntryDraft, open: boolean): EntryDraft => ({
  ...d,
  deadlineOpen: open,
  slots: open ? d.slots : d.slots.map((s) => ({ ...s, dueTime: "" })),
});

/** Which moments its tasks have: there's a reminder field only for those. */
export function entryMoments(d: EntryDraft): { start: boolean; due: boolean } {
  if (d.perDay === "count") return { start: false, due: d.countDue !== "" };
  return { start: d.slots.some((s) => s.startTime !== ""), due: d.deadlineOpen && d.slots.some((s) => s.dueTime !== "") };
}

// ── What it saves ────────────────────────────────────────────────────────

const FIELDS = ["title", "interval", "weekdays", "day", "month", "times", "count", "duration", "remindStart", "remindDue"] as const;
export type EntryField = (typeof FIELDS)[number] | "form";
/** The message under each field, by core's names; `form` = about none of them. */
export type EntryDraftErrors = Partial<Record<EntryField, string>>;
/** `slot`: which time `errors.times` is about (0 = the first). */
export interface EntryDraftWrong {
  errors: EntryDraftErrors;
  slot?: number;
}

function draftRule(d: EntryDraft): Rule {
  const interval = Number(d.interval);
  switch (d.freq) {
    case "daily":
      return { freq: "daily", interval };
    case "weekly":
      return { freq: "weekly", interval, weekdays: d.weekdays };
    case "monthly":
      return d.monthBy === "day"
        ? { freq: "monthly", interval, by: "day", day: Number(d.monthDay) }
        : { freq: "monthly", interval, by: "weekday", n: d.nth, weekday: d.nthWeekday };
    case "yearly":
      return { freq: "yearly", interval, month: d.yearMonth, day: Number(d.yearDay) };
  }
}

/** A time's length in minutes: from its end when it has a start, else as it's typed. */
function slotLength(s: SlotDraft): number | undefined | { error: string } {
  if (s.startTime) {
    if (!s.endTime) return undefined;
    return minutesBetween(s.startTime, s.endTime) ?? { error: "the end has to be after the start." };
  }
  if (!s.length.trim()) return undefined;
  return parseDuration(s.length) ?? { error: "use minutes or hours for the length, like 20m or 1h." };
}

function readPerDay(d: EntryDraft): { perDay: PerDay; duration?: number } | EntryDraftWrong {
  if (d.perDay === "count") {
    const duration = d.countLength.trim() ? parseDuration(d.countLength) : undefined;
    if (duration === null) return { errors: { duration: "Use minutes or hours, like 20m, 1h or 1h 30m." } };
    return { perDay: { kind: "count", count: Number(d.count), ...(d.countDue && { dueTime: d.countDue }) }, duration };
  }
  const times: SlotTime[] = [];
  for (const [slot, s] of d.slots.entries()) {
    const length = slotLength(s);
    if (typeof length === "object") return { errors: { times: `Time ${slot + 1}: ${length.error}` }, slot };
    times.push({
      ...(s.startTime && { startTime: s.startTime }),
      ...(d.deadlineOpen && s.dueTime && { dueTime: s.dueTime }),
      ...(length !== undefined && { duration: length }),
    });
  }
  return { perDay: { kind: "times", times } };
}

/** The form as a blueprint, or the first thing that can't be read (a length, an end, a reminder). */
function build(d: EntryDraft, before: EntryBlueprint | undefined): { blueprint: EntryBlueprint } | EntryDraftWrong {
  const day = readPerDay(d);
  if ("errors" in day) return day;
  const moments = entryMoments(d);
  const start = moments.start ? readReminder(d.remindStart) : { setting: before?.remindStart };
  const due = moments.due ? readReminder(d.remindDue) : { setting: before?.remindDue };
  if ("error" in start) return { errors: { remindStart: start.error } };
  if ("error" in due) return { errors: { remindDue: due.error } };
  return {
    blueprint: {
      title: d.title,
      ...(d.notes.trim() && { notes: d.notes }),
      tags: [],
      ...(day.duration !== undefined && { duration: day.duration }),
      ...(d.protocolId && { protocolId: d.protocolId }),
      ...(start.setting !== undefined && { remindStart: start.setting }),
      ...(due.setting !== undefined && { remindDue: due.setting }),
      rule: draftRule(d),
      perDay: day.perDay,
    },
  };
}

/**
 * What to save, checked by the rules, or what's wrong with each field. Its tags go apart. `before`:
 * the entry as it was, when editing; a reminder whose field isn't on screen keeps what it had there.
 */
export function readEntryDraft(d: EntryDraft, before?: EntryBlueprint): { blueprint: EntryBlueprint } | EntryDraftWrong {
  const built = build(d, before);
  if ("errors" in built) return built;
  const issues = validateBlueprint(built.blueprint).errors;
  if (!issues.length) return built;
  const errors: EntryDraftErrors = {};
  let slot: number | undefined;
  for (const { field = "form", message } of issues) {
    // "times.1.dueTime"
    const [name, index] = field.split(".");
    if (name === "times" && index !== undefined) slot ??= Number(index);
    errors[FIELDS.find((f) => f === name) ?? "form"] ??= message;
  }
  return { errors, ...(slot !== undefined && { slot }) };
}

// ── What it says ─────────────────────────────────────────────────────────

/** Under the form, as it's filled in: the next days it lands on ("" = none, or not a rule yet), and what may not be meant. */
export function entrySummary(d: EntryDraft, routine: Routine, today: LocalDate, before?: EntryBlueprint): { next: string; warnings: string[] } {
  const rule = draftRule(d);
  const days = validateRule(rule).length ? [] : nextDays(rule, routine, today);
  const built = build(d, before);
  return {
    next: days.length ? `Next: ${days.map(dayShort).join(" · ")}${isDraft(routine) ? " (once published)" : ""}` : "",
    warnings: "blueprint" in built ? validateBlueprint(built.blueprint).warnings.map((w) => w.message) : [],
  };
}

/** Under the title: from when it counts. */
export function entryFormNote(routine: Routine, isNew: boolean): string {
  if (isDraft(routine)) return `In ${routine.title} (draft). Change anything: there's no history yet.`;
  return isNew ? `In ${routine.title}. It starts producing tasks from today.` : `In ${routine.title}. Changes apply from today on; past tasks keep what they were.`;
}

export const slotsHelp = (deadlineOpen: boolean): string =>
  deadlineOpen
    ? "No start = sometime that day. A deadline is the latest it can be done; without one, the end is."
    : "No start = sometime that day. It's missed once its end passes (no end: at midnight).";

export function entrySavedText(routine: Routine, isNew: boolean): string {
  if (isNew) return "Entry added.";
  return isDraft(routine) ? "Entry saved." : "Entry saved. Changes apply from today on; the past keeps what it was.";
}

export const entryRemovedText = (routine: Routine): string => (isDraft(routine) ? "Entry removed." : "Entry removed. Its tasks stop from today on; the past stays.");

/** Before removing one from a published routine. */
export const removeEntryQuestion = (title: string) => ({
  title: `Remove “${title || "this entry"}”?`,
  body: "Its tasks stop from today on. Everything before today stays as history, and anything you've done is kept.",
});
