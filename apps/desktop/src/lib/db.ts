/**
 * Opens the local database (PLAN.md §6): the PowerSync Tauri plugin, a SQLite file in
 * %APPDATA%\com.neo.planner\ — planner.db for the installed app, planner-dev.db while
 * developing. Nothing leaves the device until someone signs in (`account-live.ts`).
 */
import { isTauri } from "@tauri-apps/api/core";
import { appDataDir } from "@tauri-apps/api/path";
import { createRepositories, fillStateAt } from "@planner/data";
import { schema } from "@planner/data/powersync-schema";
import type { DataContextValue } from "@planner/data/react";
import { currentClock } from "./clock";
import { DB_FILE } from "./db-file";
import { currentSyncStatus } from "./plan-lock";
import { followSettings } from "./settings";

export async function openData(): Promise<DataContextValue> {
  if (!isTauri()) {
    return { db: null, repos: null, unavailable: "This browser preview has no database. Run the desktop app (pnpm dev) to save tasks." };
  }
  try {
    const { PowerSyncTauriDatabase } = await import("@powersync/tauri-plugin");
    const db = new PowerSyncTauriDatabase({ schema, database: { dbFilename: DB_FILE, dbLocationAsync: appDataDir } });
    await db.init();
    await fillStateAt(db);
    const repos = createRepositories(db, { clock: currentClock, syncStatus: currentSyncStatus });
    await followSettings(db, repos);
    return { db, repos };
  } catch (e) {
    console.error("Opening the database failed", e);
    return { db: null, repos: null, unavailable: `The database didn't open: ${e instanceof Error ? e.message : String(e)}` };
  }
}
