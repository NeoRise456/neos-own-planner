import { type ReactNode, useMemo, useState } from "react";
import { View } from "react-native";
import type { Routine, Task } from "@planner/core";
import { useRoutineModel } from "@planner/app";
import type { StoredEntry } from "@planner/data";
import { useLive, useRepos } from "@planner/data/react";
import { useLocalSearchParams } from "expo-router";
import { goBack } from "@/lib/nav";
import { EmptyState, Loader } from "@/ui/bits";
import { Button } from "@/ui/button";
import { useGone } from "@/ui/use-gone";

export interface OpenRoutine {
  routine: Routine;
  /** All of them, also the removed ones (its past counts them). */
  entries: StoredEntry[];
  /** Its touched tasks. */
  saved: Task[];
}

/**
 * The routine of a route, or why there's none: still loading, unreadable, or gone (deleted, here or
 * on another device). `children` draws it; `frame`, what goes around the rest. `keep`: a form stays
 * once it's gone, with what was written in it, and is told.
 */
export function RouteRoutine({
  children,
  frame,
  keep,
}: {
  children: (open: OpenRoutine, gone: boolean) => ReactNode;
  frame: (state: ReactNode, last?: Routine) => ReactNode;
  keep?: boolean;
}) {
  const { id = "" } = useLocalSearchParams<{ id?: string }>();
  const repos = useRepos();
  const model = useRoutineModel();
  const saved = useLive(repos.tasks.copiesOfRoutine(id));
  const isLoading = model.isLoading || saved.isLoading;
  const error = model.error ?? saved.error;
  const found = isLoading || error ? undefined : model.routines.find((r) => r.id === id);
  const now = useMemo<OpenRoutine | undefined>(
    () => found && { routine: found, entries: model.entries.filter((e) => e.routineId === id), saved: saved.data },
    [found, model.entries, saved.data, id],
  );
  const [last, setLast] = useState(now);
  if (now && now !== last) setLast(now);
  const { gone, behind } = useGone(!!now, isLoading || !!error);

  const open = now ?? ((gone || error) && !keep ? undefined : last);
  if (open) return children(open, !now && gone);
  if (!gone && !error)
    return frame(
      <View style={{ paddingVertical: 48 }}>
        <Loader label="Loading the routine" />
      </View>,
    );
  return frame(
    <EmptyState
      glyph={error ? "Db" : "Ro"}
      title={error ? "The routine couldn't be read" : behind ? "This routine isn't here" : "This routine doesn't exist anymore"}
      body={
        error
          ? error.message
          : behind
            ? "It was deleted, or it hasn't reached this phone yet. It shows here as soon as it does."
            : "It was deleted, here or on another device."
      }
    >
      <Button label="Close" onPress={goBack} />
    </EmptyState>,
    last?.routine,
  );
}
