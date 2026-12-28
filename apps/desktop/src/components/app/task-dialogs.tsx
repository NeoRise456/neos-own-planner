/**
 * The task form (new + edit) and Move — on the real database. What the fields do to each other and
 * what they save is @planner/app's (`task-draft.ts`), checked by @planner/core before saving, so its
 * messages show under the right field; the repository checks again when it writes.
 */
import { useEffect, useState } from "react";
import { format, parseISO } from "date-fns";
import { type Tag, type Task, type TaskFields, formatDuration, scheduleForMove, todayOf, validateTask } from "@planner/core";
import { useRepos } from "@planner/data/react";
import {
  type FormTag,
  type TaskDraft,
  type TaskDraftErrors,
  changedTags,
  currentClock,
  draftLength,
  draftSummary,
  hasAccount,
  readTaskDraft,
  taskDraft,
  toTagRefs,
  useAccount,
  useSettings,
  useTagMap,
  withDueDate,
  withStartDate,
  withStartTime,
} from "@planner/app";
import { act } from "@/lib/act";
import { useUi } from "@/stores/ui";
import { Button } from "@/components/ui/button";
import { Dialog, DialogActions, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Textarea } from "@/components/ui/field";
import { DateField } from "@/components/ui/date-picker";
import { TimeField } from "@/components/ui/time-picker";
import { CloseIcon, PlusIcon, TrashIcon } from "@/components/ui/icons";
import { toast } from "@/components/ui/toast";
import { ProtocolPicker } from "./protocol-picker";
import { ReminderField, RemindersNeedAccount } from "./reminder-field";
import { TagBox } from "./tag-box";

type OpenProps = { open: boolean; onOpenChange: (o: boolean) => void };

/* ── Task form (title, notes, tags, start, end, deadline, reminders) ─ */

export function EditTaskDialog({ task, ...p }: OpenProps & { task: Task }) {
  return <TaskForm {...p} task={task} />;
}

/** A new one-off task, starting from `initial` (e.g. the calendar slot that was clicked). */
export function NewTaskDialog({ initial, onCreated, ...p }: OpenProps & { initial: Partial<TaskFields>; onCreated?: (task: Task) => void }) {
  return <TaskForm {...p} initial={initial} onCreated={onCreated} />;
}

function TaskForm({
  task,
  initial,
  onCreated,
  ...p
}: OpenProps & { task?: Task; initial?: Partial<TaskFields>; onCreated?: (task: Task) => void }) {
  const repos = useRepos();
  const tagMap = useTagMap();
  const settings = useSettings();
  /** Reminders are sent by the server: without an account the fields are hidden (and keep what they had). */
  const reminders = hasAccount(useAccount());
  const [draft, setDraft] = useState(() => taskDraft({}));
  const [tags, setTags] = useState<FormTag[]>([]);
  /** What it opened with: only what's different from this is saved. */
  const [opened, setOpened] = useState<{ draft: TaskDraft; tags: FormTag[] }>({ draft, tags });
  /** The deadline row shows once asked for (or when the task has one); the protocol too. */
  const [deadlineOpen, setDeadlineOpen] = useState(false);
  const [protocolOpen, setProtocolOpen] = useState(false);
  const [errors, setErrors] = useState<TaskDraftErrors>({});
  const write = (patch: Partial<TaskDraft>) => setDraft((d) => ({ ...d, ...patch }));

  useEffect(() => {
    if (!p.open) return;
    const f: Partial<TaskFields> = task ?? initial ?? {};
    const start = { draft: taskDraft(f), tags: (f.tags ?? []).map((id) => tagMap.get(id)).filter((t): t is Tag => !!t) };
    setOpened(start);
    setDraft(start.draft);
    setTags(start.tags);
    setDeadlineOpen(f.dueDate !== undefined);
    setProtocolOpen(f.protocolId !== undefined);
    setErrors({});
    // Only when the dialog opens — not when the task or the tags change while it's open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.open, task?.id]);

  const { startDate, startTime, dueDate, dueTime } = draft;
  const length = draftLength(draft);
  const summary = draftSummary(draft);

  async function save() {
    const read = readTaskDraft(draft, task && { task, opened: opened.draft });
    if ("errors" in read) return setErrors(read.errors);
    // New tag names are created in the same write as the task: all or nothing.
    const saved = await act(
      task
        ? repos.tasks.edit(task, read.fields, changedTags(tags, opened.tags))
        : repos.tasks.create({ ...read.fields, title: draft.title, tags: [] }, toTagRefs(tags)),
    );
    if (!saved) return;
    p.onOpenChange(false);
    const w = validateTask(saved).warnings[0];
    toast(`${task ? "Saved." : `Added “${saved.title}”.`}${w ? ` ${w.message}` : ""}`);
    if (!task) onCreated?.(saved);
  }

  async function remove() {
    if (!task) return;
    const out = await act(repos.tasks.remove(task));
    if (!out) return;
    p.onOpenChange(false);
    useUi.getState().set({ openTaskId: null });
    if (out.action === "deleted") {
      toast("Task deleted.", { action: { label: "Undo", onClick: () => void act(repos.tasks.restore(out.task, out.createdAt)) } });
    } else {
      toast("Routine tasks can't be deleted, so it was cancelled.");
    }
  }

  return (
    <Dialog open={p.open} onOpenChange={p.onOpenChange}>
      <DialogContent title={task ? "Edit task" : "New task"} width={520}>
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <Field label="Title" error={errors.title}>
            {(a) => <Input {...a} kind="title" value={draft.title} onChange={(e) => write({ title: e.target.value })} />}
          </Field>
          <Field label="Notes">{(a) => <Textarea {...a} value={draft.notes} onChange={(e) => write({ notes: e.target.value })} />}</Field>
          <Field label="Tags" help="Type to search your tags. Enter adds the highlighted one; a new name is created when you save.">
            {(a) => <TagBox {...a} value={tags} onChange={setTags} known={[...tagMap.values()]} />}
          </Field>
          {/* Fields show up as they become relevant: a start time once there's a day, an end once there's a time. */}
          <div className="grid grid-cols-2 gap-3">
            <Field label="Day" help={startDate ? undefined : "Optional. Without a day it's an anytime task."} error={errors.startDate}>
              {(a) => <DateField {...a} value={startDate} onChange={(day) => setDraft(withStartDate(draft, day))} />}
            </Field>
            {startDate ? (
              <Field label="Start time" error={errors.startTime}>
                {(a) => <TimeField {...a} value={startTime} onChange={(time) => setDraft(withStartTime(draft, time))} />}
              </Field>
            ) : (
              <span />
            )}
            {startTime ? (
              <Field
                label="End time"
                help={length !== null ? `Length ${formatDuration(length)}` : "Optional: how long it takes"}
                error={errors.endTime ?? errors.duration}
              >
                {(a) => <TimeField {...a} placeholder="No end" value={draft.endTime} onChange={(endTime) => write({ endTime })} />}
              </Field>
            ) : (
              <Field label="Duration" help="Planned time, e.g. 20m, 1h 30m" error={errors.duration}>
                {(a) => <Input {...a} placeholder="—" value={draft.duration} onChange={(e) => write({ duration: e.target.value })} />}
              </Field>
            )}
            {reminders && startTime && (
              <ReminderField moment="start" value={draft.remindStart} onChange={(remindStart) => write({ remindStart })} fallback={settings.beforeStart} error={errors.remindStart} />
            )}
            {/* Said once: beside the end time, or with the deadline when there's no start time. */}
            {!reminders && startTime && <RemindersNeedAccount className="pt-[31px]" />}
          </div>
          {deadlineOpen ? (
            <div className="flex flex-col gap-2 border-t border-ink-line-soft pt-4">
              <div className="grid grid-cols-2 gap-3">
                <Field label="Deadline" help="The latest it can be done." error={errors.dueDate}>
                  {(a) => <DateField {...a} value={dueDate} onChange={(day) => setDraft(withDueDate(draft, day))} />}
                </Field>
                {dueDate ? (
                  <Field label="Deadline time" help="Optional. Without one: the end of that day." error={errors.dueTime}>
                    {(a) => <TimeField {...a} value={dueTime} onChange={(time) => write({ dueTime: time })} />}
                  </Field>
                ) : (
                  <span />
                )}
                {reminders && dueTime && (
                  <ReminderField
                    moment="deadline"
                    label="Deadline reminder"
                    value={draft.remindDue}
                    onChange={(remindDue) => write({ remindDue })}
                    fallback={settings.beforeDue}
                    error={errors.remindDue}
                  />
                )}
                {!reminders && dueTime && !startTime && <RemindersNeedAccount className="col-span-2" />}
              </div>
              <Button
                variant="ghost"
                size="sm"
                className="-ml-3 self-start"
                onClick={() => {
                  setDeadlineOpen(false);
                  setDraft(withDueDate(draft, ""));
                }}
              >
                <CloseIcon size={10} />
                Remove deadline
              </Button>
            </div>
          ) : (
            <Button variant="ghost" size="sm" className="-ml-3 self-start" onClick={() => setDeadlineOpen(true)}>
              <PlusIcon />
              Add a deadline
            </Button>
          )}

          {protocolOpen ? (
            <Field label="Protocol" help="Its steps show when you open the task.">
              {() => <ProtocolPicker value={draft.protocolId} onChange={(protocolId) => write({ protocolId })} />}
            </Field>
          ) : (
            <Button variant="ghost" size="sm" className="-mt-2 -ml-3 self-start" onClick={() => setProtocolOpen(true)}>
              <PlusIcon />
              Add a protocol
            </Button>
          )}

          {summary && (
            <div aria-live="polite" className="flex flex-col gap-1 rounded-card bg-ink-well px-3 py-2.5">
              <span className="font-ui text-[12px] leading-[18px] text-fg-secondary">{summary.text}</span>
              {summary.warnings.map((w) => (
                <span key={w} className="font-ui text-[12px] leading-[18px] text-error">
                  {w}
                </span>
              ))}
            </div>
          )}
          {errors.form && <p className="m-0 font-ui text-[12px] text-danger">{errors.form}</p>}
          <DialogActions className="justify-between">
            {task ? (
              <Button variant="danger" onClick={() => void remove()}>
                <TrashIcon />
                Delete
              </Button>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <Button variant="ghost" onClick={() => p.onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary">
                {task ? "Save" : "Add task"}
              </Button>
            </div>
          </DialogActions>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ── Move task ────────────────────────────────────────────────────── */

export function MoveTaskDialog({ task, ...p }: OpenProps & { task: Task }) {
  const repos = useRepos();
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const onlyDue = task.startDate === undefined && task.dueDate !== undefined;

  useEffect(() => {
    if (!p.open) return;
    setDate((onlyDue ? task.dueDate : task.startDate) ?? todayOf(currentClock()));
    setTime((onlyDue ? task.dueTime : task.startTime) ?? "");
  }, [p.open, task, onlyDue]);

  return (
    <Dialog open={p.open} onOpenChange={p.onOpenChange}>
      <DialogContent
        title={`Move “${task.title}”`}
        description={onlyDue ? "Pick a new deadline, and a time if it has one." : "Pick a new day, and a time if it has one. A deadline moves along."}
        width={420}
      >
        <form
          className="flex flex-col gap-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const moved = await act(repos.tasks.move(task, scheduleForMove(task, date, time || undefined)));
            if (!moved) return;
            p.onOpenChange(false);
            toast(`Moved to ${format(parseISO(date), "EEE d MMM")}${time ? ` ${time}` : ""}.`);
          }}
        >
          <div className="grid grid-cols-2 gap-3">
            <Field label="Day">{(a) => <DateField {...a} required value={date} onChange={setDate} />}</Field>
            <Field label="Time (optional)">{(a) => <TimeField {...a} value={time} onChange={setTime} />}</Field>
          </div>
          <DialogActions>
            <Button variant="ghost" onClick={() => p.onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary">
              Move
            </Button>
          </DialogActions>
        </form>
      </DialogContent>
    </Dialog>
  );
}
