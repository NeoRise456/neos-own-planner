/**
 * The account's backend (`AccountBackend`) for the apps that sync from TypeScript: the phone, and
 * later the web. What the desktop does in Rust (`apps/desktop/src-tauri/src/{account,sync}.rs`),
 * with the same rules. Each app passes its own PowerSync database, its `fetch` and a safe place
 * for the session; PowerSync's packages are never imported here, because their versions differ.
 */
import { localAccount } from "@planner/data";
import type { AccountBackend, AccountDb, AccountListener } from "./account-backend";
import { type HttpFetch, NOT_UNDERSTOOD, type PushDevice, answeredWith, isOk, refusal, syncServer } from "./sync-server";
import { type StatusFollower, type StatusSource, followStatus } from "./sync-status";
import { type Session, type UploadQueue, sendOldest } from "./sync-upload";

/** What this needs from a PowerSync database (`@powersync/common` 2.x), besides the reads and writes. */
export interface SyncEngine extends StatusSource, UploadQueue {
  /** Resolves only once connected, or on the first failure. Called again, it replaces the connection. */
  connect(connector: SyncConnector): Promise<void>;
  /** Resolves once nothing of sync is running. */
  disconnect(): Promise<void>;
}
export type SyncDb = AccountDb & SyncEngine;

/** PowerSync's `PowerSyncBackendConnector`. */
export interface SyncConnector {
  fetchCredentials(): Promise<{ endpoint: string; token: string }>;
  uploadData(): Promise<void>;
}

/** Where the session is kept, encrypted by the system. */
export interface SessionStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
}

export interface SyncBackendOptions {
  /** Our server and the PowerSync Service, without a "/" at the end. */
  apiUrl: string;
  syncUrl: string;
  /** The database's file name: there's one session per file and server, so two copies never share it. */
  database: string;
  store: SessionStore;
  fetch: HttpFetch;
}

export interface SyncBackend extends AccountBackend<SyncDb> {
  /** The app is in front again after this long: a connection from before may be dead without knowing it. */
  wake(awayMs: number): void;
  /**
   * Tells the server where to send this phone's reminders. Resolves to whether it knows: false with no
   * session, or when it has just ended. Rejects when it couldn't be asked: worth another try later.
   */
  registerPush(device: PushDevice): Promise<boolean>;
}

/** Away for longer than this, the connection isn't trusted: another one is opened. */
export const STALE_AFTER_MS = 60_000;

/** PowerSync tries again 5 s after a failure. Failures in a row wait longer, up to 30 s in total. */
const RETRY_MS = 5_000;
const MAX_RETRY_MS = 30_000;

export function createSyncBackend({ apiUrl, syncUrl, database, store, fetch }: SyncBackendOptions): SyncBackend {
  const server = syncServer(apiUrl, fetch);
  const key = `${database}@${apiUrl}`.replace(/[^\w.-]/g, "_");

  let session: Session | null = null;
  let listener: AccountListener | null = null;
  let status: StatusFollower | null = null;
  /** The database that should be syncing, and what stops the connection it has now. */
  let syncing: { db: SyncDb; stop: AbortController } | null = null;
  const downloads = retries();
  const uploads = retries();

  // ── The session ──

  /** One at a time, in order: a late deletion must not take away a session signed in after it. */
  let storing: Promise<unknown> = Promise.resolve();
  function stored<T>(work: () => Promise<T>): Promise<T> {
    const run = storing.then(work);
    storing = run.catch(() => {});
    return run;
  }

  /** From this call on nothing uses the session; it resolves once it's also gone from the store. */
  function forget(): Promise<void> {
    session = null;
    return stored(() => store.delete(key).catch(() => store.set(key, ""))).catch(() => {
      console.error("The stored session wasn't deleted");
    });
  }

  /**
   * The session, only if this device's data is that user's: the one gate between a database and
   * an account, asked before every download and every upload (EDGE-CASES.md C1, C2).
   */
  async function sessionOf(db: SyncDb): Promise<Session> {
    const owner = await db.getOptional<{ user_id: string }>("SELECT user_id FROM account_owner WHERE id = 'owner'");
    if (!session) throw new Error("Not signed in.");
    if (owner?.user_id !== session.user.id) throw new Error("This device's data doesn't belong to the signed-in account.");
    return session;
  }

  /**
   * The server ended this session: forget it, say so, and stop. Nothing is deleted. A late
   * answer about an old token doesn't end a newer session.
   */
  function ended(which: Session): Error {
    if (session?.token === which.token) {
      void forget();
      // Not waited for: this runs inside the very work that has to stop.
      void stop();
      listener?.expired();
    }
    return new Error("The session has ended.");
  }

  // ── The connection ──

  function start(db: SyncDb): void {
    syncing?.stop.abort();
    const stop = new AbortController();
    syncing = { db, stop };
    downloads.reset();
    uploads.reset();
    status?.uploadsFailing(false);
    // Not waited for: it doesn't resolve until it's connected, and offline that can take days.
    db.connect(connector(db, stop.signal)).catch((e) => console.error("Connecting failed", e));
  }

  async function stop(): Promise<void> {
    const was = syncing;
    syncing = null;
    was?.stop.abort();
    await was?.db.disconnect();
  }

  function connector(db: SyncDb, stopped: AbortSignal): SyncConnector {
    const unlessStopped = () => {
      if (stopped.aborted) throw new Error("Syncing was stopped.");
    };
    return {
      async fetchCredentials() {
        await downloads.wait(stopped);
        try {
          unlessStopped();
          const current = await sessionOf(db);
          const answer = await server.syncToken(current.token, stopped);
          if (answer.status === 401) throw ended(current);
          if (!isOk(answer.status)) throw new Error(answeredWith(answer.status));
          const token = (answer.body as { token?: unknown } | undefined)?.token;
          if (typeof token !== "string") throw new Error(NOT_UNDERSTOOD);
          unlessStopped();
          downloads.reset();
          uploads.reset(); // the server is back: what waits to be sent doesn't wait more
          return { endpoint: syncUrl, token };
        } catch (e) {
          if (!stopped.aborted) downloads.failed();
          throw e;
        }
      },

      async uploadData() {
        await uploads.wait(stopped);
        try {
          unlessStopped();
          const local = localAccount(db);
          const first = (await local.owner())?.undoable === true;
          // PowerSync uploads without waiting for its connection. The first time it's waited for,
          // so that with no connection nothing leaves and signing in can still be undone.
          if (first) await connected(db, stopped);
          unlessStopped();
          const current = await sessionOf(db);
          if (first) {
            await local.claimIsFinal();
            listener?.uploadStarts();
            unlessStopped();
          }
          await sendOldest(db, server, current, ended, stopped);
          uploads.reset();
          if (!stopped.aborted) status?.uploadsFailing(false);
        } catch (e) {
          if (!stopped.aborted) {
            uploads.failed();
            status?.uploadsFailing(true);
          }
          throw e;
        }
      },
    };
  }

  return {
    marksFirstUpload: true,

    async follow(db, to) {
      listener = to;
      status = await followStatus(db, to.report);
    },

    async openSession() {
      const text = await stored(() => store.get(key)).catch(() => {
        throw new Error("The stored session couldn't be read.");
      });
      session = parseSession(text);
      return session?.user ?? null;
    },

    async signIn({ username, password, owner, stop }) {
      if (stop.aborted) return { result: "cancelled" };
      const answer = await server.signIn(username, password).catch(() => null);
      if (!answer) return { result: "unreachable" };
      const refused = refusal(answer.status, answer.header("x-retry-after"));
      if (refused) return refused;

      const user = (answer.body as { user?: { id?: unknown; username?: unknown } } | undefined)?.user;
      const next = asSession({ user, token: answer.header("set-auth-token") });
      if (!next) return { result: "unknown", message: NOT_UNDERSTOOD };
      if (stop.aborted) {
        await server.endSession(next.token);
        return { result: "cancelled" };
      }
      if (owner !== null && owner !== next.user.id) {
        await server.endSession(next.token);
        return { result: "other-account" };
      }
      try {
        const text = JSON.stringify(next);
        // A store that can't read what it had may take it once the old one is gone.
        await stored(async () => {
          await store.set(key, text).catch(() => store.delete(key).then(() => store.set(key, text)));
          // Here, before another sign-in can store its own.
          if (stop.aborted) await store.delete(key);
        });
      } catch {
        await server.endSession(next.token);
        return { result: "unknown", message: "The session couldn't be kept on this device." };
      }
      if (stop.aborted) {
        await server.endSession(next.token);
        return { result: "cancelled" };
      }
      session = next;
      return { result: "ok", user: next.user };
    },

    async connect(db) {
      await sessionOf(db);
      start(db);
    },

    async signOut(db) {
      const was = session;
      // First, so there's nothing to connect with while it stops.
      const forgotten = forget();
      await stop();
      await db?.disconnect();
      await forgotten;
      if (was) await server.endSession(was.token);
    },

    async registerPush(device) {
      const current = session;
      if (!current) return false;
      const answer = await server.pushDevice(current.token, device);
      if (answer.status === 401) {
        ended(current);
        return false;
      }
      if (!isOk(answer.status)) throw new Error(answeredWith(answer.status));
      // Signed out meanwhile: the server forgets the phone along with the session.
      return session?.token === current.token;
    },

    wake(awayMs) {
      if (!syncing || !session) return;
      const stale = awayMs >= STALE_AFTER_MS;
      if (!stale && status?.current()?.connection !== "offline") return;
      if (stale) status?.distrust();
      start(syncing.db);
    },
  };
}

function asSession(value: { user?: { id?: unknown; username?: unknown }; token?: unknown } | null): Session | null {
  const { user, token } = value ?? {};
  if (typeof user?.id !== "string" || typeof user.username !== "string" || typeof token !== "string" || !token) return null;
  return { user: { id: user.id, username: user.username }, token };
}

function parseSession(text: string | null): Session | null {
  if (!text) return null;
  try {
    return asSession(JSON.parse(text));
  } catch {
    return null;
  }
}

/** Resolves once PowerSync is connected, or syncing is stopped. */
function connected(db: StatusSource, stopped: AbortSignal): Promise<void> {
  if (db.currentStatus.connected || stopped.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      unlisten();
      stopped.removeEventListener("abort", done);
      resolve();
    };
    const unlisten = db.registerListener({ statusChanged: (s) => void (s.connected && done()) });
    stopped.addEventListener("abort", done);
  });
}

/** How much longer than PowerSync's own wait to hold the next try, after failures in a row. */
function retries() {
  let failures = 0;
  let wake: (() => void) | null = null;
  return {
    failed() {
      failures++;
    },
    /** Also ends a wait. */
    reset() {
      failures = 0;
      wake?.();
    },
    wait(stopped: AbortSignal): Promise<void> {
      const total = Math.min(MAX_RETRY_MS, RETRY_MS * 2 ** Math.max(0, failures - 1));
      if (total <= RETRY_MS || stopped.aborted) return Promise.resolve();
      return new Promise((resolve) => {
        const done = () => {
          clearTimeout(timer);
          stopped.removeEventListener("abort", done);
          if (wake === done) wake = null;
          resolve();
        };
        const timer = setTimeout(done, total - RETRY_MS);
        wake = done;
        stopped.addEventListener("abort", done);
      });
    },
  };
}
