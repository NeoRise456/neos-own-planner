/** A routine's title, purpose and color; for a new one, also its dates (the desktop's `NewRoutineDialog` and `EditRoutineDialog`). */
import { useState } from "react";
import { StyleSheet, Text } from "react-native";
import { type Routine, todayOf } from "@planner/core";
import { changedWords, currentClock, NEW_ROUTINE, newRoutineDates, type RoutineErrors, routineErrors, routineWords, type RoutineWords } from "@planner/app";
import { useRepos } from "@planner/data/react";
import { useLocalSearchParams } from "expo-router";
import { act } from "@/lib/act";
import { goBack, nav } from "@/lib/nav";
import { PeriodFields } from "@/routine/period-fields";
import { RouteRoutine } from "@/routine/route-routine";
import { SaveBar } from "@/routine/save-bar";
import { color, text } from "@/theme";
import { Input } from "@/ui/field";
import { FormScreen } from "@/ui/form-screen";
import { useLeaveForm } from "@/ui/leave-form";
import { showMessage } from "@/ui/snackbar";
import { ToneField } from "@/ui/tone-field";

export default function RoutineFormRoute() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  if (!id) return <RoutineForm />;
  return (
    <RouteRoutine
      keep
      frame={(state) => (
        <FormScreen title="Edit routine" onClose={goBack}>
          {state}
        </FormScreen>
      )}
    >
      {({ routine }, gone) => <RoutineForm routine={routine} gone={gone} />}
    </RouteRoutine>
  );
}

/** Keeps what it opened with: a change from another device doesn't take away what's being written. */
function RoutineForm({ routine, gone }: { routine?: Routine; gone?: boolean }) {
  const repos = useRepos();
  const [opened] = useState(() => ({ words: routine ? routineWords(routine) : NEW_ROUTINE, dates: newRoutineDates(todayOf(currentClock())) }));
  const [words, setWords] = useState(opened.words);
  const [dates, setDates] = useState(opened.dates);
  const [errors, setErrors] = useState<RoutineErrors>({});
  /** Stays on once it's saved: a tap while the screen leaves doesn't save it again. */
  const [saving, setSaving] = useState(false);
  const changed = JSON.stringify([words, dates]) !== JSON.stringify([opened.words, opened.dates]);
  const { close, asking } = useLeaveForm(changed, routine ? "Leave without saving your changes?" : "Leave without creating this routine?");
  const write = (patch: Partial<RoutineWords>) => {
    setWords((w) => ({ ...w, ...patch }));
    setErrors({});
  };

  async function save() {
    const fields = { ...words, ...(routine ? { startDate: routine.startDate, endDate: routine.endDate } : dates) };
    const wrong = routineErrors(fields);
    if (wrong) {
      setErrors(wrong);
      // Its field may be out of sight.
      return showMessage(Object.values(wrong)[0]!);
    }
    setSaving(true);
    if (routine) {
      if (await act(repos.routines.edit(routine.id, changedWords(opened.words, words)), "Saved.")) return goBack();
    } else {
      const made = await act(repos.routines.create(fields), "Draft created. Add entries, then publish it.");
      if (made) return nav.madeRoutine(made.id);
    }
    setSaving(false);
  }

  return (
    <FormScreen
      title={routine ? "Edit routine" : "New routine"}
      onClose={close}
      actions={<SaveBar label={routine ? "Save" : "Create draft"} gone={gone} saving={saving} onPress={() => void save()} />}
    >
      {!routine && <Text style={[text.meta, styles.what]}>It starts as a draft: nothing shows in Todo or Calendar until you publish it. Every routine ends.</Text>}
      <Input
        title
        label="Title"
        placeholder={routine ? undefined : "Exercise plan"}
        error={errors.title}
        value={words.title}
        onChangeText={(title) => write({ title })}
        autoFocus={!routine}
        returnKeyType="done"
      />
      {/* One line of text, however long: Enter closes the keyboard. */}
      <Input
        multiline
        submitBehavior="blurAndSubmit"
        returnKeyType="done"
        label="Purpose"
        help={routine ? undefined : "Just text: the why."}
        placeholder={routine ? undefined : "Get stronger and have more energy"}
        value={words.purpose}
        onChangeText={(purpose) => write({ purpose: purpose.replace(/\s*\n\s*/g, " ") })}
      />
      {!routine && (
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
      )}
      <ToneField label="Color" value={words.color} onChange={(color) => write({ color })} />
      {asking}
    </FormScreen>
  );
}

const styles = StyleSheet.create({ what: { color: color.label, lineHeight: 18 } });
