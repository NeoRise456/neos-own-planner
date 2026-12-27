/**
 * Account and sync state, as the screens see it (PLAN.md §7 "Accounts", docs/EDGE-CASES.md).
 *
 * ════════════════════════════════════════════════════════════════════════════════════════
 *  CONTRACT between the screens (UI work) and the real implementation (auth/sync work).
 *  The screens only use what is exported above the "FAKE" line. Replace everything below
 *  that line with the real thing and keep these names and meanings; the screens don't
 *  change. If something here can't be provided, tell the UI work rather than bending it.
 * ════════════════════════════════════════════════════════════════════════════════════════
 *
 * The rules the screens assume (decided 2026-12-17):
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
  /** Expired session with pending changes, and another username was given. */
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

export const account: AccountActions = {
  attach: (data) => fake.attach(data),
  signIn: (u, p) => fake.signIn(u, p),
  confirmUpload: (a) => fake.confirmUpload(a),
  signOut: (o) => fake.signOut(o),
  discardAndSignOut: () => fake.discardAndSignOut(),
  dismissRejected: (id) => fake.dismissRejected(id),
};

// ════════════════════════════════════════════════════════════════════════════════════════
//  FAKE — temporary, for building and reviewing the screens without a server.
//  The auth/sync work replaces everything below (and `fakeAccount`, used only by the
//  "Fake account" panel on the component sheet, components/app/fake-account-panel.tsx).
//
//  - Any username works; the password "wrong" fails; five failures in a minute rate-limit.
//  - Numbers are real where cheap: the counts and the pending changes are read from the
//    open database (ps_crud is PowerSync's upload queue). Nothing is uploaded.
//  - Signing out does NOT delete anything, unless the app was started with
//    VITE_FAKE_WIPE=1 (only ever with a throwaway VITE_DB_FILE copy): then it really calls
//    disconnectAndClear(), like the real sign-out will.
//  - The fake state survives a reload (localStorage "planner.fake-account").
// ════════════════════════════════════════════════════════════════════════════════════════

const useAccountStore = create<{ state: AccountState }>(() => ({ state: { status: "loading" } }));

const STORE_KEY = "planner.fake-account";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const nowIso = () => new Date().toISOString();

/** Fake knobs, set from the component sheet's panel. */
interface FakeKnobs {
  serverDown: boolean;
  /** Seconds the first download takes. */
  downloadSeconds: number;
}

type FakeDb = {
  getAll<T>(sql: string): Promise<T[]>;
  disconnectAndClear?: () => Promise<void>;
};

function createFake() {
  let db: FakeDb | null = null;
  let failures: number[] = [];
  let timer: ReturnType<typeof setInterval> | null = null;
  const knobs: FakeKnobs = { serverDown: false, downloadSeconds: 4 };

  const get = () => useAccountStore.getState().state;
  const set = (state: AccountState) => {
    useAccountStore.setState({ state });
    const keep = state.status === "signing-in" || state.status === "signing-out" ? null : state;
    if (keep) localStorage.setItem(STORE_KEY, JSON.stringify(keep));
  };
  const patchSync = (patch: Partial<SyncState>) => {
    const s = get();
    if (s.status === "signed-in") set({ ...s, sync: { ...s.sync, ...patch } });
  };

  async function count(sql: string): Promise<number> {
    if (!db) return 0;
    try {
      const rows = await db.getAll<{ n: number }>(sql);
      return Number(rows[0]?.n ?? 0);
    } catch {
      return 0;
    }
  }
  const localCounts = async (): Promise<LocalCounts> => ({
    tasks: await count("SELECT count(*) AS n FROM tasks"),
    routines: await count("SELECT count(*) AS n FROM routines"),
    protocols: await count("SELECT count(*) AS n FROM protocols"),
    tags: await count("SELECT count(*) AS n FROM tags"),
  });
  const queued = () => count("SELECT count(*) AS n FROM ps_crud");

  /** One tick a second: download progress, upload draining, offline/online. */
  function startTicking() {
    if (timer) return;
    timer = setInterval(() => {
      const s = get();
      if (s.status !== "signed-in") return;
      const { sync } = s;
      if (knobs.serverDown) {
        if (sync.connection !== "offline") patchSync({ connection: "offline", caughtUp: false });
        return;
      }
      if (sync.connection !== "online") return patchSync({ connection: "online" });
      const next: Partial<SyncState> = {};
      if (sync.firstDownload !== "done") {
        const p = (sync.firstDownload.progress ?? 0) + 1 / Math.max(1, knobs.downloadSeconds);
        next.firstDownload = p >= 1 ? "done" : { progress: p };
      }
      if (sync.pending > 0) {
        // The first upload drains ~1/6 of the queue a second, a normal one at once.
        const step = sync.firstUpload ? Math.max(25, Math.ceil(sync.firstUpload.total / 6)) : sync.pending;
        next.pending = Math.max(0, sync.pending - step);
      }
      if ((next.pending ?? sync.pending) === 0) {
        next.firstUpload = null;
        if ((next.firstDownload ?? sync.firstDownload) === "done") {
          next.lastSyncedAt = nowIso();
          next.caughtUp = true;
        }
      }
      patchSync(next);
    }, 1000);
  }

  return {
    knobs,

    attach(data: DataContextValue) {
      db = (data.db as unknown as FakeDb | null) ?? null;
      if (get().status !== "loading") return;
      const saved = localStorage.getItem(STORE_KEY);
      let state: AccountState = { status: "guest" };
      try {
        if (saved) state = JSON.parse(saved) as AccountState;
      } catch {
        /* a broken saved state starts as a guest */
      }
      set(state);
      startTicking();
    },

    async signIn(username: string, password: string): Promise<SignInResult> {
      const before = get();
      const name = username.trim().toLowerCase();
      if (before.status === "expired" && before.pending > 0 && name !== before.user.username) {
        return { ok: false, reason: "other-account", owner: before.user.username };
      }
      failures = failures.filter((t) => Date.now() - t < 60_000);
      if (failures.length >= 5) {
        return { ok: false, reason: "rate-limited", retryAfterSeconds: Math.ceil((60_000 - (Date.now() - failures[0]!)) / 1000) };
      }
      set({ status: "signing-in", username: name });
      await sleep(900);
      const back = () => set(before.status === "expired" ? before : { status: "guest" });
      if (knobs.serverDown) {
        back();
        return { ok: false, reason: "unreachable" };
      }
      if (password === "wrong" || password.length === 0) {
        failures.push(Date.now());
        back();
        return { ok: false, reason: "wrong-credentials" };
      }
      const user: AccountUser = before.status === "expired" ? before.user : { id: `fake-${name}`, username: name };
      if (before.status === "expired") {
        // Same account again: nothing to confirm, the pending changes just upload.
        set({ status: "signed-in", user, sync: { connection: "connecting", caughtUp: false, firstDownload: "done", firstUpload: null, pending: before.pending, lastSyncedAt: null, rejected: [] } });
      } else {
        const local = await localCounts();
        if (Object.values(local).some((n) => n > 0)) set({ status: "confirm-upload", user, local });
        else
          set({
            status: "signed-in",
            user,
            sync: { connection: "connecting", caughtUp: false, firstDownload: { progress: 0 }, firstUpload: null, pending: 0, lastSyncedAt: null, rejected: [] },
          });
      }
      return { ok: true };
    },

    async confirmUpload(accept: boolean) {
      const s = get();
      if (s.status !== "confirm-upload") return;
      if (!accept) return set({ status: "guest" });
      const pending = (await queued()) || 1;
      set({
        status: "signed-in",
        user: s.user,
        sync: { connection: "connecting", caughtUp: false, firstDownload: { progress: 0 }, firstUpload: { total: pending }, pending, lastSyncedAt: null, rejected: [] },
      });
    },

    async signOut(opts?: { force?: boolean }): Promise<SignOutResult> {
      const s = get();
      if (s.status !== "signed-in") return { ok: false, reason: "failed", message: "Not signed in." };
      const { pending } = s.sync;
      if (pending > 0 && s.sync.connection !== "online" && !opts?.force) return { ok: false, reason: "offline-pending", pending };
      if (pending > 0 && !opts?.force) {
        set({ status: "signing-out", user: s.user, step: "uploading", pending });
        for (let left = pending; left > 0; left = Math.max(0, left - Math.ceil(pending / 4))) {
          set({ status: "signing-out", user: s.user, step: "uploading", pending: left });
          await sleep(450);
        }
      }
      set({ status: "signing-out", user: s.user, step: "server", pending: 0 });
      await sleep(700);
      set({ status: "signing-out", user: s.user, step: "clearing", pending: 0 });
      await wipe();
      await sleep(700);
      set({ status: "guest" });
      return { ok: true };
    },

    async discardAndSignOut() {
      const s = get();
      if (s.status !== "expired") return;
      set({ status: "signing-out", user: s.user, step: "clearing", pending: 0 });
      await wipe();
      await sleep(700);
      set({ status: "guest" });
    },

    dismissRejected(id: string) {
      const s = get();
      if (s.status === "signed-in") patchSync({ rejected: s.sync.rejected.filter((r) => r.id !== id) });
    },

    // ── Knobs for the panel ──
    setState: set,
    patchSync,
    get,
  };

  async function wipe() {
    if (import.meta.env.VITE_FAKE_WIPE === "1" && db?.disconnectAndClear) await db.disconnectAndClear();
  }
}

const fake = createFake();

/** FAKE only: the component sheet's "Fake account" panel drives the states with this. */
export const fakeAccount = {
  knobs: fake.knobs,
  setGuest: () => fake.setState({ status: "guest" }),
  setSignedIn: (patch: Partial<SyncState> = {}) =>
    fake.setState({
      status: "signed-in",
      user: { id: "fake-neo", username: "neo" },
      sync: { connection: "online", caughtUp: true, firstDownload: "done", firstUpload: null, pending: 0, lastSyncedAt: nowIso(), rejected: [], ...patch },
    }),
  setExpired: (pending: number) => fake.setState({ status: "expired", user: { id: "fake-neo", username: "neo" }, pending }),
  setServerDown(down: boolean) {
    fake.knobs.serverDown = down;
    const s = fake.get();
    if (s.status === "signed-in") fake.patchSync({ connection: down ? "offline" : "connecting", caughtUp: false });
  },
  addPending: (n: number) => {
    const s = fake.get();
    if (s.status === "signed-in") fake.patchSync({ pending: s.sync.pending + n });
  },
  addRejected: () => {
    const s = fake.get();
    if (s.status !== "signed-in") return;
    const samples: Omit<RejectedChange, "id" | "at">[] = [
      { what: "Task “Essay draft”", reason: "The deadline is before the start." },
      { what: "Routine “Gym”", reason: "It was edited offline; routines change only online." },
      { what: "Tag “uni”", reason: "A tag with that name already exists." },
    ];
    const pick = samples[s.sync.rejected.length % samples.length]!;
    fake.patchSync({ rejected: [...s.sync.rejected, { ...pick, id: crypto.randomUUID(), at: nowIso() }] });
  },
};
