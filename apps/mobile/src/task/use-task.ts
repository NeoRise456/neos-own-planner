import { useLocalSearchParams } from "expo-router";
import { type LocalDate, type Task, todayOf } from "@planner/core";
import { currentClock, useRoutineTasks } from "@planner/app";
import { useData, useLive } from "@planner/data/react";

/**
 * A task by id, live. A routine task nobody touched isn't stored: `day` produces it.
 * `task` is undefined while loading, and when it's gone (deleted here or on another device).
 */
export function useTask(id: string, day: LocalDate): { task: Task | undefined; isLoading: boolean; error?: Error } {
  const { repos } = useData();
  const stored = useLive(repos ? repos.tasks.byId(id) : null);
  const fresh = useRoutineTasks(day, day);
  return { task: stored.data[0] ?? fresh.tasks.find((t) => t.id === id), isLoading: stored.isLoading || fresh.isLoading, error: stored.error };
}

/** The task of a route opened with `nav` (`id` and `day` in its address). */
export function useRouteTask() {
  const { id = "", day } = useLocalSearchParams<{ id?: string; day?: string }>();
  const onDay = day ?? todayOf(currentClock());
  return { ...useTask(id, onDay), day: onDay };
}
