/**
 * Opens the phone's database: PowerSync over op-sqlite, one SQLite file inside the app's
 * private folder. Nothing leaves the phone until someone signs in.
 *
 * The schema is built here from the shared tables, with this app's own PowerSync version
 * (docs/MOBILE.md, "Shared code").
 */
import { column, PowerSyncDatabase, Schema, Table } from "@powersync/react-native";
import { clockAt } from "@planner/core";
import { type ColumnType, createRepositories, LOCAL_TABLES, TABLES } from "@planner/data";
import type { DataContextValue, WatchDb } from "@planner/data/react";
import { randomUUID } from "expo-crypto";

const columnsOf = (cols: Record<string, ColumnType>) =>
  Object.fromEntries(Object.entries(cols).map(([name, type]) => [name, column[type]]));

const schema = new Schema({
  ...Object.fromEntries(Object.entries(TABLES).map(([name, cols]) => [name, new Table(columnsOf(cols))])),
  ...Object.fromEntries(Object.entries(LOCAL_TABLES).map(([name, cols]) => [name, new Table(columnsOf(cols), { localOnly: true })])),
});

/** Now, in the phone's time zone. */
export const currentClock = () => clockAt(Date.now(), -new Date().getTimezoneOffset());

export async function openData(): Promise<DataContextValue> {
  try {
    const db = new PowerSyncDatabase({ schema, database: { dbFilename: "planner.db" } });
    await db.init();
    const repos = createRepositories(db, { clock: currentClock, newId: randomUUID });
    // The hooks are typed against the desktop's PowerSync 2.0.0; `query` is the same in 2.5.
    return { db: db as unknown as WatchDb, repos };
  } catch (e) {
    console.error("Opening the database failed", e);
    return { db: null, repos: null, unavailable: `The database didn't open: ${e instanceof Error ? e.message : String(e)}` };
  }
}
