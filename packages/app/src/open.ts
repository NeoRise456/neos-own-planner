/**
 * What every app does with its database once it's open, before the first screen: the repositories
 * with the real clock and the offline lock, and the settings in force.
 */
import { type Db, type RepoDeps, type Repositories, createRepositories, fillStateAt } from "@planner/data";
import type { WatchDb } from "@planner/data/react";
import { currentClock } from "./clock";
import { currentSyncStatus } from "./plan-lock";
import { followSettings } from "./settings";

/** `newId`: where there's no `crypto.randomUUID` (React Native), something that makes UUIDs. */
export async function openRepositories(db: Db & WatchDb, deps: Partial<Pick<RepoDeps, "newId">> = {}): Promise<Repositories> {
  await fillStateAt(db);
  const repos = createRepositories(db, { ...deps, clock: currentClock, syncStatus: currentSyncStatus });
  await followSettings(db, repos);
  return repos;
}
