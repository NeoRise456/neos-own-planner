import { useState } from "react";
import { Text } from "react-native";
import { type Task, scheduleForMove, todayOf } from "@planner/core";
import { currentClock, dayShort } from "@planner/app";
import { useRepos } from "@planner/data/react";
import { act } from "@/lib/act";
import { goBack } from "@/lib/nav";
import { RouteTask } from "@/task/task-state";
import { color, text } from "@/theme";
import { Button } from "@/ui/button";
import { DateField } from "@/ui/date-field";
import { FormScreen } from "@/ui/form-screen";
import { showMessage } from "@/ui/snackbar";
import { TimeField } from "@/ui/time-field";

/** A task to another day, and a time if it has one. */
export default function Move() {
  return (
    <RouteTask
      frame={(state) => (
        <FormScreen title="Move task" onClose={goBack}>
          {state}
        </FormScreen>
      )}
    >
      {(task) => <MoveForm task={task} />}
    </RouteTask>
  );
}

function MoveForm({ task }: { task: Task }) {
  const repos = useRepos();
  const onlyDue = task.startDate === undefined && task.dueDate !== undefined;
  const [day, setDay] = useState(() => (onlyDue ? task.dueDate : task.startDate) ?? todayOf(currentClock()));
  const [time, setTime] = useState((onlyDue ? task.dueTime : task.startTime) ?? "");

  /** Stays on once it's moved: a tap while the screen leaves doesn't move it again. */
  const [saving, setSaving] = useState(false);

  async function move() {
    setSaving(true);
    const moved = await act(repos.tasks.move(task, scheduleForMove(task, day, time || undefined)));
    if (!moved) return setSaving(false);
    goBack();
    showMessage(`Moved to ${dayShort(day)}${time ? ` ${time}` : ""}.`);
  }

  return (
    <FormScreen title="Move task" onClose={goBack} actions={<Button grow label="Move" variant="primary" disabled={saving} onPress={() => void move()} />}>
      <Text style={text.body}>{task.title}</Text>
      <DateField required label="Day" value={day} onChange={setDay} />
      <TimeField label="Time (optional)" value={time} onChange={setTime} />
      <Text style={[text.meta, { color: color.label }]}>
        {onlyDue ? "Pick a new deadline, and a time if it has one." : "Pick a new day, and a time if it has one. A deadline moves along."}
      </Text>
    </FormScreen>
  );
}
