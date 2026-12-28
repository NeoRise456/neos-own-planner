/** `mode` "dates": when it starts and ends. "duplicate": the copy that starts it again, with its own dates (the desktop's `DatesDialog` and `DuplicateDialog`). */
import { useState } from "react";
import { StyleSheet, Text } from "react-native";
import { isDraft, todayOf } from "@planner/core";
import { currentClock, datesForm, datesSaved, datesToSave, earliestEnd, restartDates, type RoutineDates, type RoutineErrors, routineErrors } from "@planner/app";
import { useRepos } from "@planner/data/react";
import { useLocalSearchParams } from "expo-router";
import { act } from "@/lib/act";
import { goBack, nav } from "@/lib/nav";
import { PeriodFields } from "@/routine/period-fields";
import { type OpenRoutine, RouteRoutine } from "@/routine/route-routine";
import { SaveBar } from "@/routine/save-bar";
import { color, text } from "@/theme";
import { Input } from "@/ui/field";
import { FormScreen } from "@/ui/form-screen";
import { CopyIcon } from "@/ui/icons";
import { useLeaveForm } from "@/ui/leave-form";
import { showMessage } from "@/ui/snackbar";

type FormProps = OpenRoutine & { gone: boolean };

export default function RoutineDatesRoute() {
  const { mode } = useLocalSearchParams<{ mode?: string }>();
  const Form = mode === "duplicate" ? DuplicateForm : DatesForm;
  return (
    <RouteRoutine
      keep
      frame={(state) => (
        <FormScreen title={mode === "duplicate" ? "Duplicate" : "Change dates"} onClose={goBack}>
          {state}
        </FormScreen>
      )}
    >
      {(open, gone) => <Form {...open} gone={gone} />}
    </RouteRoutine>
  );
}

const differ = (a: unknown, b: unknown) => JSON.stringify(a) !== JSON.stringify(b);

function DatesForm({ routine, saved, gone }: FormProps) {
  const repos = useRepos();
  const [opened] = useState<RoutineDates>({ startDate: routine.startDate, endDate: routine.endDate });
  const [dates, setDates] = useState(opened);
  const [errors, setErrors] = useState<RoutineErrors>({});
  const [saving, setSaving] = useState(false);
  const { close, asking } = useLeaveForm(differ(dates, opened), "Leave without changing the dates?");
  const { title, description } = datesForm(routine);
  const earliest = earliestEnd(routine, dates.startDate, saved);

  async function save() {
    const wrong = routineErrors({ title: routine.title, ...dates });
    if (wrong) return setErrors(wrong);
    setSaving(true);
    if (await act(repos.routines.edit(routine.id, datesToSave(routine, dates)), (now) => showMessage(datesSaved(now)))) goBack();
    else setSaving(false);
  }

  return (
    <FormScreen title={title} onClose={close} actions={<SaveBar label="Change" gone={gone} saving={saving} onPress={() => void save()} />}>
      <Text style={text.body}>{routine.title}</Text>
      <Text style={[text.meta, styles.what]}>{description}</Text>
      <PeriodFields
        start={isDraft(routine)}
        dates={dates}
        min={earliest.day}
        endHelp={earliest.why}
        errors={errors}
        onChange={(next) => {
          setDates(next);
          setErrors({});
        }}
      />
      {asking}
    </FormScreen>
  );
}

function DuplicateForm({ routine, gone }: FormProps) {
  const repos = useRepos();
  const [opened] = useState(() => ({ title: routine.title, dates: restartDates(routine, todayOf(currentClock())) }));
  const [title, setTitle] = useState(opened.title);
  const [dates, setDates] = useState(opened.dates);
  const [errors, setErrors] = useState<RoutineErrors>({});
  const [saving, setSaving] = useState(false);
  const { close, asking } = useLeaveForm(differ({ title, dates }, opened), "Leave without duplicating it?");

  async function save() {
    const wrong = routineErrors({ title, ...dates });
    if (wrong) return setErrors(wrong);
    setSaving(true);
    const copy = await act(repos.routines.duplicate(routine.id, { title, ...dates }), "Duplicated as a draft. Check it, then publish.");
    if (copy) nav.madeRoutine(copy.id);
    else setSaving(false);
  }

  return (
    <FormScreen title={`Duplicate “${opened.title}”`} onClose={close} actions={<SaveBar label="Duplicate" icon={CopyIcon} gone={gone} saving={saving} onPress={() => void save()} />}>
      <Text style={[text.meta, styles.what]}>
        The copy is a new draft with the same entries (as they are now) and new dates. Adjust it, then publish. Each period keeps its own history.
      </Text>
      <Input
        title
        label="Title"
        error={errors.title}
        value={title}
        onChangeText={(next) => {
          setTitle(next);
          setErrors({});
        }}
        returnKeyType="done"
      />
      <PeriodFields
        start
        dates={dates}
        min={dates.startDate}
        errors={errors}
        onChange={(next) => {
          setDates(next);
          setErrors({});
        }}
      />
      {asking}
    </FormScreen>
  );
}

const styles = StyleSheet.create({ what: { color: color.label, lineHeight: 18 } });
