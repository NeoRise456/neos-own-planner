/**
 * @planner/data — the schema and the repositories (PLAN.md §5–6). Shared by every app; only
 * the PowerSync SDK that opens the database differs per platform, so nothing here loads it
 * (types only; `powersync-schema.ts` is the exception, in its own entry).
 * Repositories are the only writers, and they ask @planner/core before every write.
 */
import type { Db } from "./db";
import { draftRepository } from "./drafts";
import { protocolRepository } from "./protocols";
import { routineRepository } from "./routines";
import { settingsRepository } from "./settings";
import { tagRepository } from "./tags";
import { type RepoDeps, taskRepository } from "./tasks";

export { type DataOwner, type LocalAccount, type LocalCounts, type RefusedChange, localAccount } from "./account";
export * from "./db";
export type { DraftRepository } from "./drafts";
export * from "./errors";
export * from "./schema";
export { TASK_STATE_COLUMNS, settingsFromRow, tagFromRow, taskFieldsFromColumns, taskFromRow } from "./rows";
export { SETTINGS_ID, type SettingsRepository } from "./settings";
export { fillStateAt } from "./upkeep";
export type { DeleteOutcome, RepoDeps, TaskRef, TaskRepository } from "./tasks";
export type { RoutineRepository, StoredEntry } from "./routines";
export type { ProtocolRepository } from "./protocols";
export type { RemovedTag, TagCount, TagRef, TagRepository, TagUse } from "./tags";

export interface Repositories {
  tasks: ReturnType<typeof taskRepository>;
  tags: ReturnType<typeof tagRepository>;
  routines: ReturnType<typeof routineRepository>;
  protocols: ReturnType<typeof protocolRepository>;
  settings: ReturnType<typeof settingsRepository>;
  /** Only on this device. */
  drafts: ReturnType<typeof draftRepository>;
}

export function createRepositories(db: Db, deps: Pick<RepoDeps, "clock"> & Partial<RepoDeps>): Repositories {
  const full: RepoDeps = {
    newId: () => crypto.randomUUID(),
    nowUtc: () => new Date().toISOString(),
    ...deps,
  };
  return {
    tasks: taskRepository(db, full),
    tags: tagRepository(db, full),
    routines: routineRepository(db, full),
    protocols: protocolRepository(db, full),
    settings: settingsRepository(db, full),
    drafts: draftRepository(db),
  };
}
