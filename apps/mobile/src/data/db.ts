/**
 * Opens the phone's database: PowerSync over op-sqlite, one SQLite file inside the app's
 * private folder. Nothing leaves the phone until someone signs in.
 *
 * The schema is built here from the shared tables, with this app's own PowerSync version
 * (docs/MOBILE.md, "Shared code").
 */
import { column, PowerSyncDatabase, type PowerSyncFetchImplementation, Schema, Table } from "@powersync/react-native";
import { type SyncEngine, openRepositories } from "@planner/app";
import { type ColumnType, type Db, LOCAL_TABLES, TABLES } from "@planner/data";
import type { DataContextValue, WatchDb } from "@planner/data/react";
import { randomUUID } from "expo-crypto";
import { fetch } from "expo/fetch";
import "./time-zone";

const columnsOf = (cols: Record<string, ColumnType>) =>
  Object.fromEntries(Object.entries(cols).map(([name, type]) => [name, column[type]]));

const schema = new Schema({
  ...Object.fromEntries(Object.entries(TABLES).map(([name, cols]) => [name, new Table(columnsOf(cols))])),
  ...Object.fromEntries(Object.entries(LOCAL_TABLES).map(([name, cols]) => [name, new Table(columnsOf(cols), { localOnly: true })])),
});

export const DATABASE = "planner.db";

/**
 * Asks for gzip. Left to choose, `expo/fetch` asks for zstd first, and on Android its zstd reader keeps
 * the end of what arrived until something else does: the first download, or some 40 changes at once,
 * waited up to 20 s for PowerSync's next keepalive.
 */
const syncFetch: PowerSyncFetchImplementation = {
  supportsStreams: true,
  run: ({ resource, request }) =>
    fetch(resource, { ...request, headers: { ...request.headers, "Accept-Encoding": "gzip" } } as Parameters<typeof fetch>[1]),
};

let opened: Promise<DataContextValue> | null = null;

/**
 * Once per process: Android can rebuild the screen while the app goes on (text size, language, little
 * memory), and a second set of connections to the same file would fight the first. One that didn't
 * open is tried again.
 */
export function openData(): Promise<DataContextValue> {
  return (opened ??= open().then((data) => {
    if (!data.db) opened = null;
    return data;
  }));
}

async function open(): Promise<DataContextValue> {
  try {
    const powersync = new PowerSyncDatabase({
      schema,
      database: { dbFilename: DATABASE },
      remote: { fetchImplementation: syncFetch },
    });
    await powersync.init();
    // The shared code is typed against the desktop's PowerSync 2.0.0; what it uses is the same in 2.5.
    const db = (powersync satisfies SyncEngine) as unknown as Db & WatchDb;
    return { db, repos: await openRepositories(db, { newId: randomUUID }) };
  } catch (e) {
    console.error("Opening the database failed", e);
    return { db: null, repos: null, unavailable: `The database didn't open: ${e instanceof Error ? e.message : String(e)}` };
  }
}
