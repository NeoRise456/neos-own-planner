/**
 * The offline lock (SYSTEMS.md "With sync on"): signed in and not connected, every write
 * to routines, their entries and protocols is refused before it starts, and so is merging
 * or deleting a tag, which changes entries. The rules are core's (`planEditIssue`,
 * `tagCleanupIssue`); this only applies them to the repositories.
 */
import { type Issue, type SyncStatus, planEditIssue } from "@planner/core";
import type { Db } from "./db";
import { DataError } from "./errors";
import type { RepoDeps } from "./tasks";

/** The same database, whose write transactions refuse to start while `rule` says so. */
export function lockedWhileOffline(db: Db, deps: RepoDeps, rule: (status: SyncStatus) => Issue | null = planEditIssue): Db {
  return {
    execute: (sql, params) => db.execute(sql, params),
    getAll: (sql, params) => db.getAll(sql, params),
    getOptional: (sql, params) => db.getOptional(sql, params),
    writeTransaction: (fn) => {
      const locked = deps.syncStatus ? rule(deps.syncStatus()) : null;
      return locked ? Promise.reject(new DataError("locked", [locked])) : db.writeTransaction(fn);
    },
  } as Db;
}
