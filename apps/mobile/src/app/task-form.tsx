/** The task form, new and edit (DESIGN.md "Task form"). What its fields do to each other and what they save is @planner/app's (`task-draft.ts`). */
import { type ReactNode, useCallback, useState } from "react";
import { BackHandler, StyleSheet, Text, View } from "react-native";
import { type LocalDate, type Tag, type Task, type TaskFields, formatDuration, todayOf, validateTask } from "@planner/core";
import {
  changedTags,
  currentClock,
  draftLength,
  draftSummary,
  type FormTag,
  hasAccount,
  readTaskDraft,
  type TaskDraft,
  type TaskDraftErrors,
  taskDraft,
  toTagRefs,
  useAccount,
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
  const { id } = useLocalSearchParams<{ id?: string }>();
  const tags = useLive(useRepos().tags.all());
  const frame = (state: ReactNode) => (
    <FormScreen title={id ? "Edit task" : "New task"} onClose={goBack}>
      {state}
    </FormScreen>
  );
  // The form opens with the task's tags: without them, saving would take them off.
  if (tags.error) return frame(<EmptyState glyph="Db" title="The tags couldn't be read" body={tags.error.message} />);
  if (tags.isLoading) return frame(<Loader label="Loading the form" />);
  if (id) return <RouteTask frame={frame}>{(task) => <TaskForm task={task} initial={task} known={tags.data} />}</RouteTask>;
  return <NewTask known={tags.data} />;
}

/** The day being looked at (a day gone by isn't one to plan on), and the tag Todo is filtered by, so the task shows there. */
function NewTask({ known }: { known: Tag[] }) {
  const { day } = useLocalSearchParams<{ day?: LocalDate }>();
  const tagFilter = useUi((s) => s.tagFilter);
  const today = todayOf(currentClock());
  return <TaskForm known={known} initial={{ startDate: day && day >= today ? day : undefined, tags: tagFilter ? [tagFilter] : [] }} />;
}

/** Keeps what it opened with: a change from another device doesn't take away what's being written, and only what's different is saved. */
function TaskForm({ task, initial, known }: { task?: Task; initial: Partial<TaskFields>; known: Tag[] }) {
  const repos = useRepos();
  const settings = useSettings();
  /** Reminders are sent by the server: without an account the fields are hidden (and keep what they had). */
  const reminders = hasAccount(useAccount());
  const [opened] = useState(() => ({
    draft: taskDraft(initial),
    tags: (initial.tags ?? []).map((id) => known.find((t) => t.id === id)).filter((t) => t !== undefined) as FormTag[],
  }));
  const [draft, setDraft] = useState(opened.draft);
  const [tags, setTags] = useState(opened.tags);
  /** Shown once asked for, or when the task has one. */
  const [deadlineOpen, setDeadlineOpen] = useState(initial.dueDate !== undefined);
  const [protocolOpen, setProtocolOpen] = useState(initial.protocolId !== undefined);
  const [errors, setErrors] = useState<TaskDraftErrors>({});
  const [saving, setSaving] = useState(false);
  const [leaving, setLeaving] = useState(false);

  /** What was wrong was about how it was: it's checked again on Save. */
  const change = (next: (d: TaskDraft) => TaskDraft) => {
    setDraft(next);
    setErrors({});
  };
  const write = (patch: Partial<TaskDraft>) => change((d) => ({ ...d, ...patch }));
  const changed = JSON.stringify([draft, tags]) !== JSON.stringify([opened.draft, opened.tags]);
  const length = draftLength(draft);
  const summary = draftSummary(draft);

  const close = useCallback(() => {
    if (changed) setLeaving(true);
    else goBack();
  }, [changed]);
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener("hardwareBackPress", () => {
        close();
        return true;
      });
      return () => sub.remove();
    }, [close]),
  );

  async function save() {
    const read = readTaskDraft(draft, task && { task, opened: opened.draft });
    if ("errors" in read) {
      setErrors(read.errors);
      // Its field may be out of sight.
      showMessage(Object.values(read.errors)[0]);
      return;
    }
    setErrors({});
    setSaving(true);
    // New tag names are created in the same write as the task: all or nothing.
    const saved = await act(
      task
        ? repos.tasks.edit(task, read.fields, changedTags(tags, opened.tags))
        : repos.tasks.create({ ...read.fields, title: draft.title, tags: [] }, toTagRefs(tags)),
    );
    setSaving(false);
    if (!saved) return;
    goBack();
    const warning = validateTask(saved).warnings[0];
    showMessage([task ? "Saved." : `Added “${saved.title}”.`, warning?.message].filter(Boolean).join(" "));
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
      {task && <DeleteTask task={task} />}

      {leaving && (
        <Picker label="Unsaved changes" onClosed={() => setLeaving(false)}>
          <Discard isNew={!task} />
        </Picker>
      )}
    </FormScreen>
  );
}

function DeleteTask({ task }: { task: Task }) {
  const actions = useTaskActions(task);
  return (
    <View style={styles.delete}>
      <Button
        variant="danger"
        icon={TrashIcon}
        label="Delete"
        onPress={async () => {
          if (await actions.remove()) closeAll();
        }}
      />
    </View>
  );
}

/** Leaving would lose what was written. */
function Discard({ isNew }: { isNew: boolean }) {
  const close = useSheetClose();
  return (
    <View style={styles.discard}>
      <Text style={text.body}>{isNew ? "Leave without adding this task?" : "Leave without saving your changes?"}</Text>
      <View style={styles.pair}>
        <Button grow variant="danger" label="Discard" onPress={() => close(goBack)} />
        <Button grow label="Keep editing" onPress={() => close()} />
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
