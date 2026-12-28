import type { Task } from "@planner/core";
import { useRepos } from "@planner/data/react";
import { act } from "@/lib/act";
import { showMessage } from "@/ui/snackbar";

/** What can be done to a task, the same everywhere it shows. Always the task itself, not its id: a fresh routine task is saved by its first action. */
export function useTaskActions(task: Task) {
  const { tasks } = useRepos();
  return {
    tick: (doneAt?: string) => act(tasks.tick(task, doneAt)),
    untick: () => act(tasks.untick(task)),
    cancel: () => act(tasks.cancel(task), () => showMessage(`Cancelled “${task.title}”.`, { label: "Undo", onPress: () => void act(tasks.uncancel(task)) })),
    uncancel: () => act(tasks.uncancel(task), `“${task.title}” is back.`),
    /** TASK.md "Missed tasks": it stays missed on its own day, it just stops following you. */
    letGo: () =>
      act(tasks.letGo(task), () =>
        showMessage(`Let go of “${task.title}”. It stays missed on its day.`, { label: "Undo", onPress: () => void act(tasks.takeBack(task)) }),
      ),
    /** A one-off goes, with Undo; a routine task is cancelled instead. True when it worked. */
    async remove(): Promise<boolean> {
      const out = await act(tasks.remove(task));
      if (out?.action === "deleted") showMessage("Task deleted.", { label: "Undo", onPress: () => void act(tasks.restore(out.task, out.createdAt)) });
      else if (out) showMessage("Routine tasks can't be deleted, so it was cancelled.");
      return !!out;
    },
  };
}
