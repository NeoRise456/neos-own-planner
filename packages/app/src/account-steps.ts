/**
 * The account behind `account.ts`: signing in and out, and the state the screens show.
 *
 * Who does what:
 * - The app's backend (`account-backend.ts`) keeps the session token, talks to the server and
 *   reports the sync status and the end of a session.
 * - The database says whose data this is and what the server refused (`localAccount`,
 *   packages/data). Owner and no session = expired. Session and no owner = the question
 *   before the first upload is still to be answered, also after closing the app.
 * - This file puts both together, and orders the steps so that closing the app at any point
 *   never mixes two accounts or leaves half a sign-out (EDGE-CASES.md C1–C13). There's one
 *   copy of it, for every app.
 */
import { type LocalAccount, type RefusedChange, localAccount } from "@planner/data";
import type { DataContextValue } from "@planner/data/react";
import {
  type AccountActions,
  type AccountStore,
  type AccountUser,
  type RejectedChange,
  type SignInResult,
  type SignOutResult,
  type SyncState,
  accountStore,
} from "./account";
import type { AccountBackend, AccountDb, SyncReport } from "./account-backend";

/** Signing out gives up when the server takes nothing more for this long. */
const UPLOAD_STUCK_MS = 30_000;

const NOTHING_YET: SyncReport = { connection: "connecting", caughtUp: false, synced: false, progress: null, pending: 0, lastSyncedAt: null };

const KIND: Record<string, string> = {
  tasks: "Task",
  tags: "Tag",
  routines: "Routine",
  routine_entries: "Routine task",
  protocols: "Protocol",
  settings: "Settings",
};

function rejectedOf(change: RefusedChange): RejectedChange {
  const kind = KIND[change.table] ?? "Change";
  return { id: change.id, what: change.title ? `${kind} “${change.title}”` : kind, reason: change.reason, at: change.at };
}

const words = (e: unknown) => (e instanceof Error ? e.message : String(e));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * The account's actions, for one app. `D`: the database its backend needs, which must be the one
 * the app passes to `attach`.
 */
export function createAccount<D extends AccountDb>(backend: AccountBackend<D>, store: AccountStore = accountStore): AccountActions {
  const { get, set } = store;
  let attached = false;
  let db: D | null = null;
  let local: LocalAccount | null = null;

  let report = NOTHING_YET;
  let rejected: RejectedChange[] = [];
  let firstUploadTotal: number | null = null;
  /**
   * After a new sign-in, until it first connects: PowerSync still remembers the previous
   * account's last sync, which must not pass for this one's first download.
   */
  let brandNew = false;
  /** Nothing of this data may have been sent yet. */
  let undoable = false;
  let undoing = false;
  /** While a sign-in waits for the server's answer. */
  let cancelAsking: (() => void) | null = null;

  // ── The state while signed in ──

  function syncState(): SyncState {
    const synced = report.synced && !brandNew;
    return {
      connection: report.connection,
      caughtUp: report.caughtUp && synced,
      firstDownload: synced ? "done" : { progress: report.progress },
      firstUpload: firstUploadTotal === null ? null : { total: firstUploadTotal },
      pending: report.pending,
      canUndo: undoable && !report.synced && report.progress === null,
      lastSyncedAt: synced && report.lastSyncedAt !== null ? new Date(report.lastSyncedAt).toISOString() : null,
      rejected,
    };
  }

  /** Shows the latest report, in the states that have something to show of it. */
  function refresh() {
    const s = get();
    if (s.status === "signed-in") set({ ...s, sync: syncState() });
    else if (s.status === "expired" && s.pending !== report.pending) set({ ...s, pending: report.pending });
    else if (s.status === "signing-out" && s.step === "uploading") set({ ...s, pending: report.pending });
  }

  function onReport(next: SyncReport) {
    report = next;
    if (next.connection === "online") brandNew = false;
    if (undoable && (next.synced || next.progress !== null)) {
      undoable = false;
      void local?.claimIsFinal().catch((e) => console.error("The account's data wasn't marked as received", e));
    }
    if (firstUploadTotal !== null && next.pending === 0) {
      firstUploadTotal = null;
      void local?.firstUploadDone().catch((e) => console.error("The first upload's end wasn't saved", e));
    }
    refresh();
  }

  function onExpired() {
    const s = get();
    if (s.status === "signed-in" || (s.status === "signing-out" && s.step === "uploading"))
      set({ status: "expired", user: s.user, pending: report.pending });
  }

  function onUploadStarts() {
    undoable = false;
    refresh();
  }

  async function connect(user: AccountUser) {
    set({ status: "signed-in", user, sync: syncState() });
    await backend.connect(db!);
  }

  // ── Signing in ──

  /** From now on this data is this user's. */
  async function claim(user: AccountUser, total: number | null) {
    undoable = backend.marksFirstUpload === true;
    firstUploadTotal = total;
    await local!.claim(user, total, undoable);
  }

  /** A session on data that's nobody's yet: ask first, unless there's nothing to ask about. */
  async function joinData(user: AccountUser) {
    brandNew = true;
    const counts = await local!.counts();
    if (Object.values(counts).some((n) => n > 0)) return set({ status: "confirm-upload", user, local: counts });
    await claim(user, null);
    await connect(user);
  }

  async function signIn(username: string, password: string): Promise<SignInResult> {
    const before = get();
    if (before.status !== "guest" && before.status !== "expired") return { ok: false, reason: "unknown", message: "Already signed in." };
    if (!db || !local) return { ok: false, reason: "unknown", message: "There's no database to sync." };
    const name = username.trim();
    set({ status: "signing-in", username: name });
    const back = () => set(before.status === "expired" ? { ...before, pending: report.pending } : before);
    const stop = new AbortController();
    cancelAsking = () => {
      cancelAsking = null;
      stop.abort();
      back();
    };
    try {
      const owner = await local.owner();
      const answer = await backend.signIn({ username: name, password, owner: owner?.userId ?? null, stop: stop.signal });
      // Cancelled: the state is no longer this sign-in's to change.
      if (stop.signal.aborted) return { ok: false, reason: "cancelled" };
      cancelAsking = null;
      if (answer.result === "ok") {
        if (owner) {
          // The same account again: what was waiting just uploads.
          await local.claim(answer.user, null);
          await connect(answer.user);
        } else await joinData(answer.user);
        return { ok: true };
      }
      back();
      if (answer.result === "other-account") return { ok: false, reason: "other-account", owner: owner?.username ?? "" };
      const { result: reason, ...rest } = answer;
      return { ok: false, reason, ...rest } as SignInResult;
    } catch (e) {
      if (stop.signal.aborted) return { ok: false, reason: "cancelled" };
      cancelAsking = null;
      console.error("Signing in failed", e);
      if (get().status === "signing-in") back();
      return { ok: false, reason: "unknown", message: words(e) };
    }
  }

  async function confirmUpload(accept: boolean): Promise<void> {
    const s = get();
    if (s.status !== "confirm-upload") return;
    if (!accept) {
      await backend.signOut(null);
      return set({ status: "guest" });
    }
    await claim(s.user, report.pending > 0 ? report.pending : null);
    await connect(s.user);
  }

  async function undoSignIn(): Promise<void> {
    const s = get();
    if (s.status !== "signed-in" || !s.sync.canUndo || undoing) return;
    undoing = true;
    // Asked in the database once nothing else can change it: a request may be leaving right now.
    let undone = false;
    try {
      await backend.signOut(db);
      undone = await local!.undoClaim();
    } catch (e) {
      console.error("Undoing the sign-in failed", e);
    }
    undoing = false;
    undoable = false;
    if (!undone) return set({ status: "expired", user: s.user, pending: report.pending });
    firstUploadTotal = null;
    set({ status: "guest" });
  }

  // ── Signing out ──

  /** Counted in the queue itself: the report may be a moment behind, and this decides a wipe. */
  async function waiting(): Promise<number> {
    const row = await db!.getOptional<{ n: number }>("SELECT count(*) AS n FROM ps_crud");
    return Number(row?.n ?? 0);
  }

  /** From here there's no way back: ends the session and deletes the data. */
  async function leave(user: AccountUser) {
    set({ status: "signing-out", user, step: "server", pending: 0 });
    await local!.markSigningOut();
    await backend.signOut(db);
    set({ status: "signing-out", user, step: "clearing", pending: 0 });
    await db!.disconnectAndClear();
    rejected = [];
    firstUploadTotal = null;
    set({ status: "guest" });
  }

  /** Waits until everything is on the server; says why if that can't be. */
  async function uploadAll(user: AccountUser): Promise<SignOutResult> {
    let left = await waiting();
    set({ status: "signing-out", user, step: "uploading", pending: left });
    let lowest = left;
    let movedAt = Date.now();
    while (left > 0) {
      await sleep(150);
      left = await waiting();
      if (get().status === "expired") return { ok: false, reason: "failed", message: "Your session ended. Sign in again to upload your changes." };
      const stopped: SignOutResult | null =
        report.connection === "offline"
          ? { ok: false, reason: "offline-pending", pending: left }
          : Date.now() - movedAt > UPLOAD_STUCK_MS
            ? { ok: false, reason: "failed", message: "The server isn't taking your changes. Try again in a while." }
            : null;
      if (stopped && left > 0) {
        set({ status: "signed-in", user, sync: syncState() });
        return stopped;
      }
      if (left < lowest) {
        lowest = left;
        movedAt = Date.now();
      }
    }
    return { ok: true };
  }

  async function signOut(opts?: { force?: boolean }): Promise<SignOutResult> {
    const s = get();
    if (s.status !== "signed-in") return { ok: false, reason: "failed", message: "Not signed in." };
    try {
      const pending = await waiting();
      if (pending > 0 && !opts?.force) {
        if (report.connection !== "online") return { ok: false, reason: "offline-pending", pending };
        const uploaded = await uploadAll(s.user);
        if (!uploaded.ok) return uploaded;
      }
      await leave(s.user);
      return { ok: true };
    } catch (e) {
      console.error("Signing out failed", e);
      return { ok: false, reason: "failed", message: words(e) };
    }
  }

  async function discardAndSignOut(): Promise<void> {
    const s = get();
    if (s.status === "expired") await leave(s.user);
  }

  // ── Opening ──

  async function open(data: D) {
    db = data;
    local = localAccount(data);
    data
      .query<RefusedChange>(local.refused())
      .differentialWatch({ rowComparator: { keyBy: (r) => r.id, compareBy: (r) => JSON.stringify(r) } })
      .registerListener({
        onStateChange: (state) => {
          if (state.isLoading || state.error) return;
          rejected = state.data.map(rejectedOf);
          refresh();
        },
      });
    await backend.follow(data, { report: onReport, expired: onExpired, uploadStarts: onUploadStarts });

    const owner = await local.owner();
    let unreadable = false;
    const session = await backend.openSession().catch((e) => {
      console.error("The stored session couldn't be read", e);
      unreadable = true;
      return null;
    });
    if (!owner) return session ? joinData(session) : set({ status: "guest" });

    const user: AccountUser = { id: owner.userId, username: owner.username };
    firstUploadTotal = owner.firstUploadTotal;
    undoable = owner.undoable;
    if (owner.signingOut) return leave(user);
    if (session?.id === owner.userId) return connect(user);
    if (session) await backend.signOut(null); // someone else's: never use it here
    // The app closed while a sign-in was being undone (or it ended before anything was sent).
    else if (!unreadable && undoable && (await local.undoClaim())) {
      undoable = false;
      firstUploadTotal = null;
      return set({ status: "guest" });
    }
    set({ status: "expired", user, pending: report.pending });
  }

  return {
    attach(data: DataContextValue) {
      if (attached) return;
      attached = true;
      if (!data.db) return set({ status: "guest" });
      open(data.db as unknown as D).catch((e) => {
        console.error("Opening the account failed", e);
        if (get().status === "loading") set({ status: "guest" });
      });
    },
    signIn,
    cancelSignIn: () => cancelAsking?.(),
    undoSignIn,
    confirmUpload,
    signOut,
    discardAndSignOut,
    dismissRejected(id: string) {
      void local?.dismissRefused(id).catch((e) => console.error("Dismissing the change failed", e));
    },
  };
}
