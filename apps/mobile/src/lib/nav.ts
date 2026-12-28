/**
 * Where a screen can go. A task is opened with its id **and the day it's on**: a routine task
 * nobody touched isn't stored, and only its day can produce it (`useTask`, `task/use-task.ts`).
 */
import type { LocalDate, LocalTime } from "@planner/core";
import { router } from "expo-router";

/** Closes the screen on top. Opened from a notification there may be nothing under it: then Todo. */
export function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace("/");
}

export interface Screen {
  /** Its file in `app/`; for the sections, the one on screen ("index" = Todo). */
  name: string;
  /** The task it's about. */
  id?: string;
}

let screens: () => Screen[] = () => [];

/** How to read what's open, from Todo up (the router only tells it to components). */
export function followScreens(read: () => Screen[]) {
  screens = read;
}

/** The task was deleted: closes its screens, back to what they were opened over (Todo, or a form a reminder was tapped on). */
export function closeAll() {
  const open = screens();
  const id = open.at(-1)?.id;
  const under = open.findLastIndex((s) => s.id !== id);
  if (id && under >= 0) router.dismiss(open.length - 1 - under);
  else if (router.canDismiss()) router.dismissAll();
  else router.replace("/");
}

let last = { screen: "", at: 0 };

/** A double tap opens a screen once, and never two different ones on top of each other. */
function open(...[href]: Parameters<typeof router.push>) {
  const screen = typeof href === "string" ? href : href.pathname;
  const since = Date.now() - last.at;
  if (since < (screen === last.screen ? 800 : 250)) return;
  last = { screen, at: Date.now() };
  router.push(href);
}

/** What's half written in these is lost when they close. */
const WRITING = ["task-form", "move", "sign-in", "routine-form", "routine-dates", "entry-form", "protocol-form"];

export const nav = {
  /** Back to Todo from however deep. */
  todo: () => router.dismissTo("/"),
  /** A task from a notification: over anything, and never taken for a double tap. */
  reminder: (id: string, day: LocalDate) => {
    const top = screens().at(-1);
    if (top?.name === "task" && top.id === id) return;
    last = { screen: "/task", at: Date.now() };
    const href = { pathname: "/task", params: { id, day } } as const;
    if (top?.name === "task") router.replace(href);
    else router.push(href);
  },
  /** Todo from a notification: over a form, so Back returns to it; else back to Todo. */
  summary: () => {
    const open = screens();
    if (open.at(-1)?.name === "index") return;
    if (open.some((s) => WRITING.includes(s.name))) router.push("/");
    else router.dismissTo("/");
  },
  /** The task panel. */
  task: (id: string, day: LocalDate) => open({ pathname: "/task", params: { id, day } }),
  /** Done now / on time / pick a time, for a task whose time ran out. */
  lateTick: (id: string, day: LocalDate) => open({ pathname: "/late-tick", params: { id, day } }),
  editTask: (id: string, day: LocalDate) => open({ pathname: "/task-form", params: { id, day } }),
  /**
   * The full form for a new task; `day` = the day being looked at, `title` = what was already typed.
   * From the calendar also the hour, how long (minutes) and the tag it's filtered by ("" = none, whatever Todo is filtered by).
   */
  newTask: (day: LocalDate, title = "", { startTime, duration, tag }: { startTime?: LocalTime; duration?: number; tag?: string } = {}) =>
    open({ pathname: "/task-form", params: { day, title, ...(startTime && { startTime }), ...(duration !== undefined && { duration: String(duration) }), ...(tag !== undefined && { tag }) } }),
  /** The form with what was being written when the app closed (`task/kept-form.ts`). */
  continueForm: (id?: string, day?: LocalDate) => open({ pathname: "/task-form", params: { ...(id && { id }), ...(day && { day }), draft: "1" } }),
  move: (id: string, day: LocalDate) => open({ pathname: "/move", params: { id, day } }),
  goToDay: () => open("/go-to-day"),
  // Routines and protocols. `new…` go to the form; the others to the thing itself, or a form about it.
  routine: (id: string) => open({ pathname: "/routine", params: { id } }),
  newRoutine: () => open("/routine-form"),
  /** Title, purpose and color. */
  editRoutine: (id: string) => open({ pathname: "/routine-form", params: { id } }),
  /** Its dates, or the dates of the copy that starts it again. */
  routineDates: (id: string, mode: "dates" | "duplicate") => open({ pathname: "/routine-dates", params: { id, mode } }),
  newEntry: (routineId: string) => open({ pathname: "/entry-form", params: { routineId } }),
  editEntry: (routineId: string, id: string) => open({ pathname: "/entry-form", params: { routineId, id } }),
  protocol: (id: string) => open({ pathname: "/protocol", params: { id } }),
  newProtocol: () => open("/protocol-form"),
  /** Just made in its form: it takes the form's place, so Back returns to the list. */
  madeRoutine: (id: string) => router.replace({ pathname: "/routine", params: { id } }),
  madeProtocol: (id: string) => router.replace({ pathname: "/protocol", params: { id } }),
  settings: () => open("/settings"),
  tags: () => open("/tags"),
  signIn: () => open("/sign-in"),
  timeZone: () => open("/time-zone"),
};
