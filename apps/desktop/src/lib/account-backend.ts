/**
 * The desktop's account backend: Rust keeps the session token (Windows' credential store), talks
 * to the server and syncs (`src-tauri/src/account.rs`, `sync.rs`). This only passes the calls and
 * the two events along; what each one must guarantee is in @planner/app's `AccountBackend`.
 */
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { AccountBackend, AccountDb, AccountUser, SignInAnswer, SyncReport } from "@planner/app";
import { DB_FILE } from "./db-file";

/** The PowerSync database of the Tauri plugin: Rust finds its own side of it by the handle. */
type TauriDb = AccountDb & { rustHandle: number };

export const rustBackend: AccountBackend<TauriDb> = {
  async follow(db, listener) {
    await listen<SyncReport>("account:sync", (e) => listener.report(e.payload));
    await listen("account:expired", () => listener.expired());
    await invoke("sync_watch", { handle: db.rustHandle });
  },
  openSession: () => invoke<AccountUser | null>("account_open", { database: DB_FILE }),
  signIn: (request) => invoke<SignInAnswer>("account_sign_in", { ...request }),
  connect: (db) => invoke("sync_connect", { handle: db.rustHandle }),
  signOut: (db) => invoke("account_sign_out", { handle: db?.rustHandle ?? null }),
};
