import { type Routine, type RoutineEntry, type Tag, type Task, calendarDay, eachDay, expandRoutineTasks } from "@planner/core";
import { describe, expect, test } from "vitest";
import {
  type AgendaInput,
  type AgendaRow,
  type Palette,
  agendaDayLabel,
  agendaReader,
  allDayLines,
  blockLook,
  blockTime,
  calendarDays,
  gapLabel,
  markerLook,
  monthDayList,
  monthItems,
  placeBlocks,
  tagsOf,
  tasksOnDays,
} from "../src/index";

const TODAY = "2026-12-28"; // Mon
const t = (id: string, fields: Partial<Task> = {}): Task => ({ id, title: id, tags: [], ...fields });
const DONE = `${TODAY}T08:00-05:00`;

const routine = (id: string, fields: Partial<Routine> = {}): Routine => ({
  id,
  title: `${id} routine`,
  startDate: "2026-12-01",
  endDate: "2027-01-31",
  lineage: id,
  publishedAt: "2026-12-01T08:00-05:00",
  color: "sky",
  ...fields,
});
const entry = (id: string, routineId: string, perDay: RoutineEntry["versions"][number]["perDay"], tags: string[] = []): RoutineEntry => ({
  id,
  routineId,
  versions: [{ from: "2026-12-01", title: id, tags, rule: { freq: "daily", interval: 1 }, perDay }],
});
const paletteOf = (routines: Routine[], entries: RoutineEntry[], tags: Tag[] = []): Palette => ({
  tags: new Map(tags.map((x) => [x.id, x])),
  routineOf: new Map(entries.map((e) => [e.id, routines.find((r) => r.id === e.routineId)!])),
  entries: new Map(entries.map((e) => [e.id, e])),
});
const NONE = paletteOf([], []);

const morning = routine("morning");
const health = routine("health");
const ENTRIES = [
  entry("stretch", "morning", { kind: "times", times: [{ startTime: "07:00" }] }),
  entry("journal", "morning", { kind: "times", times: [{}] }),
  entry("water", "health", { kind: "count", count: 4 }),
];
const PLAN = paletteOf([morning, health], ENTRIES);
const copies = (from = TODAY, to = from, saved: Task[] = []) => expandRoutineTasks({ routines: [morning, health], entries: ENTRIES, saved, from, to });

test("the days are the same as asking core one by one", () => {
  const tasks = [
    t("anytime"),
    t("gym", { startDate: "2026-12-29", startTime: "18:00", duration: 60 }),
    t("essay", { startDate: "2026-12-20", dueDate: "2026-12-30" }),
    t("bill", { dueDate: "2026-12-31" }),
    t("overdue", { dueDate: "2026-12-25" }),
    t("paid", { dueDate: "2027-01-20", doneAt: DONE }),
    t("report", { startDate: TODAY, startTime: "09:00", dueDate: "2027-01-02" }),
    t("far", { startDate: "2027-03-01" }),
  ];
  const [from, to] = ["2026-12-21", "2027-01-24"];
  expect(calendarDays(tasks, from, to, TODAY)).toEqual(eachDay(from, to).map((d) => calendarDay(tasks, d, TODAY)));
});

test("the tags in view, A→Z, with the chosen one even if nothing has it", () => {
  const tag = (id: string, name: string): Tag => ({ id, name, color: "sky" });
  const tags = new Map([tag("1", "work"), tag("2", "Home"), tag("3", "errands")].map((x) => [x.id, x]));
  const days = calendarDays([t("a", { startDate: TODAY, tags: ["1", "gone"] }), t("b", { startDate: "2027-01-05", tags: ["2"] })], TODAY, TODAY, TODAY);
  expect(tagsOf(tasksOnDays(days), tags, "3").map((x) => x.name)).toEqual(["errands", "work"]);
});

describe("blocks", () => {
  const at = (id: string, startTime: string, duration?: number, more: Partial<Task> = {}) => t(id, { startDate: TODAY, startTime, duration, ...more });

  test("cancelled ones come first, so behind, and take no room", () => {
    const day = calendarDay([at("live", "09:00", 60), at("off", "09:00", 60, { cancelledAt: DONE })], TODAY, TODAY);
    expect(placeBlocks(day).map((b) => [b.task.id, b.depth, b.cols])).toEqual([
      ["off", 0, 1],
      ["live", 0, 1],
    ]);
  });

  test("one drawn longer than it is doesn't cover the next one, and keeps its real end", () => {
    const day = calendarDay([at("a", "09:00", 10), at("b", "09:10", 10)], TODAY, TODAY);
    expect(placeBlocks(day).map((b) => [b.col, b.cols])).toEqual([[0, 1], [0, 1]]);
    expect(placeBlocks(day, 25).map((b) => [b.col, b.cols, b.end - b.start, b.drawnEnd - b.start])).toEqual([
      [0, 2, 10, 25],
      [1, 2, 10, 25],
    ]);
  });

  test("the time, up to midnight, and the state in words", () => {
    const [late] = calendarDay([at("late", "23:30", 90)], TODAY, TODAY).blocks;
    const [call] = calendarDay([at("call", "15:00")], TODAY, TODAY).blocks;
    expect(blockTime(late!, "todo")).toBe("23:30–24:00");
    expect(blockTime(call!, "done")).toBe("15:00 · done");
  });

  test("states read from the block itself", () => {
    expect(blockLook("todo", "#C86432")).toMatchObject({ background: "#28140A", border: "rgba(200,100,50,0.55)", title: "#FFFFFF" });
    expect(blockLook("done", "sky")).toMatchObject({ background: "#8EC8F8", title: "#0D0D0D" });
    expect(blockLook("cancelled", "sky")).toMatchObject({ background: "transparent", dashed: true });
    expect(blockLook("missed", "sky", true)).toMatchObject({ background: "#FFFFFF", title: "#0D0D0D" });
    expect(markerLook("missed", "sky")).toEqual({ line: "#3A3A3A", title: "#A3A3A3" });
  });
});

describe("the lines of a day", () => {
  const oneOffs = [
    t("call", { startDate: TODAY, startTime: "10:00" }),
    t("read", { startDate: TODAY }),
    t("off", { startDate: TODAY, cancelledAt: DONE }),
    t("bill", { dueDate: TODAY, dueTime: "12:00" }),
  ];

  test("a month's cell: deadlines, one-offs, a line per routine, cancelled last", () => {
    const vitamins = entry("vitamins", "health", { kind: "times", times: [{ startTime: "09:00" }] });
    const plan = paletteOf([morning, health], [...ENTRIES, vitamins]);
    const routines = expandRoutineTasks({ routines: [morning, health], entries: [...ENTRIES, vitamins], saved: [], from: TODAY, to: TODAY });
    const [day] = calendarDays([...oneOffs, ...routines], TODAY, TODAY, TODAY);
    expect(monthItems(day!, plan).map((i) => (i.kind === "routine" ? `${i.title} ${i.done}/${i.of}` : `${i.kind} ${i.task.title}`))).toEqual([
      "deadline bill",
      "task call",
      "task read",
      "morning routine 0/2",
      "health routine 0/5",
      "task off",
    ]);
  });

  test("a routine with no time goes after the ones that have it, whatever its name", () => {
    const [day] = calendarDays(copies(), TODAY, TODAY, TODAY);
    expect(monthItems(day!, PLAN).map((i) => i.key)).toEqual(["r-morning", "r-health"]);
  });

  test("a routine with one task that day shows the task; a cancelled copy doesn't count", () => {
    const [stretch, journal] = copies();
    const [alone] = calendarDays([stretch!], TODAY, TODAY, TODAY);
    expect(monthItems(alone!, PLAN)).toEqual([{ kind: "task", key: stretch!.id, task: stretch, time: "07:00" }]);
    const [both] = calendarDays([{ ...stretch!, doneAt: DONE }, { ...journal!, cancelledAt: DONE }], TODAY, TODAY, TODAY);
    expect(monthItems(both!, PLAN)).toMatchObject([{ kind: "routine", done: 1, of: 1 }]);
  });

  test("the whole day, one task per line, a count's copies as one", () => {
    const [day] = calendarDays([...oneOffs, ...copies()], TODAY, TODAY, TODAY);
    expect(monthDayList(day!, PLAN).map((l) => [l.task.title, l.time])).toEqual([
      ["bill", "12:00"],
      ["call", "10:00"],
      ["read", undefined],
      ["off", undefined],
      ["stretch", "07:00"],
      ["journal", undefined],
      ["water", "0/4"],
    ]);
    expect(allDayLines(day!, PLAN).map((l) => l.task.title)).toEqual(["bill", "read", "off", "journal", "water"]);
  });
});

describe("agenda", () => {
  const read = (input: Partial<AgendaInput>) =>
    agendaReader({ oneOffs: [], saved: [], routines: [], entries: [], from: TODAY, to: "2027-12-28", today: TODAY, tagId: null, palette: NONE, ...input });
  const say = (rows: AgendaRow[]) =>
    rows.map((r) => (r.kind === "day" ? `${r.day}${r.empty ? " empty" : ""}` : r.kind === "gap" ? `${r.from}..${r.to}` : r.item.kind === "routine" ? r.item.title : r.item.task.title));

  test("days with something, the empty ones in between as one line, and it ends with the last task", () => {
    const page = read({ oneOffs: [t("gym", { startDate: "2026-12-30" }), t("trip", { startDate: "2027-02-10" })] })(100);
    expect(say(page.rows)).toEqual(["2026-12-28 empty", "2026-12-29..2026-12-29", "2026-12-30", "gym", "2026-12-31..2027-02-09", "2027-02-10", "trip"]);
    expect(page.done).toBe(true);
  });

  test("nothing at all: only today, said to be empty", () => {
    const page = read({})(100);
    expect(say(page.rows)).toEqual(["2026-12-28 empty"]);
    expect(page.done).toBe(true);
  });

  test("today has its heading also when it starts before", () => {
    expect(say(read({ from: "2026-12-26" })(100).rows)).toEqual(["2026-12-26 empty", "2026-12-27..2026-12-27", "2026-12-28 empty"]);
  });

  test("more rows continue the same list, and routines run until they end", () => {
    const input = { routines: [morning, health], entries: ENTRIES, palette: PLAN };
    const reader = read(input);
    const first = reader(20);
    expect(first.done).toBe(false);
    const all = reader(10_000);
    expect(all.done).toBe(true);
    expect(all.rows.slice(0, first.rows.length)).toEqual(first.rows);
    expect(all.rows).toEqual(read(input)(10_000).rows);
    expect(new Set(all.rows.map((r) => r.key)).size).toBe(all.rows.length);
    // A heading and two routines a day, 28 Dec – 31 Jan.
    expect(all.rows).toHaveLength(35 * 3);
  });

  test("the filter hides the rest, and its tags are those of every task", () => {
    const page = read({ oneOffs: [t("gym", { startDate: "2026-12-30", tags: ["a"] }), t("bill", { startDate: "2027-01-02", tags: ["b"] })], tagId: "a" })(100);
    expect(say(page.rows)).toEqual(["2026-12-28 empty", "2026-12-29..2026-12-29", "2026-12-30", "gym"]);
    expect(page.tasks.map((x) => x.title)).toEqual(["gym", "bill"]);
  });

  test("a task of several days is listed on the first one, today, and as its deadline", () => {
    const essay = t("essay", { startDate: "2026-12-26", dueDate: "2026-12-31" });
    const report = t("report", { startDate: "2026-12-29", startTime: "09:00", dueDate: "2027-01-01" });
    const page = read({ from: "2026-12-25", oneOffs: [essay, report] })(1000);
    expect(say(page.rows)).toEqual([
      "2026-12-25 empty",
      "2026-12-26",
      "essay",
      "2026-12-27..2026-12-27",
      "2026-12-28",
      "essay",
      "2026-12-29",
      "report",
      "2026-12-30..2026-12-30",
      "2026-12-31",
      "essay",
      "2027-01-01",
      "report",
    ]);
  });

  test("it never goes past the last day it's given", () => {
    const page = read({ routines: [morning], entries: ENTRIES, palette: PLAN, to: "2027-01-10" })(10_000);
    expect(page.rows.at(-1)).toMatchObject({ kind: "item", day: "2027-01-10" });
    expect(page.done).toBe(true);
  });

  test("its headings and gaps in words", () => {
    expect(agendaDayLabel(TODAY, TODAY)).toBe("Today · Mon 28 Dec");
    expect(agendaDayLabel("2026-12-29", TODAY)).toBe("Tomorrow · Tue 29 Dec");
    expect(agendaDayLabel("2027-01-02", TODAY)).toBe("Sat 2 Jan 2027");
    expect(gapLabel("2026-12-29", "2026-12-29")).toBe("Nothing Tue");
    expect(gapLabel("2026-12-29", "2026-12-31")).toBe("Nothing Tue – Thu");
    expect(gapLabel("2027-01-05", "2027-01-18")).toBe("Nothing 5 – 18 Jan");
    expect(gapLabel("2026-12-28", "2027-01-06")).toBe("Nothing 28 Dec – 6 Jan");
  });
});
