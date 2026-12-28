/**
 * What each app must know how to do for the account: keep a session, talk to our server and run
 * PowerSync's connection. The desktop does it in Rust (`apps/desktop/src/lib/account-backend.ts`),
 * the phone in TypeScript. When to call each thing is decided once, in `account-steps.ts`.
 *
 * The token never leaves the backend: nothing here returns it, takes it or puts it in an error.
 */
import type { Db } from "@planner/data";
import type { WatchDb } from "@planner/data/react";
import type { AccountUser, SyncState } from "./account";

/** The PowerSync database, as the account's steps use it. */
export type AccountDb = Db & WatchDb & { disconnectAndClear(): Promise<void> };

/** The sync status, as the backend tells it. */
export interface SyncReport {
  /**
   * "offline" also when only the uploads fail. Renewing the token closes the connection for a
   * moment: that is not a change to report, or routines would lock while someone edits one.
   */
  connection: SyncState["connection"];
  /** Since this connection opened: everything sent and everything received. An edit doesn't undo it. */
  caughtUp: boolean;
  /** The account's data was fully downloaded at least once, says PowerSync. */
  synced: boolean;
  /** 0–1 while something downloads, or null. */
  progress: number | null;
  /** Changes waiting to be sent (rows in `ps_crud`), also while not connected. */
  pending: number;
  /** Milliseconds since 1970. */
  lastSyncedAt: number | null;
}

export type SignInAnswer =
  | { result: "ok"; user: AccountUser }
  /** "other-account": right password, but `owner` is someone else. No session was kept. */
  | { result: "wrong-credentials" | "unreachable" | "other-account" }
  /** `stop` was aborted before the answer. No session was kept. */
  | { result: "cancelled" }
  | { result: "rate-limited"; retryAfterSeconds: number }
  | { result: "unknown"; message: string };

export interface AccountListener {
  report(status: SyncReport): void;
  /** The server ended the session (401 / 409). By now it's forgotten and syncing is stopping. */
  expired(): void;
  /** Something is about to be sent for the first time: signing in can't be undone any more. */
  uploadStarts(): void;
}

export interface AccountBackend<D extends AccountDb = AccountDb> {
  /**
   * It sends nothing before being connected, and before the first request that does it calls
   * `localAccount(db).claimIsFinal()` and the listener's `uploadStarts`. Only then can signing in be undone.
   */
  readonly marksFirstUpload?: boolean;

  /** Reports the status now and at every change, connected or not. Called once, first of all. */
  follow(db: D, listener: AccountListener): Promise<void>;

  /** Loads the session kept for this database file and server; null = none. Doesn't connect. */
  openSession(): Promise<AccountUser | null>;

  /**
   * Signs in and keeps the session. With an `owner` (a user id: whose data this is), any other
   * user is refused and their new session ended on the server. Aborting `stop` doesn't cut the
   * request, so that a session the server had already made is ended when it comes; until then it
   * keeps nobody waiting, not even another sign-in.
   */
  signIn(request: { username: string; password: string; owner: string | null; stop: AbortSignal }): Promise<SignInAnswer>;

  /**
   * Starts syncing. Must refuse unless the data's owner (`localAccount(db).owner()`) is the
   * session's user, and ask that again before every download and upload (EDGE-CASES.md C1, C2).
   * Changes the server refuses are written to `unsynced_changes` before the queue forgets them (C5).
   */
  connect(db: D): Promise<void>;

  /**
   * Forgets the session, stops syncing and ends the session on the server, in that order. The
   * server is best effort: with no connection this still resolves. Once it resolves, sync writes
   * nothing more to `db`: the data is deleted next (C13). `null` = nothing was ever connected.
   */
  signOut(db: D | null): Promise<void>;
}
