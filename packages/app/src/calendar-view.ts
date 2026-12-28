/**
 * What the calendar draws, on the desktop and the phone: the lines of a day, of a month's cell and
 * of the agenda, and how a block looks. Which tasks a day has, and when, is @planner/core's
 * `calendarDay`. Display only.
 */
import { format, parseISO } from "date-fns";
import {
  type CalendarBlock,
  type CalendarDay,
  type LocalDate,
  type NestedBlock,
  type Routine,
  type RoutineEntry,
  type Tag,
  type Task,
  addDays,
  calendarDay,
  diffDays,
  eachDay,
  expandRoutineTasks,
  filterByTag,
  isDraft,
  isRoutineCopy,
  maxDate,
  minDate,
  minutesToTime,
  nestBlocks,
} from "@planner/core";
import { type Palette, type VisualState, dayLabel, groupCounts, toneOf } from "./task-view";
import { type Tone, tint, toneHex } from "./tones";

/** Minutes from midnight as a time; the end of the day reads "24:00". */
export const hm = (minutes: number) => (minutes >= 24 * 60 ? "24:00" : minutesToTime(minutes));

// ── Days ─────────────────────────────────────────────────────────────────

/** The first and last day a task can show on (core `showsOn` says which of them it does). Null: it has no date. */
function spanOf(task: Task, today: LocalDate): [LocalDate, LocalDate] | null {
  const first = task.startDate ?? (task.dueDate !== undefined ? minDate(today, task.dueDate) : undefined);
  return first === undefined ? null : [first, maxDate(first, task.dueDate ?? first)];
}

/** Every day from `from` to `to`. Each day only looks at the tasks that can be on it, so a year is as cheap as its tasks. */
export function calendarDays(tasks: Task[], from: LocalDate, to: LocalDate, today: LocalDate): CalendarDay[] {
  const days = eachDay(from, to);
  const on = days.map((): Task[] => []);
  for (const task of tasks) {
    const span = spanOf(task, today);
    if (!span || span[1] < from || span[0] > to) continue;
    const last = diffDays(from, minDate(span[1], to));
    for (let i = diffDays(from, maxDate(span[0], from)); i <= last; i++) on[i]!.push(task);
  }
  return days.map((day, i) => calendarDay(on[i]!, day, today));
}

/** Everything these days show. */
export const tasksOnDays = (days: CalendarDay[]): Task[] => days.flatMap((d) => [...d.blocks.map((b) => b.task), ...d.deadlines, ...d.during]);

/** The tags on `tasks` (plus the chosen one, so it can be turned off), A→Z. */
export function tagsOf(tasks: Task[], tags: Map<string, Tag>, selected: string | null): Tag[] {
  const ids = new Set<string>();
  for (const t of tasks) for (const id of t.tags) ids.add(id);
  if (selected) ids.add(selected);
  return [...ids]
    .map((id) => tags.get(id))
    .filter((t): t is Tag => !!t)
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
}

// ── Blocks ───────────────────────────────────────────────────────────────

/** A block's place among the others. `drawnEnd`: where it stops on screen; `end` is still its real end. */
export interface PlacedBlock extends NestedBlock {
  drawnEnd: number;
}

/**
 * A day's blocks, nested (core `nestBlocks`). Cancelled ones take no room from live ones: laid out
 * among themselves, and first, so they're drawn behind. `atLeast`: the shortest a block is drawn, in
 * minutes; one drawn longer than it is makes room like one that long, so nothing covers anything.
 */
export function placeBlocks(day: CalendarDay, atLeast = 0): PlacedBlock[] {
  const nest = (cancelled: boolean): PlacedBlock[] => {
    const real = new Map<string, number>();
    const drawn = day.blocks
      .filter((b) => (b.task.cancelledAt !== undefined) === cancelled)
      .map((b): CalendarBlock => {
        real.set(b.task.id, b.end);
        return { ...b, end: Math.max(b.end, b.start + atLeast) };
      });
    return nestBlocks(drawn).map((b) => ({ ...b, end: real.get(b.task.id)!, drawnEnd: b.end }));
  };
  return [...nest(true), ...nest(false)];
}

/** "15:00–16:00", "15:00 · done", "15:00–16:00 · missed". */
export function blockTime({ start, end, hasDuration }: Pick<CalendarBlock, "start" | "end" | "hasDuration">, state: VisualState): string {
  return `${hasDuration ? `${hm(start)}–${hm(end)}` : hm(start)}${state === "todo" ? "" : ` · ${state}`}`;
}

const GREY = "#3A3A3A";
const ON_LIGHT = "#0D0D0D";

/** A tone at `alpha` over the black board, solid: what's under a block never shows through it. */
function onBlack(tone: Tone, alpha: number): string {
  const n = parseInt(toneHex(tone).slice(1), 16);
  return `#${[n >> 16, (n >> 8) & 255, n & 255].map((c) => Math.round(c * alpha).toString(16).padStart(2, "0")).join("").toUpperCase()}`;
}

export interface BlockLook {
  background: string;
  border: string;
  dashed: boolean;
  title: string;
  time: string;
  /** Its status circle: a ring, or a dark disc with a tick when done. */
  ring: string;
  tick: string;
}

/** DESIGN.md "Calendar block": todo = tinted · done = solid tone · missed = faint, grey title · cancelled = dashed, behind · selected = white. */
export function blockLook(state: VisualState, tone: Tone, selected = false): BlockLook {
  const hex = toneHex(tone);
  const dark = selected || state === "done";
  const words = {
    title: dark ? ON_LIGHT : state === "todo" ? "#FFFFFF" : "#A3A3A3",
    time: dark ? "rgba(0,0,0,0.6)" : "#BDBDBD",
    ring: selected ? "rgba(0,0,0,0.45)" : state === "todo" ? tint(tone, 0.7) : GREY,
    tick: selected ? "#FFFFFF" : hex,
    dashed: false,
  };
  if (selected) return { ...words, background: "#FFFFFF", border: "#FFFFFF" };
  if (state === "done") return { ...words, background: hex, border: hex };
  if (state === "cancelled") return { ...words, background: "transparent", border: GREY, dashed: true };
  if (state === "missed") return { ...words, background: onBlack(tone, 0.08), border: tint(tone, 0.3) };
  return { ...words, background: onBlack(tone, 0.2), border: tint(tone, 0.55) };
}

/** A task with no end time: a line at its start and a label under it, not a block with a made-up length. */
export function markerLook(state: VisualState, tone: Tone, selected = false): { line: string; title: string } {
  if (selected) return { line: "#FFFFFF", title: ON_LIGHT };
  if (state === "done") return { line: toneHex(tone), title: toneHex(tone) };
  return state === "todo" ? { line: tint(tone, 0.8), title: "#FFFFFF" } : { line: GREY, title: "#A3A3A3" };
}

// ── Lines ────────────────────────────────────────────────────────────────

/** One task on one line. `time`: its start, a deadline's hour, or "2/4" for a count. */
export interface DayLine {
  task: Task;
  time?: string;
  deadline?: boolean;
}

const timedLines = (d: CalendarDay): DayLine[] => d.blocks.map((b) => ({ task: b.task, time: hm(b.start) }));
const deadlineLines = (d: CalendarDay): DayLine[] => d.deadlines.map((task) => ({ task, time: task.dueTime, deadline: true }));

/** "During the day", with a count entry's copies as one line: "Water 2/4". */
export const duringLines = (d: CalendarDay, palette: Palette): DayLine[] =>
  groupCounts(d.during, d.during, palette).map(({ task, count }) => ({ task, time: count ? `${count.done}/${count.of}` : undefined }));

/** What sits above the hours: deadlines, then what floats through the day. */
export const allDayLines = (d: CalendarDay, palette: Palette): DayLine[] => [...deadlineLines(d), ...duringLines(d, palette)];

/** Every task of the day, one per line: deadlines, one-offs, then routine tasks. */
export function monthDayList(d: CalendarDay, palette: Palette): DayLine[] {
  const tasks = [...timedLines(d), ...duringLines(d, palette)];
  return [...deadlineLines(d), ...tasks.filter((x) => !isRoutineCopy(x.task)), ...tasks.filter((x) => isRoutineCopy(x.task))];
}

/** One line of a month's cell, or of the agenda. */
export type MonthItem =
  | { kind: "deadline"; key: string; task: Task }
  | { kind: "task"; key: string; task: Task; time?: string }
  | { kind: "routine"; key: string; title: string; tone: Tone; done: number; of: number };

/**
 * A day of the month, most useful first (TASK.md "Month view"):
 * 1. deadlines; 2. your one-off tasks (timed by time, then the rest);
 * 3. routine tasks, **one line per routine** ("Morning routine 2/5"), in the order of the
 *    day: they repeat every day and you know they're there. A routine with one task that day
 *    shows the task itself. Cancelled one-offs come last.
 * Cancelled routine tasks don't count, like "Water 2/4".
 */
export function monthItems(d: CalendarDay, palette: Palette): MonthItem[] {
  const deadlines: MonthItem[] = d.deadlines.map((task) => ({ kind: "deadline", key: `d-${task.id}`, task }));
  const lines = [...timedLines(d), ...duringLines(d, palette)];
  const oneOffs: MonthItem[] = lines.filter(({ task }) => !isRoutineCopy(task)).map(({ task, time }) => ({ kind: "task", key: task.id, task, time }));
  // Cancelled one-offs won't happen: they go last, after the routines.
  const cancelled = (it: MonthItem) => it.kind === "task" && it.task.cancelledAt !== undefined;

  const byRoutine = new Map<string, { title: string; tone: Tone; items: DayLine[]; tasks: Task[] }>();
  const routineTasks = [...d.blocks.map((b) => b.task), ...d.during].filter(isRoutineCopy);
  for (const line of lines.filter(({ task }) => isRoutineCopy(task))) {
    const r = palette.routineOf.get(line.task.routineEntryId!);
    const key = r?.id ?? "routine";
    const g = byRoutine.get(key) ?? { title: r?.title ?? "Routine", tone: toneOf(line.task, palette), items: [], tasks: [] };
    g.items.push(line);
    byRoutine.set(key, g);
  }
  for (const t of routineTasks) {
    const key = palette.routineOf.get(t.routineEntryId!)?.id ?? "routine";
    byRoutine.get(key)?.tasks.push(t);
  }
  // Routines in the order of the day: by their first time (untimed ones last), then by name.
  const firstTime = (g: { items: DayLine[] }) => g.items.map((i) => (i.time?.includes(":") ? i.time : "99:99")).sort()[0]!;
  const routines: MonthItem[] = [...byRoutine.entries()]
    .sort(([, a], [, b]) => firstTime(a).localeCompare(firstTime(b)) || a.title.localeCompare(b.title))
    .map(([key, g]) => {
      const live = g.tasks.filter((t) => t.cancelledAt === undefined);
      const only = g.items[0]!;
      if (g.items.length === 1 && g.tasks.length === 1) return { kind: "task", key: only.task.id, task: only.task, time: only.time };
      return { kind: "routine", key: `r-${key}`, title: g.title, tone: g.tone, done: live.filter((t) => t.doneAt !== undefined).length, of: live.length };
    });
  return [...deadlines, ...oneOffs.filter((it) => !cancelled(it)), ...routines, ...oneOffs.filter(cancelled)];
}

// ── Agenda ───────────────────────────────────────────────────────────────

export type AgendaRow =
  /** A day's heading. `empty`: it has nothing under it (only the first day and today are shown empty). */
  | { kind: "day"; key: string; day: LocalDate; empty: boolean }
  | { kind: "item"; key: string; day: LocalDate; item: MonthItem }
  /** Days in a row with nothing. */
  | { kind: "gap"; key: string; from: LocalDate; to: LocalDate };

export interface AgendaPage {
  rows: AgendaRow[];
  /** What those days have, whatever the filter (for its tags). */
  tasks: Task[];
  /** Nothing is planned after these rows, up to the last day asked for. */
  done: boolean;
}

export interface AgendaInput {
  /** Every one-off and every saved routine task from `from` to `to`. */
  oneOffs: Task[];
  saved: Task[];
  routines: Routine[];
  entries: RoutineEntry[];
  from: LocalDate;
  /** It never goes further than this. */
  to: LocalDate;
  today: LocalDate;
  tagId: string | null;
  palette: Palette;
}

/** Days worked out at a time. */
const AGENDA_STEP = 14;

/**
 * The agenda from `from` on, worked out as it's asked for: `read(100)` gives at least that many
 * rows, or all there are. Routine tasks are the costly part (a year of them is thousands), and most
 * of the time nobody scrolls past the first weeks.
 *
 * A task that runs over several days ("Essay, by Sun") is listed once, on the first of them (and
 * today), then as a deadline: repeated every day it would bury the rest.
 */
export function agendaReader({ oneOffs, saved, routines, entries, from, to, today, tagId, palette }: AgendaInput): (atLeast: number) => AgendaPage {
  const rows: AgendaRow[] = [];
  const tasks: Task[] = [];
  const lastOf = (ts: Task[]) => ts.map((t) => spanOf(t, today)?.[1] ?? from);
  const running = routines.filter((r) => !isDraft(r)).map((r) => r.endDate);
  const last = minDate(to, [...lastOf(oneOffs), ...lastOf(saved), ...running].reduce(maxDate, maxDate(from, today)));
  let next = from;
  let gap: LocalDate | null = null;
  const listed = new Set<string>();

  function add(d: CalendarDay) {
    const during = d.during.filter((t) => !listed.has(t.id) || d.day === today);
    for (const t of tasksOnDays([d])) listed.add(t.id);
    const items = monthItems({ ...d, during }, palette);
    if (!items.length && d.day !== from && d.day !== today) {
      gap ??= d.day;
      return;
    }
    if (gap) rows.push({ kind: "gap", key: `gap-${gap}`, from: gap, to: addDays(d.day, -1) });
    gap = null;
    rows.push({ kind: "day", key: d.day, day: d.day, empty: !items.length });
    for (const item of items) rows.push({ kind: "item", key: `${d.day}-${item.key}`, day: d.day, item });
  }

  return (atLeast) => {
    while (rows.length < atLeast && next <= last) {
      const until = minDate(last, addDays(next, AGENDA_STEP - 1));
      const all = [...oneOffs, ...expandRoutineTasks({ routines, entries, saved, from: next, to: until })];
      const days = calendarDays(all, next, until, today);
      tasks.push(...tasksOnDays(days));
      for (const d of tagId === null ? days : calendarDays(filterByTag(all, tagId), next, until, today)) add(d);
      next = addDays(until, 1);
    }
    return { rows: rows.slice(), tasks: tasks.slice(), done: next > last };
  };
}

/** "Today · Mon 28 Dec" · "Tomorrow · Tue 29 Dec" · "Wed 30 Dec" (the year when it isn't this one). */
export function agendaDayLabel(day: LocalDate, today: LocalDate): string {
  const name = ({ [-1]: "Yesterday", 0: "Today", 1: "Tomorrow" } as Record<number, string>)[diffDays(today, day)];
  return [name, dayLabel(day, today)].filter(Boolean).join(" · ");
}

/** "Nothing Tue" · "Nothing Tue – Thu" · from a week on, with dates: "Nothing 5 – 18 Jan", "Nothing 28 Dec – 6 Jan". */
export function gapLabel(from: LocalDate, to: LocalDate): string {
  const say = (d: LocalDate, f: string) => format(parseISO(d), f);
  if (from === to) return `Nothing ${say(from, "EEE")}`;
  if (diffDays(from, to) < 6) return `Nothing ${say(from, "EEE")} – ${say(to, "EEE")}`;
  return `Nothing ${say(from, from.slice(0, 7) === to.slice(0, 7) ? "d" : "d MMM")} – ${say(to, "d MMM")}`;
}
