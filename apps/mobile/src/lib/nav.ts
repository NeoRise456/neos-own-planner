/**
 * Where a screen can go. A task is opened with its id **and the day it's on**: a routine task
 * nobody touched isn't stored, and only its day can produce it (`useTask`, `task/use-task.ts`).
 */
import type { LocalDate } from "@planner/core";
import { router } from "expo-router";

/** Closes the screen on top. Opened from a notification there may be nothing under it: then Todo. */
export function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace("/");
}

/** Back to Todo, closing everything over it: the task was deleted. */
export function closeAll() {
  if (router.canDismiss()) router.dismissAll();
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

export const nav = {
  /** Back to Todo from however deep. */
  todo: () => router.dismissTo("/"),
  /** The task panel. */
  task: (id: string, day: LocalDate) => open({ pathname: "/task", params: { id, day } }),
  /** Done now / on time / pick a time, for a task whose time ran out. */
  lateTick: (id: string, day: LocalDate) => open({ pathname: "/late-tick", params: { id, day } }),
  editTask: (id: string, day: LocalDate) => open({ pathname: "/task-form", params: { id, day } }),
  /** The full form for a new task; `day` = the day being looked at, `title` = what was already typed. */
  newTask: (day: LocalDate, title = "") => open({ pathname: "/task-form", params: { day, title } }),
  /** The form with what was being written when the app closed (`task/kept-form.ts`). */
  continueForm: (id?: string, day?: LocalDate) => open({ pathname: "/task-form", params: { ...(id && { id }), ...(day && { day }), draft: "1" } }),
  move: (id: string, day: LocalDate) => open({ pathname: "/move", params: { id, day } }),
  goToDay: () => open("/go-to-day"),
  settings: () => open("/settings"),
  signIn: () => open("/sign-in"),
  timeZone: () => open("/time-zone"),
};
