import type { Task } from "@planner/core";
import { currentClock, doneAheadLabel } from "@planner/app";
import { useRepos } from "@planner/data/react";
import { act } from "@/lib/act";
import { showMessage } from "@/ui/snackbar";

/** What can be done to a task, the same everywhere it shows. Always the task itself, not its id: a fresh routine task is saved by its first action. */
export function useTaskActions(task: Task) {
  const { tasks } = useRepos();
  return {
    /** Of a later day: it says so, in case the day on screen wasn't the one you thought. */
    tick: (doneAt?: string) => {
      const ahead = doneAheadLabel(task, currentClock());
      return act(tasks.tick(task, doneAt), () => {
        if (ahead) showMessage(ahead, { label: "Undo", onPress: () => void act(tasks.untick(task)) });
      });
    },
    /** Undo brings back the time it was done, which unticking erases. */
    untick: () => act(tasks.untick(task), () => showMessage("Not done any more", { label: "Undo", onPress: () => void act(tasks.tick(task, task.doneAt)) })),
    cancel: () =>
      act(tasks.cancel(task), () => {
        const undo = { label: "Undo", onPress: () => void act(tasks.uncancel(task)) };
        showMessage(`Cancelled “${task.title}”.`, undo, { key: "cancelled", many: (n) => `${n} tasks cancelled.` });
      }),
    uncancel: () => act(tasks.uncancel(task), `“${task.title}” is back.`),
    /** TASK.md "Missed tasks": it stays missed on its own day, it just stops following you. */
    letGo: () =>
      act(tasks.letGo(task), () =>
        showMessage(`Let go of “${task.title}”. It stays missed on its day.`, { label: "Undo", onPress: () => void act(tasks.takeBack(task)) }),
      ),
    /** A one-off goes, with Undo; a routine task is cancelled instead. True when it worked. */
    async remove(): Promise<boolean> {
      const out = await act(tasks.remove(task));
      if (out?.action === "deleted") {
        const undo = { label: "Undo", onPress: () => void act(tasks.restore(out.task, out.createdAt)) };
        showMessage("Task deleted.", undo, { key: "deleted", many: (n) => `${n} tasks deleted.` });
      } else if (out) showMessage("Routine tasks can't be deleted, so it was cancelled.");
      return !!out;
    },
  };
}
