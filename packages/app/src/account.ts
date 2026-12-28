/**
 * Account and sync state, as the screens see it (PLAN.md §7 "Accounts", docs/EDGE-CASES.md).
 *
 * Screens use only this state and the actions. What's behind them is `account-steps.ts`.
 *
 * The rules (decided 2026-12-17):
 * - No session → "guest": the app works fully without an account, data on this device
 *   only, no reminders. Signing in is optional.
 * - Signing in uploads what the device holds and joins it with the account's data (like a second
 *   device). Before uploading data that has no owner yet, the user confirms once
 *   ("confirm-upload"), also when the account already has data; the device then remembers its
 *   owner and never connects another account. An empty device has nothing to ask about: it goes
 *   straight to "signed-in" and the first download.
 * - Until something of it is sent or received, signing in can be undone: the data is nobody's
 *   again, with nothing lost ("Not now", for a sign-in with a bad connection).
 * - Signed in, the app works fully offline. "connection" is only about the server.
 * - Signing out = upload what's pending → end the session → delete this device's data
 *   (`disconnectAndClear`) → forget the token → "guest", empty. Offline with pending changes
 *   it refuses, unless forced (the pending changes are lost).
 * - An expired session is not a sign-out: nothing is deleted, the app keeps working with the
 *   same data, nothing syncs, and signing in again is tied to the same account.
 *
 * Who calls what:
 * - Each app makes its own `account` once, with its backend (`createAccount`).
 * - Its shell calls `account.attach(data)` once, with the open database.
 * - Screens read `useAccount()` (re-renders on change) and call the `account.*` actions.
 * - The session token stays in the backend: neither this state nor any action has it.
 */
import { create } from "zustand";
import type { DataContextValue } from "@planner/data/react";

export interface AccountUser {
  id: string;
  /** Already normalized by the server (lowercase). */
  username: string;
}

/** What this device holds, for the one confirmation before the first upload. */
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
   * after every change. Routines and protocols are locked until it's true (plan-lock.ts).
   */
  caughtUp: boolean;
  /**
   * The first download after signing in. Until it's "done" the app is covered (EDGE-CASES
   * H9–H10). progress 0–1, or null when unknown.
   */
  firstDownload: "done" | { progress: number | null };
  /** Set while the first upload after signing in runs: how many changes it started with. */
  firstUpload: { total: number } | null;
  /** Changes on this device not on the server yet. */
  pending: number;
  /** `undoSignIn` can still go back: nothing was sent, and nothing of the account is here yet. */
  canUndo: boolean;
  /** Last time this device was fully in step with the server (ISO instant), or null. */
  lastSyncedAt: string | null;
  rejected: RejectedChange[];
}

export type AccountState =
  /** Reading the stored session at start. Brief; screens show nothing account-related. */
  | { status: "loading" }
  /** No session: the normal state without an account. */
  | { status: "guest" }
  | { status: "signing-in"; username: string }
  /** Signed in; this device's data has no owner yet. Waits for `confirmUpload`. Nothing synced yet. */
  | { status: "confirm-upload"; user: AccountUser; local: LocalCounts }
  | { status: "signed-in"; user: AccountUser; sync: SyncState }
  /** The session ended (expired, or the password changed elsewhere). Nothing deleted. */
  | { status: "expired"; user: AccountUser; pending: number }
  | { status: "signing-out"; user: AccountUser; step: "uploading" | "server" | "clearing"; pending: number };

export type SignInResult =
  | { ok: true }
  | { ok: false; reason: "wrong-credentials" | "unreachable" | "unknown"; message?: string }
  /** `cancelSignIn` was called: there's nothing to say. */
  | { ok: false; reason: "cancelled" }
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
  /** Stop waiting for the server's answer: back to how it was. A session that still comes is ended. */
  cancelSignIn(): void;
  /**
   * Back to "guest" before anything was sent or received (`sync.canUndo`), with the device's data
   * as it was. If something left in the meantime it's "expired" instead: nothing is lost either
   * way, and the data keeps its owner.
   */
  undoSignIn(): Promise<void>;
  /** Answer to "confirm-upload". false = nothing uploaded, nothing deleted, back to "guest". */
  confirmUpload(accept: boolean): Promise<void>;
  signOut(opts?: { force?: boolean }): Promise<SignOutResult>;
  /** Expired session: delete this account's data from the device, pending changes included → "guest". */
  discardAndSignOut(): Promise<void>;
  /** Hide a refused change from the list (it's gone for good either way). */
  dismissRejected(id: string): void;
}

/** Where the state lives. The app has one; a test makes its own. */
export interface AccountStore {
  get(): AccountState;
  set(state: AccountState): void;
}

const useAccountStore = create<{ state: AccountState }>(() => ({ state: { status: "loading" } }));

export const accountStore: AccountStore = {
  get: () => useAccountStore.getState().state,
  set: (state) => useAccountStore.setState({ state }),
};

export const useAccount = (): AccountState => useAccountStore((s) => s.state);

/** The state at this moment, outside React (the repositories ask before a write). */
export const currentAccount = (): AccountState => accountStore.get();

/** Every change, outside React. Returns what stops it. */
export const onAccountChange = (listener: (state: AccountState) => void): (() => void) => useAccountStore.subscribe((s) => listener(s.state));
