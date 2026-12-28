/**
 * The reads screens share, on top of @planner/data's live queries + @planner/core.
 * Routine tasks are never all stored: `useRoutineTasks` produces them for a range of days
 * from the routines and entries (core `expandRoutineTasks`), with the saved (touched) ones
 * laid over the fresh ones.
 */
import { useMemo, useState } from "react";
import {
  type Clock,
  type Consistency,
  type LocalDate,
  type Protocol,
  type Routine,
  type Tag,
  type Task,
  type TodoDay,
  expandRoutineTasks,
  isDraft,
  maxDate,
  minDate,
  todoForDay,
} from "@planner/core";
import type { StoredEntry } from "@planner/data";
import { useData, useLive } from "@planner/data/react";
import { scoreKeeper } from "./routine-scores";
import type { Palette } from "./task-view";

const EMPTY: never[] = [];

/** Every routine and every entry, live. */
export function useRoutineModel(): { routines: Routine[]; entries: StoredEntry[]; isLoading: boolean; error?: Error } {
  const { repos } = useData();
  const r = useLive(repos ? repos.routines.all() : null);
  const e = useLive(repos ? repos.routines.entries() : null);
  return { routines: r.data, entries: e.data, isLoading: r.isLoading || e.isLoading, error: r.error ?? e.error };
}

/** The routine tasks placed on the days from `from` to `to` (fresh + saved), live. */
export function useRoutineTasks(from: LocalDate, to: LocalDate): { tasks: Task[]; isLoading: boolean } {
  const { repos } = useData();
  const { routines, entries, isLoading } = useRoutineModel();
  const saved = useLive(repos ? repos.tasks.savedCopies(from, to) : null);
  const tasks = useMemo(
    () => (routines.length ? expandRoutineTasks({ routines, entries, saved: saved.data, from, to }) : EMPTY),
    [routines, entries, saved.data, from, to],
  );
  return { tasks, isLoading: isLoading || saved.isLoading };
}

/**
 * The overall consistency of every published routine, by routine id (the same number as its own page), live.
 * `watching` false (its screen is covered): the last ones, without working anything out.
 */
export function useRoutineScores(routines: Routine[], entries: StoredEntry[], clock: Clock, watching = true): Map<string, Consistency> {
  const { repos } = useData();
  const published = useMemo(() => routines.filter((r) => !isDraft(r)), [routines]);
  const [from, to] = useMemo(
    () => (published.length ? [published.map((r) => r.startDate).reduce(minDate), published.map((r) => r.endDate).reduce(maxDate)] : [null, null]),
    [published],
  );
  const saved = useLive(repos && from && to ? repos.tasks.savedCopies(from, to) : null);
  const [keeper] = useState(scoreKeeper);
  return useMemo(() => (watching ? keeper.scores(published, entries, saved.data, clock) : keeper.last()), [keeper, published, entries, saved.data, clock, watching]);
}

/** A day of the Todo list: one-offs + routine tasks, live. */
export function useTodoDay(day: LocalDate, clock: Clock): { todo: TodoDay; tasks: Task[]; isLoading: boolean; error?: Error } {
  const { repos } = useData();
  const oneOffs = useLive(repos ? repos.tasks.aroundDay(day) : null);
  const copies = useRoutineTasks(day, day);
  const tasks = useMemo(() => [...oneOffs.data, ...copies.tasks], [oneOffs.data, copies.tasks]);
  const todo = useMemo(() => todoForDay(tasks, day, clock), [tasks, day, clock]);
  return { todo, tasks, isLoading: oneOffs.isLoading || copies.isLoading, error: oneOffs.error };
}

/** All tags by id, live. */
export function useTagMap(): Map<string, Tag> {
  const { repos } = useData();
  const { data } = useLive(repos ? repos.tags.all() : null);
  return useMemo(() => new Map(data.map((t) => [t.id, t])), [data]);
}

/** All protocols by id, live. */
export function useProtocolMap(): Map<string, Protocol> {
  const { repos } = useData();
  const { data } = useLive(repos ? repos.protocols.all() : null);
  return useMemo(() => new Map(data.map((p) => [p.id, p])), [data]);
}

/** What colors a task: its routine's color, else its first tag's (task-view `toneOf`). */
export function usePalette(): Palette {
  const tags = useTagMap();
  const { routines, entries } = useRoutineModel();
  return useMemo(() => {
    const byId = new Map(routines.map((r) => [r.id, r]));
    const routineOf = new Map<string, Routine>();
    for (const e of entries) {
      const r = byId.get(e.routineId);
      if (r) routineOf.set(e.id, r);
    }
    return { tags, routineOf, entries: new Map(entries.map((e) => [e.id, e])) };
  }, [tags, routines, entries]);
}
