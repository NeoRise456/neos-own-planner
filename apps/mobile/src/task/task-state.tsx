import type { ReactNode } from "react";
import { useState } from "react";
import { View } from "react-native";
import type { Task } from "@planner/core";
import { EmptyState, Loader } from "@/ui/bits";
import { Button } from "@/ui/button";
import { useSheetClose } from "@/ui/sheet";
import { useGone } from "@/ui/use-gone";
import { useRouteTask } from "./use-task";

/**
 * The task of a sheet's route, or why there's none: still loading, unreadable, or gone (deleted,
 * here or on another device). `children` draws it. `frame`: what goes around the rest, for a route
 * that isn't a sheet. `whenGone`: what to draw instead of saying it's gone, given the task as it was
 * last seen (undefined = never); nothing = say it.
 */
export function RouteTask({
  children,
  frame = (state) => state,
  whenGone,
}: {
  children: (task: Task, day: string) => ReactNode;
  frame?: (state: ReactNode) => ReactNode;
  whenGone?: (last: Task | undefined) => ReactNode;
}) {
  const { task: now, day, isLoading, error } = useRouteTask();
  const close = useSheetClose();
  const [last, setLast] = useState(now);
  if (now && now !== last) setLast(now);
  // A reminder can come before its task does.
  const { gone, behind } = useGone(!!now, isLoading);

  const task = now ?? (gone ? undefined : last);
  if (task) return children(task, day);
  if (!gone) {
    return frame(
      <View style={{ paddingVertical: 48 }}>
        <Loader label="Loading the task" />
      </View>,
    );
  }
  const instead = !error && whenGone?.(last);
  if (instead) return instead;
  return frame(
    <EmptyState
      glyph={error ? "Db" : "--"}
      title={error ? "The task couldn't be read" : behind ? "This task isn't here" : "This task no longer exists"}
      body={
        error
          ? error.message
          : behind
            ? "It was deleted, or it hasn't reached this phone yet. It shows here as soon as it does."
            : "It was deleted, here or on another device, or its routine changed."
      }
    >
      <Button label="Close" onPress={() => close()} />
    </EmptyState>,
  );
}
