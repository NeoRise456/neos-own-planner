/**
 * What the account state means for the rest of the app: whether there's an account at all
 * (reminders and startup need one), and whether routines and protocols are locked
 * (SYSTEMS.md "With sync on"). The lock is core's rule and the repositories enforce it; this
 * only feeds it, and lets screens disable their buttons first.
 */
import { type SyncStatus, planEditIssue, tagCleanupIssue } from "@planner/core";
import { type AccountState, currentAccount, useAccount } from "./account";

/** This device's data belongs to an account (also with its session ended). */
export function hasAccount(s: AccountState): boolean {
  return s.status === "signed-in" || s.status === "expired" || s.status === "signing-out";
}

function syncStatusOf(s: AccountState): SyncStatus {
  return {
    signedIn: hasAccount(s),
    connected: s.status === "signed-in" && s.sync.connection === "online" && s.sync.caughtUp && s.sync.firstDownload === "done",
  };
}

/** For the repositories (`openRepositories`). */
export const currentSyncStatus = (): SyncStatus => syncStatusOf(currentAccount());

/** Why routines and protocols can't be edited right now, or null when they can. */
export function usePlanLock(): string | null {
  return planEditIssue(syncStatusOf(useAccount()))?.message ?? null;
}

/** Why tags can't be merged or deleted right now, or null when they can. */
export function useTagLock(): string | null {
  return tagCleanupIssue(syncStatusOf(useAccount()))?.message ?? null;
}
