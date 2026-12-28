/** `/entry-form?routineId=…[&id=…]`: an entry of a routine, new or being edited (`entry/entry-form.tsx`). */
import { type ReactNode, useState } from "react";
import { View } from "react-native";
import { useRoutineModel } from "@planner/app";
import { useLive, useRepos } from "@planner/data/react";
import { useLocalSearchParams } from "expo-router";
import { EntryForm } from "@/entry/entry-form";
import { goBack } from "@/lib/nav";
import { EmptyState, Loader } from "@/ui/bits";
import { Button } from "@/ui/button";
import { FormScreen } from "@/ui/form-screen";
import { useGone } from "@/ui/use-gone";

export default function EntryFormRoute() {
  const { routineId, id } = useLocalSearchParams<{ routineId?: string; id?: string }>();
  const repos = useRepos();
  const model = useRoutineModel();
  // The form opens with the entry's tags: without them, saving would take them off.
  const tags = useLive(repos.tags.all());
  const isLoading = model.isLoading || tags.isLoading;
  const error = model.error ?? tags.error;

  const routine = model.routines.find((r) => r.id === routineId);
  const entry = model.entries.find((e) => e.id === id && e.routineId === routineId && e.removedFrom === undefined);
  // As they were last seen: deleted while it's being written, the form stays with everything in it.
  const [last, setLast] = useState({ routine, entry });
  if ((routine && routine !== last.routine) || (entry && entry !== last.entry)) setLast({ routine: routine ?? last.routine, entry: entry ?? last.entry });
  const routineGone = useGone(!!routine, isLoading || !!error);
  const entryGone = useGone(!id || !!entry, isLoading || !!error);

  const seen = { routine: routine ?? last.routine, entry: entry ?? last.entry };
  if (seen.routine && (!id || seen.entry) && !tags.isLoading) {
    const gone = !routine && routineGone.gone ? "routine" : id && !entry && entryGone.gone ? "entry" : undefined;
    return <EntryForm routine={seen.routine} entry={seen.entry} gone={gone} known={tags.data} />;
  }

  const frame = (state: ReactNode) => (
    <FormScreen title={id ? "Edit entry" : "Add entry"} onClose={goBack}>
      {state}
    </FormScreen>
  );
  if (!error && !routineGone.gone && !entryGone.gone)
    return frame(
      <View style={{ paddingVertical: 48 }}>
        <Loader label="Loading the entry" />
      </View>,
    );
  const what = seen.routine ? "entry" : "routine";
  return frame(
    <EmptyState
      glyph={error ? "Db" : "Ro"}
      title={error ? `The ${what} couldn't be read` : routineGone.behind ? `This ${what} isn't here` : `This ${what} doesn't exist anymore`}
      body={
        error
          ? error.message
          : routineGone.behind
            ? "It was deleted, or it hasn't reached this phone yet. It shows here as soon as it does."
            : "It was deleted, here or on another device."
      }
    >
      <Button label="Close" onPress={goBack} />
    </EmptyState>,
  );
}
