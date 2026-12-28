/**
 * The consistency of many routines at once. Each one goes through its whole period, so a list of
 * them only works out again the ones something changed in: a phone does this on every tick.
 */
import { type Clock, type Consistency, type Routine, type RoutineEntry, type Task, routineConsistency, todayOf } from "@planner/core";

interface Kept {
  routine: Routine;
  entries: RoutineEntry[];
  saved: Task[];
  /** The minute it was worked out at; null = time changes nothing in it anymore. */
  at: string | null;
  score: Consistency;
}

const same = (a: readonly unknown[], b: readonly unknown[]) => a.length === b.length && a.every((x, i) => x === b[i]);

/** Over, and none of its tasks was moved to a day that hasn't gone by. */
const settled = (routine: Routine, saved: Task[], now: Clock) => {
  const today = todayOf(now);
  return routine.endDate < today && !saved.some((t) => (t.startDate ?? "") >= today || (t.dueDate ?? "") >= today);
};

function group<T>(items: T[], idOf: (item: T) => string | undefined): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const item of items) {
    const id = idOf(item);
    if (id === undefined) continue;
    const list = out.get(id);
    if (list) list.push(item);
    else out.set(id, [item]);
  }
  return out;
}

/** `published`, `saved`: rows that didn't change have to be the same objects (`useLive` does it). */
export function scoreKeeper(work: typeof routineConsistency = routineConsistency) {
  let kept = new Map<string, Kept>();
  let last = new Map<string, Consistency>();
  return {
    scores(published: Routine[], entries: RoutineEntry[], saved: Task[], now: Clock): Map<string, Consistency> {
      const entriesOf = group(entries, (e) => e.routineId);
      const routineOf = new Map(entries.map((e) => [e.id, e.routineId]));
      const savedOf = group(saved, (t) => routineOf.get(t.routineEntryId!));
      const next = new Map<string, Kept>();
      for (const routine of published) {
        const mine = { routine, entries: entriesOf.get(routine.id) ?? [], saved: savedOf.get(routine.id) ?? [] };
        const at = settled(routine, mine.saved, now) ? null : `${now.at} ${now.offset}`;
        const before = kept.get(routine.id);
        const still = before && before.routine === routine && before.at === at && same(before.entries, mine.entries) && same(before.saved, mine.saved);
        next.set(routine.id, still ? before : { ...mine, at, score: work({ ...mine, now }).overall });
      }
      kept = next;
      last = new Map([...next].map(([id, { score }]) => [id, score]));
      return last;
    },
    /** As they were the last time they were asked for. */
    last: () => last,
  };
}
