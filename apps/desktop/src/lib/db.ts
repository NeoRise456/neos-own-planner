/**
 * Opens the local database (PLAN.md §6): the PowerSync Tauri plugin, a SQLite file in
 * %APPDATA%\com.neo.planner\ — planner.db for the installed app, planner-dev.db while
 * developing. Nothing leaves the device until someone signs in (`account.ts`).
 */
import { isTauri } from "@tauri-apps/api/core";
import { appDataDir } from "@tauri-apps/api/path";
import { openRepositories } from "@planner/app";
import { schema } from "@planner/data/powersync-schema";
import type { DataContextValue } from "@planner/data/react";
import { DB_FILE } from "./db-file";

export async function openData(): Promise<DataContextValue> {
  if (!isTauri()) {
    return { db: null, repos: null, unavailable: "This browser preview has no database. Run the desktop app (pnpm dev) to save tasks." };
  }
  try {
    const { PowerSyncTauriDatabase } = await import("@powersync/tauri-plugin");
    const db = new PowerSyncTauriDatabase({ schema, database: { dbFilename: DB_FILE, dbLocationAsync: appDataDir } });
    await db.init();
    return { db, repos: await openRepositories(db) };
  } catch (e) {
    console.error("Opening the database failed", e);
    return { db: null, repos: null, unavailable: `The database didn't open: ${e instanceof Error ? e.message : String(e)}` };
  }
}
