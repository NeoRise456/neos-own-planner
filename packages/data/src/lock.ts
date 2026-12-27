/**
 * The offline lock (SYSTEMS.md "With sync on"): signed in and not connected, every write
 * to routines, their entries and protocols is refused before it starts. The rule is
 * core's (`planEditIssue`); this only applies it to the repositories that edit plans.
 */
import { planEditIssue } from "@planner/core";
import type { Db } from "./db";
import { DataError } from "./errors";
import type { RepoDeps } from "./tasks";

/** The same database, whose write transactions refuse to start while plans are locked. */
export function lockedWhileOffline(db: Db, deps: RepoDeps): Db {
  return {
    execute: (sql, params) => db.execute(sql, params),
    getAll: (sql, params) => db.getAll(sql, params),
    getOptional: (sql, params) => db.getOptional(sql, params),
    writeTransaction: (fn) => {
      const locked = deps.syncStatus ? planEditIssue(deps.syncStatus()) : null;
      return locked ? Promise.reject(new DataError("locked", [locked])) : db.writeTransaction(fn);
    },
  } as Db;
}
