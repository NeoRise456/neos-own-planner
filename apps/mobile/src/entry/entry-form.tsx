/** The form of a routine entry, new and edit. What its fields do to each other and what they save is @planner/app's (`entry-draft.ts`). */
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { isDraft, type Routine, type Tag, todayOf } from "@planner/core";
import {
  type EntryDraft,
  type EntryDraftWrong,
  entryDraft,
  entryFormNote,
  entryMoments,
  entryRemovedText,
  entrySavedText,
  entrySummary,
  type FormTag,
  hasAccount,
  readEntryDraft,
  removeEntryQuestion,
  stillThere,
  toTagRefs,
  useAccount,
  useClock,
  usePlanLock,
  useSettings,
} from "@planner/app";
import type { StoredEntry } from "@planner/data";
import { useRepos } from "@planner/data/react";
import { act, actOk } from "@/lib/act";
import { goBack } from "@/lib/nav";
import { SaveBar } from "@/routine/save-bar";
import { ProtocolField } from "@/task/protocol-field";
import { ReminderField, RemindersNeedAccount } from "@/task/reminder-field";
import { TagBox } from "@/task/tag-box";
import { color, radius, text } from "@/theme";
import { SectionHeader } from "@/ui/bits";
import { Button } from "@/ui/button";
import { Confirm } from "@/ui/confirm";
import { Field, Input } from "@/ui/field";
import { FormScreen } from "@/ui/form-screen";
import { TrashIcon } from "@/ui/icons";
import { useLeaveForm } from "@/ui/leave-form";
import { showMessage } from "@/ui/snackbar";
import { DayFields } from "./day-fields";
import { RuleFields } from "./rule-fields";

/** What stopped existing while the form was open. */
export type Gone = "routine" | "entry";

const ENTRY_GONE = "This entry was removed meanwhile. You can add it again, with what's written here.";

/** Keeps what it opened with: a change from another device doesn't take away what's being written. No `entry`: a new one. */
export function EntryForm({ routine, entry, gone, known }: { routine: Routine; entry?: StoredEntry; gone?: Gone; known: Tag[] }) {
  const repos = useRepos();
  const settings = useSettings();
  /** Reminders are sent by the server: without an account the fields are hidden (and keep what they had). */
  const reminders = hasAccount(useAccount());
  const locked = usePlanLock() !== null;
  const today = todayOf(useClock());
  const [opened] = useState(() => {
    const before = entry?.versions[entry.versions.length - 1];
    const tags: FormTag[] = (before?.tags ?? []).flatMap((id) => known.find((t) => t.id === id) ?? []);
    return { before, draft: entryDraft(before, today), tags };
  });
  const [draft, setDraft] = useState(opened.draft);
  const [tags, setTags] = useState(opened.tags);
  const [wrong, setWrong] = useState<EntryDraftWrong>({ errors: {} });
  /** Stays on once it's saved or removed: a tap while the screen leaves does nothing. */
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(false);

  /** Removing it here isn't news. */
  const removed = gone === "entry" && !saving;
  useEffect(() => {
    if (removed) showMessage(ENTRY_GONE);
  }, [removed]);
  const isNew = !entry || removed;

  const { errors } = wrong;
  /** What was wrong was about how it was: it's checked again on Save. */
  const change = (next: (d: EntryDraft) => EntryDraft) => {
    setDraft(next);
    setWrong({ errors: {} });
  };
  const write = (patch: Partial<EntryDraft>) => change((d) => ({ ...d, ...patch }));
  const changed = JSON.stringify([draft, tags]) !== JSON.stringify([opened.draft, opened.tags]);
  const moments = entryMoments(draft);
  const summary = entrySummary(draft, routine, today, opened.before);

  const { close, asking } = useLeaveForm(changed && !saving, isNew ? "Leave without adding this entry?" : "Leave without saving your changes?");

  async function save() {
    const read = readEntryDraft(draft, opened.before);
    if ("errors" in read) {
      setWrong(read);
      // Its field may be out of sight.
      showMessage(Object.values(read.errors)[0]);
      return;
    }
    setSaving(true);
    const refs = toTagRefs(stillThere(known, tags));
    const saved = await act(isNew ? repos.routines.addEntry(routine.id, read.blueprint, refs) : repos.routines.changeEntry(entry.id, read.blueprint, refs));
    if (!saved) return setSaving(false);
    goBack();
    showMessage(entrySavedText(routine, isNew));
  }

  async function remove(id: string) {
    setSaving(true);
    if (!(await actOk(repos.routines.removeEntry(id)))) return setSaving(false);
    goBack();
    showMessage(entryRemovedText(routine));
  }

  return (
    <FormScreen
      title={isNew ? "Add entry" : "Edit entry"}
      onClose={close}
      actions={<SaveBar label={isNew ? "Add entry" : "Save entry"} gone={gone === "routine"} saving={saving} onPress={() => void save()} />}
    >
      <Text style={[text.meta, styles.note]}>{entryFormNote(routine, isNew)}</Text>
      <Input title label="What" placeholder="Gym" error={errors.title} value={draft.title} onChangeText={(title) => write({ title })} autoFocus={!entry} returnKeyType="done" />

      <SectionHeader label="How often" bright />
      <RuleFields draft={draft} errors={errors} onChange={change} />

      <SectionHeader label="Each day gets" bright />
      <DayFields draft={draft} errors={errors} wrongSlot={wrong.slot} onChange={change} />
      {!reminders && (moments.start || moments.due) && <RemindersNeedAccount />}
      {reminders && moments.start && (
        <ReminderField moment="start" value={draft.remindStart} onChange={(remindStart) => write({ remindStart })} fallback={settings.beforeStart} error={errors.remindStart} />
      )}
      {reminders && moments.due && (
        <ReminderField
          moment="deadline"
          label="Deadline reminder"
          value={draft.remindDue}
          onChange={(remindDue) => write({ remindDue })}
          fallback={settings.beforeDue}
          error={errors.remindDue}
        />
      )}

      <View style={styles.extras}>
        <Field label="Tags">
          <TagBox value={tags} onChange={setTags} known={known} />
        </Field>
        <Input multiline label="Notes" value={draft.notes} onChangeText={(notes) => write({ notes })} />
        <ProtocolField label="Protocol" value={draft.protocolId} onChange={(protocolId) => write({ protocolId })} />
      </View>

      {(!!summary.next || summary.warnings.length > 0) && (
        <View style={styles.summary} accessibilityLiveRegion="polite">
          {!!summary.next && <Text style={[text.meta, styles.line]}>{summary.next}</Text>}
          {summary.warnings.map((w) => (
            <Text key={w} style={[text.meta, styles.line, { color: color.error }]}>
              {w}
            </Text>
          ))}
        </View>
      )}
      {!!errors.form && <Text style={[text.meta, { color: color.danger }]}>{errors.form}</Text>}
      {removed && <Text style={[text.meta, styles.line, { color: color.danger }]}>{ENTRY_GONE}</Text>}
      {entry && !gone && (
        <View style={styles.remove}>
          <Button variant="danger" icon={TrashIcon} label="Remove entry" disabled={saving || locked} onPress={() => setRemoving(true)} />
        </View>
      )}

      {asking}
      {removing && entry && (
        <Confirm
          {...removeEntryQuestion(draft.title)}
          {...(isDraft(routine) && { body: "Its routine is a draft, so there's no history to keep: it's deleted, and it can't be undone." })}
          confirm="Remove entry"
          onConfirm={() => void remove(entry.id)}
          onClosed={() => setRemoving(false)}
        />
      )}
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  note: { color: color.label, lineHeight: 18 },
  extras: { gap: 20, paddingTop: 20, borderTopWidth: 1, borderTopColor: color.lineSoft },
  summary: { gap: 4, paddingHorizontal: 12, paddingVertical: 10, borderRadius: radius.card, backgroundColor: color.well },
  line: { lineHeight: 18 },
  remove: { flexDirection: "row", marginTop: 8 },
});
