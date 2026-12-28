/** The task form, new and edit (DESIGN.md "Task form"). What its fields do to each other and what they save is @planner/app's (`task-draft.ts`). */
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { BackHandler, StyleSheet, Text, View } from "react-native";
import { type LocalDate, type LocalTime, type Tag, type Task, type TaskFields, formatDuration, todayOf, validateTask } from "@planner/core";
import {
  changedTags,
  currentClock,
  draftLength,
  draftSummary,
  type FormTag,
  hasAccount,
  readTaskDraft,
  stillThere,
  type TaskDraft,
  type TaskDraftErrors,
  taskDraft,
  toTagRefs,
  useAccount,
  useDraftKeeper,
  useSettings,
  withDueDate,
  withStartDate,
  withStartTime,
} from "@planner/app";
import { useLive, useRepos } from "@planner/data/react";
import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { act } from "@/lib/act";
import { closeAll, goBack } from "@/lib/nav";
import { useUi } from "@/stores/ui";
import { type KeptForm, TASK_FORM } from "@/task/kept-form";
import { ProtocolField } from "@/task/protocol-field";
import { ReminderField, RemindersNeedAccount } from "@/task/reminder-field";
import { TagBox } from "@/task/tag-box";
import { RouteTask } from "@/task/task-state";
import { useTaskActions } from "@/task/use-task-actions";
import { color, radius, text } from "@/theme";
import { EmptyState, Loader } from "@/ui/bits";
import { Button } from "@/ui/button";
import { DateField } from "@/ui/date-field";
import { Field, Input } from "@/ui/field";
import { FormScreen } from "@/ui/form-screen";
import { CloseIcon, PlusIcon, TrashIcon } from "@/ui/icons";
import { Picker, useSheetClose } from "@/ui/sheet";
import { showMessage } from "@/ui/snackbar";
import { TimeField } from "@/ui/time-field";

export default function TaskFormRoute() {
  const { id, draft } = useLocalSearchParams<{ id?: string; draft?: string }>();
  const repos = useRepos();
  const tags = useLive(repos.tags.all());
  /** What was being written when the app closed; undefined while it's read. */
  const [kept, setKept] = useState<KeptForm | null | undefined>(draft ? undefined : null);
  useEffect(() => {
    if (draft) void act(repos.drafts.get<KeptForm>(TASK_FORM)).then((found) => setKept(found ?? null));
  }, [draft, repos]);
  const frame = (state: ReactNode) => (
    <FormScreen title={id ? "Edit task" : "New task"} onClose={goBack}>
      {state}
    </FormScreen>
  );
  // The form opens with the task's tags: without them, saving would take them off.
  if (tags.error) return frame(<EmptyState glyph="Db" title="The tags couldn't be read" body={tags.error.message} />);
  if (tags.isLoading || kept === undefined) return frame(<Loader label="Loading the form" />);
  if (!id) return <NewTask known={tags.data} kept={kept} />;
  return (
    <RouteTask
      frame={frame}
      // Deleted while it's being written: the form stays with everything in it, and can be added as a new task.
      whenGone={(last) => (last || kept) && <TaskForm gone task={last} initial={last ?? {}} known={tags.data} kept={kept} />}
    >
      {(task) => <TaskForm task={task} initial={task} known={tags.data} kept={kept} />}
    </RouteTask>
  );
}

/** Opened with the title typed in quick-add, if any. The day being looked at (a day gone by isn't one to plan on), and the tag Todo is filtered by, so the task shows there. */
function NewTask({ known, kept }: { known: Tag[]; kept: KeptForm | null }) {
  const { day, title, startTime, duration, tag } = useLocalSearchParams<{ day?: LocalDate; title?: string; startTime?: LocalTime; duration?: string; tag?: string }>();
  const todoTag = useUi((s) => s.tagFilter);
  const today = todayOf(currentClock());
  // An hour touched on the calendar counts as it is, also on a day gone by.
  const startDate = day && (startTime || day >= today) ? day : undefined;
  const chosen = tag ?? todoTag;
  return <TaskForm known={known} kept={kept} title={title} initial={{ startDate, startTime: startDate && startTime, duration: startTime && duration ? Number(duration) : undefined, tags: chosen ? [chosen] : [] }} />;
}

/** Keeps what it opened with: a change from another device doesn't take away what's being written, and only what's different is saved. */
function TaskForm({
  task,
  gone = false,
  initial,
  title: typed,
  known,
  kept,
}: {
  task?: Task;
  /** The task was deleted meanwhile. */
  gone?: boolean;
  initial: Partial<TaskFields>;
  /** Already typed somewhere else: it counts as written here. */
  title?: string;
  known: Tag[];
  kept: KeptForm | null;
}) {
  const repos = useRepos();
  const settings = useSettings();
  /** Reminders are sent by the server: without an account the fields are hidden (and keep what they had). */
  const reminders = hasAccount(useAccount());
  const { day } = useLocalSearchParams<{ day?: LocalDate }>();
  const [opened] = useState(
    () =>
      kept?.opened ?? {
        draft: taskDraft(initial),
        tags: (initial.tags ?? []).map((id) => known.find((t) => t.id === id)).filter((t) => t !== undefined) as FormTag[],
      },
  );
  const [draft, setDraft] = useState<TaskDraft>(kept?.draft ?? { ...opened.draft, title: typed ?? opened.draft.title });
  const [tags, setTags] = useState(kept?.tags ?? opened.tags);
  /** Shown once asked for, or when the task has one. */
  const [deadlineOpen, setDeadlineOpen] = useState(!!draft.dueDate);
  const [protocolOpen, setProtocolOpen] = useState(!!draft.protocolId);
  const [errors, setErrors] = useState<TaskDraftErrors>({});
  /** Stays on once it's saved: a tap while the screen leaves doesn't save it again. */
  const [saving, setSaving] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [offering, setOffering] = useState(false);

  /** What was wrong was about how it was: it's checked again on Save. */
  const change = (next: (d: TaskDraft) => TaskDraft) => {
    setDraft(next);
    setErrors({});
  };
  const write = (patch: Partial<TaskDraft>) => change((d) => ({ ...d, ...patch }));
  const changed = JSON.stringify([draft, tags]) !== JSON.stringify([opened.draft, opened.tags]);

  // Written down as it changes, in case the system closes the app. A form nobody wrote in doesn't touch what's there.
  const keeper = useDraftKeeper<KeptForm>(TASK_FORM);
  const wrote = useRef(false);
  useEffect(() => {
    if (saving) return;
    if (changed) void keeper.keep({ id: task?.id, day, draft, tags, opened });
    else if (wrote.current) void keeper.drop();
    wrote.current = changed;
  }, [keeper, changed, saving, task?.id, day, draft, tags, opened]);
  const discard = () => {
    void keeper.drop();
    leave();
  };

  const length = draftLength(draft);
  const summary = draftSummary(draft);

  /** A deleted task's panel is still under its form, with nothing to show. */
  const leave = gone ? closeAll : goBack;
  const close = useCallback(() => {
    if (changed) setLeaving(true);
    else leave();
  }, [changed, leave]);
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener("hardwareBackPress", () => {
        close();
        return true;
      });
      return () => sub.remove();
    }, [close]),
  );

  async function save(asNew = !task) {
    const read = readTaskDraft(draft, task && !gone ? { task, opened: opened.draft } : undefined);
    if ("errors" in read) {
      setErrors(read.errors);
      // Its field may be out of sight.
      showMessage(Object.values(read.errors)[0]);
      return;
    }
    setErrors({});
    if (gone && !asNew) return setOffering(true);
    setSaving(true);
    const now = stillThere(known, tags);
    // New tag names are created in the same write as the task: all or nothing.
    const saved = await act(
      task && !asNew
        ? repos.tasks.edit(task, read.fields, changedTags(now, stillThere(known, opened.tags)))
        : repos.tasks.create({ ...read.fields, title: draft.title, tags: [] }, toTagRefs(now)),
    );
    if (!saved) return setSaving(false);
    void keeper.drop();
    leave();
    const warning = validateTask(saved).warnings[0];
    showMessage([task && !asNew ? "Saved." : `Added “${saved.title}”.`, warning?.message].filter(Boolean).join(" "));
  }

  return (
    <FormScreen
      title={task ? "Edit task" : "New task"}
      onClose={close}
      actions={<Button grow label={task ? "Save" : "Add task"} variant="primary" disabled={saving} onPress={() => void save()} />}
    >
      <Input title label="Title" error={errors.title} value={draft.title} onChangeText={(title) => write({ title })} autoFocus={!task} returnKeyType="done" />
      <Input multiline label="Notes" value={draft.notes} onChangeText={(notes) => write({ notes })} />
      <Field label="Tags">
        <TagBox value={tags} onChange={setTags} known={known} />
      </Field>

      {/* Fields show up as they become relevant: a start time once there's a day, an end once there's a time. */}
      <DateField
        label="Day"
        help={draft.startDate ? undefined : "Optional. Without a day it's an anytime task."}
        error={errors.startDate}
        value={draft.startDate}
        onChange={(day) => change((d) => withStartDate(d, day))}
      />
      <View style={styles.pair}>
        {!!draft.startDate && (
          <View style={styles.half}>
            <TimeField label="Start time" error={errors.startTime} value={draft.startTime} onChange={(time) => change((d) => withStartTime(d, time))} />
          </View>
        )}
        <View style={styles.half}>
          {draft.startTime ? (
            <TimeField
              label="End time"
              placeholder="No end"
              help={length !== null ? `Length ${formatDuration(length)}` : "Optional: how long it takes"}
              error={errors.endTime ?? errors.duration}
              value={draft.endTime}
              onChange={(endTime) => write({ endTime })}
            />
          ) : (
            <Input
              label="Duration"
              placeholder="—"
              help="Planned time, e.g. 20m, 1h 30m"
              error={errors.duration}
              value={draft.duration}
              onChangeText={(duration) => write({ duration })}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="done"
            />
          )}
        </View>
      </View>
      {!!draft.startTime &&
        (reminders ? (
          <ReminderField moment="start" value={draft.remindStart} onChange={(remindStart) => write({ remindStart })} fallback={settings.beforeStart} error={errors.remindStart} />
        ) : (
          <RemindersNeedAccount />
        ))}

      {deadlineOpen ? (
        <View style={styles.deadline}>
          <DateField label="Deadline" help="The latest it can be done." error={errors.dueDate} value={draft.dueDate} onChange={(day) => change((d) => withDueDate(d, day))} />
          {!!draft.dueDate && (
            <TimeField
              label="Deadline time"
              help="Optional. Without one: the end of that day."
              error={errors.dueTime}
              value={draft.dueTime}
              onChange={(dueTime) => write({ dueTime })}
            />
          )}
          {!!draft.dueTime &&
            (reminders ? (
              <ReminderField
                moment="deadline"
                label="Deadline reminder"
                value={draft.remindDue}
                onChange={(remindDue) => write({ remindDue })}
                fallback={settings.beforeDue}
                error={errors.remindDue}
              />
            ) : (
              !draft.startTime && <RemindersNeedAccount />
            ))}
          <View style={styles.more}>
            <Button
              variant="ghost"
              icon={CloseIcon}
              label="Remove deadline"
              onPress={() => {
                setDeadlineOpen(false);
                change((d) => withDueDate(d, ""));
              }}
            />
          </View>
        </View>
      ) : (
        <View style={styles.more}>
          <Button variant="ghost" icon={PlusIcon} label="Add a deadline" onPress={() => setDeadlineOpen(true)} />
        </View>
      )}

      {protocolOpen ? (
        <ProtocolField label="Protocol" help="Its steps show when you open the task." value={draft.protocolId} onChange={(protocolId) => write({ protocolId })} />
      ) : (
        <View style={styles.more}>
          <Button variant="ghost" icon={PlusIcon} label="Add a protocol" onPress={() => setProtocolOpen(true)} />
        </View>
      )}

      {summary && (
        <View style={styles.summary} accessibilityLiveRegion="polite">
          <Text style={text.meta}>{summary.text}</Text>
          {summary.warnings.map((w) => (
            <Text key={w} style={[text.meta, { color: color.error }]}>
              {w}
            </Text>
          ))}
        </View>
      )}
      {!!errors.form && <Text style={[text.meta, { color: color.danger }]}>{errors.form}</Text>}
      {task && !gone && <DeleteTask task={task} onDeleted={() => void keeper.drop()} />}

      {leaving && (
        <Picker label="Unsaved changes" onClosed={() => setLeaving(false)}>
          <Discard isNew={!task} onDiscard={discard} />
        </Picker>
      )}
      {offering && (
        <Picker label="This task was deleted" onClosed={() => setOffering(false)}>
          <AddAgain onAdd={() => void save(true)} />
        </Picker>
      )}
    </FormScreen>
  );
}

function DeleteTask({ task, onDeleted }: { task: Task; onDeleted: () => void }) {
  const actions = useTaskActions(task);
  return (
    <View style={styles.delete}>
      <Button
        variant="danger"
        icon={TrashIcon}
        label="Delete"
        onPress={async () => {
          if (!(await actions.remove())) return;
          onDeleted();
          closeAll();
        }}
      />
    </View>
  );
}

/** Leaving would lose what was written. */
function Discard({ isNew, onDiscard }: { isNew: boolean; onDiscard: () => void }) {
  const close = useSheetClose();
  return (
    <View style={styles.discard}>
      <Text style={text.body}>{isNew ? "Leave without adding this task?" : "Leave without saving your changes?"}</Text>
      <View style={styles.pair}>
        <Button grow variant="danger" label="Discard" onPress={() => close(onDiscard)} />
        <Button grow label="Keep editing" onPress={() => close()} />
      </View>
    </View>
  );
}

/** Deleted, here or on another device, while it was being edited. */
function AddAgain({ onAdd }: { onAdd: () => void }) {
  const close = useSheetClose();
  return (
    <View style={styles.discard}>
      <Text style={text.body}>Add it as a new task, with what you wrote?</Text>
      <View style={styles.pair}>
        <Button grow label="Keep editing" onPress={() => close()} />
        <Button grow variant="primary" label="Add task" onPress={() => close(onAdd)} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  pair: { flexDirection: "row", gap: 12 },
  half: { flex: 1 },
  deadline: { gap: 20, paddingTop: 20, borderTopWidth: 1, borderTopColor: color.lineSoft },
  // A ghost button's words line up with the fields; the gaps around it are its own.
  more: { flexDirection: "row", marginLeft: -16, marginVertical: -10 },
  summary: { gap: 4, paddingHorizontal: 12, paddingVertical: 10, borderRadius: radius.card, backgroundColor: color.well },
  delete: { flexDirection: "row", marginTop: 8 },
  discard: { gap: 20 },
});
