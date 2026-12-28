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

export const nav = {
  /** The task panel. */
  task: (id: string, day: LocalDate) => router.push({ pathname: "/task", params: { id, day } }),
  /** Done now / on time / pick a time, for a task whose time ran out. */
  lateTick: (id: string, day: LocalDate) => router.push({ pathname: "/late-tick", params: { id, day } }),
  editTask: (id: string, day: LocalDate) => router.push({ pathname: "/task-form", params: { id, day } }),
  /** The full form for a new task; `day` = the day being looked at. */
  newTask: (day: LocalDate) => router.push({ pathname: "/task-form", params: { day } }),
  /** The form with what was being written when the app closed (`task/kept-form.ts`). */
  continueForm: (id?: string, day?: LocalDate) => router.push({ pathname: "/task-form", params: { ...(id && { id }), ...(day && { day }), draft: "1" } }),
  move: (id: string, day: LocalDate) => router.push({ pathname: "/move", params: { id, day } }),
  goToDay: () => router.push("/go-to-day"),
  settings: () => router.push("/settings"),
  signIn: () => router.push("/sign-in"),
};
