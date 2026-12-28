/**
 * The phone's account backend: what `AccountBackend` (@planner/app) asks for, in TypeScript.
 * For now nothing syncs: there's no session and no server answers.
 */
import type { AccountBackend, AccountDb } from "@planner/app";

export const phoneBackend: AccountBackend<AccountDb> = {
  async follow(_db, listener) {
    listener.report({ connection: "offline", caughtUp: false, synced: false, progress: null, pending: 0, lastSyncedAt: null });
  },
  openSession: async () => null,
  signIn: async () => ({ result: "unreachable" }),
  connect: async () => {},
  signOut: async () => {},
};
