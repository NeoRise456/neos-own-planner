/**
 * "Done" on a reminder's notification (docs/MOBILE.md "Reminders"): ticks its task with no screen
 * open. Which one it ticks, and what it waits for from sync; the phone's part is in
 * `apps/mobile/src/notifications`.
 */
import { type Task, expandRoutineTasks, isRoutineCopy, nextCopyToTick } from "@planner/core";
import { type Repositories, type SqlRunner, isDataError, runQuery } from "@planner/data";
import { currentAccount, onAccountChange } from "./account";
import type { Notice } from "./reminder-notice";
import { countKeyOf } from "./task-view";

export type DoneOutcome =
  | "ticked"
  /** There was nothing left to tick: it's done or cancelled already, or it was deleted. */
  | "nothing"
  /** The task isn't on this device, and it may just not have come down yet. */
  | "not-here";

export interface DoneDeps {
  db: SqlRunner;
  repos: Pick<Repositories, "tasks" | "routines">;
  /** Waits for what's on the server to come down. False: it didn't, so a missing task proves nothing. */
  inStep: () => Promise<boolean>;
}

/**
 * Ticks the reminder's task, as done now, also when its time ran out: there's nowhere to ask when it
 * was. Of a count ("Water 1/4"), the next copy, as in Todo. Rejects when it couldn't be saved.
 *
 * What's here is ticked without waiting for the server: the latest action wins (TASK.md "On two devices").
 */
export async function tickReminder(notice: Extract<Notice, { type: "reminder" }>, { db, repos, inStep }: DoneDeps): Promise<DoneOutcome> {
  let copies = await copiesOf(notice, db, repos);
  if (copies.length === 0) {
    const everything = await inStep();
    copies = await copiesOf(notice, db, repos);
    if (copies.length === 0) return everything ? "nothing" : "not-here";
  }
  const open = nextCopyToTick(copies);
  if (!open) return "nothing";
  try {
    // The task itself, not its id: one of a routine nobody touched is saved by its first action.
    await repos.tasks.tick(open);
    return "ticked";
  } catch (e) {
    // Sync may have ticked, cancelled or deleted it since it was read.
    if (isDataError(e) && !nextCopyToTick(await copiesOf(notice, db, repos))) return "nothing";
    throw e;
  }
}

/** The task; for a count, all its copies of that day. Empty: it isn't here. */
async function copiesOf({ taskId, day }: { taskId: string; day: string }, db: SqlRunner, repos: DoneDeps["repos"]): Promise<Task[]> {
  const [stored] = await runQuery(db, repos.tasks.byId(taskId));
  if (stored && !isRoutineCopy(stored)) return [stored];
  // One that was moved shares its count with those on its new day.
  const on = stored?.startDate ?? day;
  const [routines, entries, saved] = await Promise.all([
    runQuery(db, repos.routines.all()),
    runQuery(db, repos.routines.entries()),
    runQuery(db, repos.tasks.savedCopies(on, on)),
  ]);
  const thatDay = expandRoutineTasks({ routines, entries, saved, from: on, to: on });
  const task = stored ?? thatDay.find((t) => t.id === taskId);
  if (!task) return [];
  const palette = { entries: new Map(entries.map((e) => [e.id, e])) };
  const count = countKeyOf(task, palette);
  return count === null ? [task] : [task, ...thatDay.filter((t) => t.id !== task.id && countKeyOf(t, palette) === count)];
}

/**
 * Resolves to true once this device has everything the server has, or to false when that isn't
 * happening: no session, or it takes too long. `since` (epoch ms): a sync from before doesn't count,
 * for when the connection may be long dead without knowing it.
 */
export function untilInStep(timeoutMs: number, since = 0): Promise<boolean> {
  /** Undefined: it can still happen. */
  const answer = (): boolean | undefined => {
    const account = currentAccount();
    if (account.status === "loading") return undefined;
    if (account.status !== "signed-in") return false;
    const { caughtUp, lastSyncedAt } = account.sync;
    return caughtUp && lastSyncedAt !== null && Date.parse(lastSyncedAt) >= since ? true : undefined;
  };
  return settled(answer, onAccountChange, timeoutMs, false);
}

/** Resolves once the account is known (its stored session was read). */
export async function untilAccountRead(timeoutMs: number): Promise<void> {
  await settled(() => (currentAccount().status === "loading" ? undefined : true), onAccountChange, timeoutMs, false);
}

const LOOK_EVERY_MS = 150;

/** Resolves to whether every change made here is on the server. False at once when nobody is signed in. */
export async function untilSent(db: SqlRunner, timeoutMs: number): Promise<boolean> {
  const until = Date.now() + timeoutMs;
  for (;;) {
    // The queue itself: the account's own count may be a moment behind.
    const row = await db.getOptional<{ n: number }>("SELECT count(*) AS n FROM ps_crud");
    if (Number(row?.n ?? 0) === 0) return true;
    if (currentAccount().status !== "signed-in" || Date.now() >= until) return false;
    await new Promise((r) => setTimeout(r, LOOK_EVERY_MS));
  }
}

/** The first answer that isn't undefined, asked again at every change; `late` if none comes in time. */
function settled<T>(ask: () => T | undefined, onChange: (listener: () => void) => () => void, timeoutMs: number, late: T): Promise<T> {
  return new Promise((resolve) => {
    const end = (value: T) => {
      clearTimeout(timer);
      stop();
      resolve(value);
    };
    const look = () => {
      const value = ask();
      if (value !== undefined) end(value);
    };
    const timer = setTimeout(() => end(late), timeoutMs);
    const stop = onChange(look);
    look();
  });
}
