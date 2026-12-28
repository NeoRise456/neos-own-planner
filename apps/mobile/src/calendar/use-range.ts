import { useMemo, useState } from "react";
import { expandRoutineTasks, type LocalDate, type Task } from "@planner/core";
import { useRoutineModel } from "@planner/app";
import { useData, useLive } from "@planner/data/react";

/**
 * Every task placed from `from` to `to`, live. On another range the last one's rows stay until the
 * new ones are read, and a routine task done there would look missed for an instant: `has` says
 * whether some days are read already.
 */
export function useRange(from: LocalDate, to: LocalDate): { tasks: Task[]; has: (first: LocalDate, last: LocalDate) => boolean; error?: Error } {
  const { repos } = useData();
  const oneOffs = useLive(repos ? repos.tasks.between(from, to) : null);
  const saved = useLive(repos ? repos.tasks.savedCopies(from, to) : null);
  const { routines, entries, isLoading } = useRoutineModel();

  /** What's on screen when the range changes is the old one's; each read gives a new object. */
  const [asked, setAsked] = useState<{ from: LocalDate; to: LocalDate; stale: [unknown, unknown] | null; before: [LocalDate, LocalDate] | null }>({ from, to, stale: null, before: null });
  const loading = oneOffs.isLoading || saved.isLoading || isLoading;
  const fresh = !loading && (!asked.stale || (oneOffs !== asked.stale[0] && saved !== asked.stale[1]));
  if (asked.from !== from || asked.to !== to) {
    setAsked({ from, to, stale: loading ? null : [oneOffs, saved], before: fresh ? [asked.from, asked.to] : null });
  }

  const tasks = useMemo(
    () => [...oneOffs.data, ...expandRoutineTasks({ routines, entries, saved: saved.data, from, to })],
    [oneOffs.data, saved.data, routines, entries, from, to],
  );
  const read = fresh ? [asked.from, asked.to] : asked.before;
  return { tasks, has: (first, last) => !!read && first >= read[0]! && last <= read[1]!, error: oneOffs.error ?? saved.error };
}
