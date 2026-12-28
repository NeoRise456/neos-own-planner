/**
 * A reminder's notification was clicked (`reminders.rs`, which already brought the window
 * back, or started the app): Todo opens on the task, on the day the reminder was about. The morning summary, and a
 * task that's gone since, open today.
 */
import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { type ReminderKind, type Task, diffDays, dueOf, expandRoutineTasks, reminderRange, splitDateTime, startOf, todayOf } from "@planner/core";
import { type Db, runQuery } from "@planner/data";
import type { DataContextValue } from "@planner/data/react";
import { useUi } from "@/stores/ui";
import { currentClock } from "@planner/app";

/** What was clicked (`Opened` in reminders.rs). */
interface Opened {
  task: { id: string; kind: ReminderKind } | null;
}

export async function followReminders({ db, repos }: DataContextValue, openTodo: () => void): Promise<void> {
  if (!isTauri() || !db || !repos) return;
  const read = db as unknown as Db;

  async function find(id: string): Promise<Task | undefined> {
    const [saved] = await runQuery(read, repos!.tasks.byId(id));
    if (saved) return saved;
    // A routine task never touched isn't saved: it's among the days that can remind now.
    const { from, to } = reminderRange(currentClock());
    const [routines, entries, copies] = await Promise.all([
      runQuery(read, repos!.routines.all()),
      runQuery(read, repos!.routines.entries()),
      runQuery(read, repos!.tasks.savedCopies(from, to)),
    ]);
    return expandRoutineTasks({ routines, entries, saved: copies, from, to }).find((t) => t.id === id);
  }

  async function openClicked() {
    const clicked = await invoke<Opened | null>("reminder_clicked");
    if (!clicked) return;
    const task = clicked.task && (await find(clicked.task.id).catch(() => undefined));
    const at = task && (clicked.task!.kind === "start" ? startOf(task) : dueOf(task));
    const today = todayOf(currentClock());
    useUi.getState().set({
      todoDayOffset: at ? diffDays(today, splitDateTime(at).date) : 0,
      todoTagFilter: null,
      openTaskId: task ? task.id : null,
    });
    openTodo();
  }

  await listen("reminder:clicked", openClicked);
  await openClicked(); // the click that started the app
}
