/**
 * How a routine and its entries read ("Mon, Wed, Fri · 18:00 · 1h · Gym warm-up",
 * "Active · 21 days left"). Display only: status, matching days and versions come from
 * @planner/core; date-fns just formats them.
 */
import { format, parseISO } from "date-fns";
import {
  type Clock,
  type Consistency,
  type EntryBlueprint,
  type LocalDate,
  type Protocol,
  type Routine,
  type RoutineEntry,
  type RoutineStatus,
  type Rule,
  type Task,
  addDays,
  canDeleteRoutine,
  diffDays,
  endRoutine,
  endTimeOf,
  expandRoutineTasks,
  formatDuration,
  matchesRule,
  maxDate,
  minDate,
  routineStatus,
  slotDuration,
  taskState,
  todayOf,
  unpublishRoutine,
} from "@planner/core";
import type { RoutineRepository } from "@planner/data";
import type { Tone } from "./tones";

export const WEEKDAY_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const NTH = { 1: "1st", 2: "2nd", 3: "3rd", 4: "4th", [-1]: "last" } as Record<number, string>;

const ordinal = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th"}`;
const every = (n: number, unit: string) => (n === 1 ? "" : `Every ${n} ${unit}s · `);

/** "Mon, Wed, Fri" · "Daily" · "Every 2 weeks · Mon" · "Monthly · the 1st" · "Monthly · last Fri" · "Yearly · 14 March". */
export function ruleLabel(rule: Rule): string {
  switch (rule.freq) {
    case "daily":
      return rule.interval === 1 ? "Daily" : `Every ${rule.interval} days`;
    case "weekly": {
      const days = [...rule.weekdays].sort().map((d) => WEEKDAY_SHORT[d - 1]).join(", ");
      return `${every(rule.interval, "week")}${rule.weekdays.length === 7 ? "Every day" : days}`;
    }
    case "monthly":
      return `${rule.interval === 1 ? "Monthly" : `Every ${rule.interval} months`} · ${
        rule.by === "day" ? `the ${ordinal(rule.day)}` : `${NTH[rule.n]} ${WEEKDAY_SHORT[rule.weekday - 1]}`
      }`;
    case "yearly":
      return `${rule.interval === 1 ? "Yearly" : `Every ${rule.interval} years`} · ${rule.day} ${MONTHS[rule.month - 1]}`;
  }
}

/** The whole entry on one line: when · times or count · length · protocol. */
export function entryLabel(b: EntryBlueprint, protocols: Map<string, Protocol>): string {
  const perDay =
    b.perDay.kind === "count"
      ? `${b.perDay.count} times${b.perDay.dueTime ? ` · by ${b.perDay.dueTime}` : ""}`
      : b.perDay.times
          .map((t) => {
            // "18:00–19:00", "18:00", "20m" (sometime that day), then "by 19:30".
            const len = slotDuration(b, t);
            const when = t.startTime ? (len !== undefined ? `${t.startTime}–${endTimeOf(t.startTime, len)}` : t.startTime) : len !== undefined ? formatDuration(len) : "";
            return [when, t.dueTime ? `by ${t.dueTime}` : ""].filter(Boolean).join(" ");
          })
          .filter(Boolean)
          .join(" / ");
  const countLength = b.perDay.kind === "count" && b.duration !== undefined ? `${formatDuration(b.duration)} each` : null;
  return [ruleLabel(b.rule), perDay, countLength, b.protocolId ? protocols.get(b.protocolId)?.title : null]
    .filter(Boolean)
    .join(" · ");
}

const short = (d: LocalDate, today: LocalDate) => format(parseISO(d), d.slice(0, 4) === today.slice(0, 4) ? "d MMM" : "d MMM yyyy");

/** "1 Sep → 30 Nov" (years only when not this year). */
export function periodLabel(r: Pick<Routine, "startDate" | "endDate">, today: LocalDate): string {
  return `${short(r.startDate, today)} → ${short(r.endDate, today)}`;
}

/** "Draft" · "Starts 1 Dec" · "Active · 21 days left" · "Ends today" · "Ended 20 Nov". */
export function statusLabel(r: Routine, status: RoutineStatus, today: LocalDate): string {
  if (status === "draft") return "Draft";
  if (status === "upcoming") return `Starts ${short(r.startDate, today)}`;
  if (status === "ended") return `Ended ${short(r.endDate, today)}`;
  const left = diffDays(today, r.endDate);
  return left === 0 ? "Active · ends today" : `Active · ${left} ${left === 1 ? "day" : "days"} left`;
}

/** The same without the word "Active", for a list already under that heading: "21 days left" · "Ends today" · "Starts 1 Dec". */
export function timeLeftLabel(r: Routine, today: LocalDate): string {
  if (today < r.startDate) return `Starts ${short(r.startDate, today)}`;
  const left = diffDays(today, r.endDate);
  return left === 0 ? "Ends today" : `${left} ${left === 1 ? "day" : "days"} left`;
}

export interface RoutineGroups {
  /** Running, the first to end first; then the ones that haven't started, the first to start first. */
  active: Routine[];
  /** The first to start first. */
  drafts: Routine[];
  /** By the year they ended, the latest first; the same inside each year. */
  ended: { year: string; routines: Routine[] }[];
}

/** The order of the Routines page. The status is core's; ties go by title. */
export function groupRoutines(routines: Routine[], today: LocalDate): RoutineGroups {
  const by = (key: "startDate" | "endDate", dir = 1) => (a: Routine, b: Routine) => dir * a[key].localeCompare(b[key]) || a.title.localeCompare(b.title);
  const of = (status: RoutineStatus) => routines.filter((r) => routineStatus(r, today) === status);
  const years = new Map<string, Routine[]>();
  for (const r of of("ended").sort(by("endDate", -1))) {
    const year = r.endDate.slice(0, 4);
    years.set(year, [...(years.get(year) ?? []), r]);
  }
  return {
    active: [...of("active").sort(by("endDate")), ...of("upcoming").sort(by("startDate"))],
    drafts: of("draft").sort(by("startDate")),
    ended: [...years].map(([year, list]) => ({ year, routines: list })),
  };
}

/** "1 active · 2 drafts · 8 ended" */
export function groupsSummary({ active, drafts, ended }: RoutineGroups): string {
  const over = ended.reduce((n, y) => n + y.routines.length, 0);
  return [`${active.length} active`, drafts.length && `${drafts.length} ${drafts.length === 1 ? "draft" : "drafts"}`, over && `${over} ended`].filter(Boolean).join(" · ");
}

/** Its color: a routine without one is stone. */
export const routineTone = (r: Pick<Routine, "color">): Tone => (r.color ?? "stone") as Tone;

/** The entries it has now: not the ones removed, whose past stays as history. */
export const liveEntries = <E extends RoutineEntry>(entries: E[], today: LocalDate): E[] => entries.filter((e) => e.removedFrom === undefined || e.removedFrom > today);

/** How many entries each routine has now, by routine id. */
export function entryCounts(entries: RoutineEntry[], today: LocalDate): Map<string, number> {
  const n = new Map<string, number>();
  for (const e of liveEntries(entries, today)) n.set(e.routineId, (n.get(e.routineId) ?? 0) + 1);
  return n;
}

/** "No entries yet" · "1 entry" · "3 entries" */
export const entriesLabel = (n: number) => (n === 0 ? "No entries yet" : `${n} ${n === 1 ? "entry" : "entries"}`);

/** Whole percents; null while nothing counts yet. */
export const percentOf = (score?: Consistency): number | null => (score?.rate == null ? null : Math.round(score.rate * 100));
/** "82%", or "—" while nothing counts yet. */
export const percentLabel = (score?: Consistency) => (percentOf(score) === null ? "—" : `${percentOf(score)}%`);

/** Beside a routine's big number: "23 of 28 done", or why there's none. */
export function consistencyLine({ done, missed, rate }: Consistency, status: RoutineStatus): string {
  if (rate === null) return status === "upcoming" ? "It hasn't started yet." : "Nothing to count yet.";
  return `${done} of ${done + missed} done`;
}

/** How an entry's latest tasks went, the oldest first: the squares on its row. What was cancelled or is still to do isn't there. */
export function recentStates({ routine, entry, saved, clock }: { routine: Routine; entry: RoutineEntry; saved: Task[]; clock: Clock }, n = 16): ("done" | "missed")[] {
  const to = minDate(todayOf(clock), routine.endDate);
  const from = maxDate(routine.startDate, addDays(to, -90));
  if (to < from) return [];
  return expandRoutineTasks({ routines: [routine], entries: [entry], saved, from, to }, () => "")
    .filter((t) => t.occurrenceDate! <= to)
    .sort((a, b) => a.occurrenceDate!.localeCompare(b.occurrenceDate!) || a.occurrenceSlot! - b.occurrenceSlot!)
    .map((t) => taskState(t, clock.at))
    .filter((s) => s === "done" || s === "missed")
    .slice(-n);
}

// ── What can be done to a whole routine ──────────────────────────────────

/** The steps that are asked about first (its dates, its title and a copy have their own forms). */
export type RoutineStep = "publish" | "end" | "unpublish" | "delete";

/**
 * Each step it can be offered in its state: null = it can be done; a text = not now, and why.
 * One that makes no sense there is missing (ending a draft, publishing twice). The rules are core's.
 */
export function routineSteps(routine: Routine, entryCount: number, saved: Task[], clock: Clock): Partial<Record<RoutineStep, string | null>> {
  const status = routineStatus(routine, todayOf(clock));
  if (status === "draft") return { publish: entryCount === 0 ? "Add at least one entry to publish." : null, delete: null };
  const history = `It has done tasks. ${status === "ended" ? "Its history stays." : "End it to stop it: that keeps its history."}`;
  const ending = endRoutine(routine, saved, clock);
  return {
    ...(status === "ended" ? {} : { end: !ending.ok ? ending.errors[0]!.message : routine.endDate <= todayOf(clock) ? "It already ends today." : null }),
    unpublish: unpublishRoutine(routine, [], saved).ok ? null : "It has done tasks.",
    delete: canDeleteRoutine(routine, saved).ok ? null : history,
  };
}

export interface RoutineQuestion {
  title: string;
  body: string;
  /** What the button that does it says. */
  confirm: string;
  /** Not given = "Keep it". */
  cancel?: string;
  variant: "primary" | "danger";
  /** Said once it's done. */
  done: string;
}

/** What each step asks before it's done. */
export function routineQuestion(step: RoutineStep, routine: Routine, today: LocalDate): RoutineQuestion {
  const draft = routine.publishedAt === undefined;
  switch (step) {
    case "publish":
      return {
        title: `Publish “${routine.title}”?`,
        body: "Its tasks start showing in Todo and Calendar from today, or from its start date if that's later. Nothing before is filled in as missed. After this, entry changes apply from today on and the start date is locked.",
        confirm: "Publish",
        cancel: "Not yet",
        variant: "primary",
        done: `Published. Its tasks start ${routine.startDate > today ? `on ${short(routine.startDate, today)}` : "today"}.`,
      };
    case "end":
      return {
        title: `End “${routine.title}” today?`,
        body: "Everything done, missed or cancelled stays as it is. Nothing new shows after today. To come back to it later, duplicate it.",
        confirm: "End routine",
        variant: "primary",
        done: "Ended. Its history stays.",
      };
    case "unpublish":
      return {
        title: "Move back to draft?",
        body: "Its tasks disappear from Todo and Calendar until you publish it again, and tasks you had moved or cancelled go away. Nothing in it is done yet, so no history is lost.",
        confirm: "Back to draft",
        variant: "primary",
        done: "Back to draft.",
      };
    case "delete":
      return {
        title: draft ? `Delete the draft “${routine.title}”?` : `Delete “${routine.title}”?`,
        body: draft
          ? "It was never published, so nothing is lost."
          : "Nothing in it is done yet, but its missed and cancelled tasks go too. To stop a routine and keep its history, end it instead.",
        confirm: draft ? "Delete draft" : "Delete routine",
        variant: "danger",
        done: draft ? "Draft deleted." : "Routine deleted.",
      };
  }
}

/** Does it. Run it through `actOk`, with the question's `done`. */
export function takeRoutineStep(step: RoutineStep, id: string, repo: Pick<RoutineRepository, "publish" | "end" | "unpublish" | "remove">): Promise<unknown> {
  if (step === "publish") return repo.publish(id);
  if (step === "end") return repo.end(id);
  if (step === "unpublish") return repo.unpublish(id);
  return repo.remove(id);
}

/**
 * The routines behind a protocol's uses (core's `protocolUsage`), once each, with the
 * names of the entries that use it. `latest`: the last to end first (history); `next`:
 * the first to end first.
 */
export function routinesUsing(uses: RoutineEntry[], routines: Map<string, Routine>, order: "latest" | "next"): { routine: Routine; entries: string[] }[] {
  const names = new Map<string, Set<string>>();
  for (const e of uses) names.set(e.routineId, (names.get(e.routineId) ?? new Set()).add(e.versions[e.versions.length - 1]!.title));
  const dir = order === "latest" ? -1 : 1;
  return [...names]
    .flatMap(([id, entries]) => {
      const routine = routines.get(id);
      return routine ? [{ routine, entries: [...entries] }] : [];
    })
    .sort((a, b) => dir * a.routine.endDate.localeCompare(b.routine.endDate) || a.routine.title.localeCompare(b.routine.title));
}

/** The next `n` days the rule lands on, from `from` (or the routine's start) to its end. */
export function nextDays(rule: Rule, r: Pick<Routine, "startDate" | "endDate">, from: LocalDate, n = 3): LocalDate[] {
  const out: LocalDate[] = [];
  let d = maxDate(from, r.startDate);
  for (let i = 0; i < 800 && out.length < n && d <= r.endDate; i++, d = addDays(d, 1)) {
    if (matchesRule(rule, d, r.startDate)) out.push(d);
  }
  return out;
}
