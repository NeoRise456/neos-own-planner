/**
 * A reminder's notification on the phone (docs/MOBILE.md "Reminders"): what it opens, and when it
 * stops being useful. What comes in a notification comes from outside, so it's checked here.
 */
import {
  type Clock,
  DEFAULT_REMINDERS,
  type LocalDate,
  type LocalDateTime,
  type ReminderKind,
  type Task,
  addDays,
  expandRoutineTasks,
  isLocalDate,
  isLocalTime,
  reminderMoments,
  splitDateTime,
  taskState,
  todayOf,
} from "@planner/core";
import { type Repositories, type SqlRunner, runQuery } from "@planner/data";
import type { AccountState } from "./account";

// ── Tapping one ──

/** `day`: a routine task nobody touched isn't stored, and only its day can produce it. */
export type Notice = { type: "reminder"; taskId: string; day: LocalDate } | { type: "summary"; day: LocalDate };

/** The `data` of a notification (`notificationOf` in apps/server/src/push.ts); null if it isn't one of ours. */
export function readNotice(data: unknown): Notice | null {
  if (typeof data !== "object" || data === null) return null;
  const { type, taskId, day } = data as Record<string, unknown>;
  if (!isLocalDate(day)) return null;
  if (type === "summary") return { type, day };
  if (type === "reminder" && typeof taskId === "string" && taskId !== "" && taskId.length <= 100) return { type, taskId, day };
  return null;
}

/**
 * What a tap does now. `covered`: the account is over the screens (a first download, a question),
 * and the task may still be on its way: it opens afterwards. With no account, or leaving it, what
 * the reminder was about isn't on this phone any more: the app just opens.
 */
export function tapStep(status: AccountState["status"], covered: boolean): "open" | "wait" | "drop" {
  if (status === "guest" || status === "signing-out") return "drop";
  if (status === "signed-in" || status === "expired") return covered ? "wait" : "open";
  return "wait";
}

// ── Tidying up ──

/**
 * The tag of a notification on screen, from what expo-notifications calls it: the tag itself when
 * the app drew it, an address with the tag inside when Android did.
 */
export function tagOnScreen(identifier: string): string {
  if (!identifier.startsWith("expo-notifications://")) return identifier;
  const tag = /[?&]tag=([^&]*)/.exec(identifier)?.[1] ?? "";
  try {
    return decodeURIComponent(tag);
  } catch {
    return "";
  }
}

/** A tag is the reminder's key (`Reminder.key`, `MorningSummary.key` in core). `owner`: a routine entry's id, or the task's. */
type Key = { type: "summary"; day: LocalDate } | { type: "reminder"; kind: ReminderKind; owner: string; at: LocalDateTime };

function readKey(tag: string): Key | null {
  const [, kind, owner, at] = /^(start|deadline):(.+):(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})$/.exec(tag) ?? [];
  if (kind && owner && at) {
    const { date, time } = splitDateTime(at);
    return isLocalDate(date) && isLocalTime(time) ? { type: "reminder", kind: kind as ReminderKind, owner, at } : null;
  }
  const day = /^summary:(.+)$/.exec(tag)?.[1];
  return isLocalDate(day) ? { type: "summary", day } : null;
}

/** A routine task can be moved, and its deadline can fall some days after its own day. */
const DAYS_BACK = 7;

export interface NoticeReader {
  db: SqlRunner;
  repos: Pick<Repositories, "tasks" | "routines">;
  clock: () => Clock;
  /** Everything on the server is here (`caughtUp`). Asked after reading, so it isn't an old answer. */
  inStep: () => boolean;
}

/**
 * Which of the notifications on screen aren't useful any more, by tag: their task is done,
 * cancelled, moved or gone, or its time ran out; and the summaries of earlier days. A tag that
 * isn't a reminder's stays.
 *
 * A task that isn't here may be one made or moved on the PC that hasn't come down yet, so its
 * reminder goes only in step with the server, once its moment passes, or if an earlier call did
 * find it (`found`, kept by who calls): then it was changed since.
 */
export async function staleNotices(tags: string[], { db, repos, clock, inStep }: NoticeReader, found: Set<string>): Promise<string[]> {
  const keys = tags.flatMap((tag) => {
    const key = readKey(tag);
    return key ? [{ tag, key }] : [];
  });
  const reminders = keys.flatMap(({ key }) => (key.type === "reminder" ? [key] : []));
  const tasksOf = await readTasks(reminders, db, repos);
  const now = clock();

  return keys
    .filter(({ tag, key }) => {
      if (key.type === "summary") return key.day < todayOf(now);
      const about = (tasksOf.get(key.owner) ?? []).filter((t) => reminderMoments(t, DEFAULT_REMINDERS).some((m) => m.kind === key.kind && m.at === key.at));
      if (about.length === 0) return inStep() || now.at > key.at || found.has(tag);
      found.add(tag);
      // Copies of one entry share a reminder ("Water 1/4"): it stays while one is left.
      return about.every((t) => taskState(t, now.at) !== "not_done");
    })
    .map(({ tag }) => tag);
}

/** The tasks each reminder may be about, by its key's owner. */
async function readTasks(keys: { owner: string; at: LocalDateTime }[], db: SqlRunner, repos: NoticeReader["repos"]): Promise<Map<string, Task[]>> {
  const out = new Map<string, Task[]>();
  const rest: typeof keys = [];
  for (const key of keys) {
    const stored = await runQuery(db, repos.tasks.byId(key.owner));
    if (stored.length) out.set(key.owner, stored);
    else rest.push(key);
  }
  if (rest.length === 0) return out;

  const owners = new Set(rest.map((k) => k.owner));
  const entries = (await runQuery(db, repos.routines.entries())).filter((e) => owners.has(e.id));
  if (entries.length === 0) return out;
  const routines = await runQuery(db, repos.routines.all());
  for (const { owner, at } of rest) {
    const to = splitDateTime(at).date;
    const from = addDays(to, -DAYS_BACK);
    const saved = await runQuery(db, repos.tasks.savedCopies(from, to));
    const copies = expandRoutineTasks({ routines, entries: entries.filter((e) => e.id === owner), saved, from, to });
    out.set(owner, [...(out.get(owner) ?? []), ...copies]);
  }
  return out;
}
