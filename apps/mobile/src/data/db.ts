/**
 * Opens the phone's database: PowerSync over op-sqlite, one SQLite file inside the app's
 * private folder. Nothing leaves the phone until someone signs in.
 *
 * The schema is built here from the shared tables, with this app's own PowerSync version
 * (docs/MOBILE.md, "Shared code").
 */
import { column, PowerSyncDatabase, Schema, Table } from "@powersync/react-native";
import { type SyncEngine, TRACK_PREVIOUS, openRepositories } from "@planner/app";
import { type ColumnType, type Db, LOCAL_TABLES, TABLES } from "@planner/data";
import type { DataContextValue, WatchDb } from "@planner/data/react";
import { randomUUID } from "expo-crypto";

const columnsOf = (cols: Record<string, ColumnType>) =>
  Object.fromEntries(Object.entries(cols).map(([name, type]) => [name, column[type]]));

const schema = new Schema({
  ...Object.fromEntries(Object.entries(TABLES).map(([name, cols]) => [name, new Table(columnsOf(cols), { trackPrevious: TRACK_PREVIOUS[name] ?? false })])),
  ...Object.fromEntries(Object.entries(LOCAL_TABLES).map(([name, cols]) => [name, new Table(columnsOf(cols), { localOnly: true })])),
});

export const DATABASE = "planner.db";

export async function openData(): Promise<DataContextValue> {
  try {
    const powersync = new PowerSyncDatabase({ schema, database: { dbFilename: DATABASE } });
    await powersync.init();
    // The shared code is typed against the desktop's PowerSync 2.0.0; what it uses is the same in 2.5.
    const db = (powersync satisfies SyncEngine) as unknown as Db & WatchDb;
    return { db, repos: await openRepositories(db, { newId: randomUUID }) };
  } catch (e) {
    console.error("Opening the database failed", e);
    return { db: null, repos: null, unavailable: `The database didn't open: ${e instanceof Error ? e.message : String(e)}` };
  }
}
