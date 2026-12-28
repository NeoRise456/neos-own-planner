/** The task panel (the desktop's `TaskPanel`), sliding up from the bottom. */
import { Sheet } from "@/ui/sheet";
import { TaskPanel } from "@/task/task-panel";
import { RouteTask } from "@/task/task-state";

export default function TaskRoute() {
  return (
    <Sheet label="Task">
      <RouteTask>{(task, day) => <TaskPanel task={task} day={day} />}</RouteTask>
    </Sheet>
  );
}
