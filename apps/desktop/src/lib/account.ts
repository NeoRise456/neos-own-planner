/**
 * Account and sync state, as the screens see it (PLAN.md §7 "Accounts", docs/EDGE-CASES.md).
 *
 * The screens use only what this file exports. What's behind it is `account-live.ts`.
 *
 * The rules (decided 2026-12-17):
 * - No session → "guest": the app works fully without an account, data on this PC only,
 *   no reminders. Signing in is optional.
 * - Signing in uploads what the PC holds and joins it with the account's data (like a second
 *   device). Before uploading data that has no owner yet, the user confirms once
 *   ("confirm-upload"), also when the account already has data; the PC then remembers its
 *   owner and never connects another account. An empty PC has nothing to ask about: it goes
 *   straight to "signed-in" and the first download.
 * - Signed in, the app works fully offline. "connection" is only about the server.
 * - Signing out = upload what's pending → end the session → delete this PC's data
 *   (`disconnectAndClear`) → forget the token → "guest", empty. Offline with pending changes
 *   it refuses, unless forced (the pending changes are lost).
 * - An expired session is not a sign-out: nothing is deleted, the app keeps working with the
 *   same data, nothing syncs, and signing in again is tied to the same account.
 *
 * Who calls what:
 * - The shell calls `account.attach(data)` once, with the open database.
 * - Screens read `useAccount()` (re-renders on change) and call the `account.*` actions.
 * - The session token never reaches the webview: `signIn` goes through Rust (a Tauri
 *   command keeps the token in the Windows credential store; PLAN.md §14, step 7.4).
 */
import { create } from "zustand";
import type { DataContextValue } from "@planner/data/react";
import { createLiveAccount } from "./account-live";

export interface AccountUser {
  id: string;
  /** Already normalized by the server (lowercase). */
  username: string;
}

/** What this PC holds, for the one confirmation before the first upload. */
export interface LocalCounts {
  tasks: number;
  routines: number;
  protocols: number;
  tags: number;
}

/** A change the server refused for good (kept so it isn't lost silently; EDGE-CASES C5). */
export interface RejectedChange {
  id: string;
  /** What it was, in words: "Task “Essay”", "Routine “Gym”". */
  what: string;
  /** Why, in words, from the server: "The deadline is before the start." */
  reason: string;
  /** When it was refused (ISO instant). */
  at: string;
}

export interface SyncState {
  /** The server only. Offline still means the app works fully. */
  connection: "offline" | "connecting" | "online";
  /**
   * Since this connection opened, everything waiting here has gone up and everything on the
   * server has come down. Goes false when the connection drops. An edit made while it's true
   * does NOT turn it off (its upload counts in `pending`), or routines would lock for a moment
   * after every change. Routines and protocols are locked until it's true (lib/plan-lock.ts).
   */
  caughtUp: boolean;
  /**
   * The first download after signing in. Until it's "done" the app is covered (EDGE-CASES
   * H9–H10). progress 0–1, or null when unknown.
   */
  firstDownload: "done" | { progress: number | null };
  /** Set while the first upload after signing in runs: how many changes it started with. */
  firstUpload: { total: number } | null;
  /** Changes on this PC not on the server yet. */
  pending: number;
  /** Last time this PC was fully in step with the server (ISO instant), or null. */
  lastSyncedAt: string | null;
  rejected: RejectedChange[];
}

export type AccountState =
  /** Reading the credential store at start. Brief; screens show nothing account-related. */
  | { status: "loading" }
  /** No session: the normal state without an account. */
  | { status: "guest" }
  | { status: "signing-in"; username: string }
  /** Signed in; this PC's data has no owner yet. Waits for `confirmUpload`. Nothing synced yet. */
  | { status: "confirm-upload"; user: AccountUser; local: LocalCounts }
  | { status: "signed-in"; user: AccountUser; sync: SyncState }
  /** The session ended (expired, or the password changed elsewhere). Nothing deleted. */
  | { status: "expired"; user: AccountUser; pending: number }
  | { status: "signing-out"; user: AccountUser; step: "uploading" | "server" | "clearing"; pending: number };

export type SignInResult =
  | { ok: true }
  | { ok: false; reason: "wrong-credentials" | "unreachable" | "unknown"; message?: string }
  /** Too many tries (5 a minute per IP on the server). */
  | { ok: false; reason: "rate-limited"; retryAfterSeconds: number }
  /** Expired session, and another username was given (pending changes or not). */
  | { ok: false; reason: "other-account"; owner: string };

export type SignOutResult =
  | { ok: true }
  /** Offline with changes waiting: retry with `{ force: true }` to lose them. */
  | { ok: false; reason: "offline-pending"; pending: number }
  | { ok: false; reason: "failed"; message: string };

export interface AccountActions {
  /** Called once by the shell with the open database. */
  attach(data: DataContextValue): void;
  signIn(username: string, password: string): Promise<SignInResult>;
  /** Answer to "confirm-upload". false = nothing uploaded, nothing deleted, back to "guest". */
  confirmUpload(accept: boolean): Promise<void>;
  signOut(opts?: { force?: boolean }): Promise<SignOutResult>;
  /** Expired session: delete this account's data from the PC, pending changes included → "guest". */
  discardAndSignOut(): Promise<void>;
  /** Hide a refused change from the list (it's gone for good either way). */
  dismissRejected(id: string): void;
}

export function useAccount(): AccountState {
  return useAccountStore((s) => s.state);
}

/** The state at this moment, outside React (the repositories ask before a write). */
export const currentAccount = (): AccountState => useAccountStore.getState().state;

const useAccountStore = create<{ state: AccountState }>(() => ({ state: { status: "loading" } }));

export const account: AccountActions = createLiveAccount({
  get: currentAccount,
  set: (state) => useAccountStore.setState({ state }),
});
