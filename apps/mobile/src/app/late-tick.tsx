/** Ticking a task whose time ran out (TASK.md "Ticking"): done now, on time, or at a time you pick. */
import { LateTickOptions } from "@/task/late-tick-options";
import { RouteTask } from "@/task/task-state";
import { Sheet } from "@/ui/sheet";

export default function LateTickRoute() {
  return (
    <Sheet label="When was it done?">
      <RouteTask>{(task) => <LateTickOptions task={task} />}</RouteTask>
    </Sheet>
  );
}
