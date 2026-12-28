/**
 * PowerSync's status read as the account's steps need it (`SyncReport`): the same reading as the
 * desktop's `apps/desktop/src-tauri/src/sync.rs`.
 */
import type { SqlRunner } from "@planner/data";
import type { SyncReport } from "./account-backend";

/** The one stream every device follows (apps/server/powersync/sync-config.yaml). */
const STREAM = "my_data";

/**
 * Renewing the sync token (every 10 minutes) can close the connection and open another at once.
 * That isn't being offline, and must not lock a routine someone is editing.
 */
export const REOPENS_WITHIN_MS = 2_000;

/** What this needs from PowerSync's `SyncStatus`. */
export interface EngineStatus {
  connected: boolean;
  downloadError?: unknown;
  syncStreams?: {
    subscription: { name: string; lastSyncedAt: Date | null };
    progress: { totalOperations: number; downloadedFraction: number } | null;
  }[];
}

export interface StatusSource {
  readonly currentStatus: EngineStatus;
  registerListener(listener: { statusChanged(status: EngineStatus): void }): () => void;
  onChange(handler: { onChange(event: unknown): void }, options: { tables: string[] }): () => void;
}

export interface Seen {
  connected: boolean;
  /** Set until the next successful sync, also while connecting again. */
  failed: boolean;
  /** The last upload didn't get through: downloads and uploads go to two servers. */
  uploadsFailing: boolean;
  progress: number | null;
  lastSyncedAt: number | null;
}

function seenIn(status: EngineStatus, uploadsFailing: boolean): Seen {
  const stream = status.syncStreams?.find((s) => s.subscription.name === STREAM);
  const progress = stream?.progress;
  return {
    connected: status.connected,
    failed: status.downloadError != null,
    uploadsFailing,
    progress: progress && progress.totalOperations > 0 ? progress.downloadedFraction : null,
    lastSyncedAt: stream?.subscription.lastSyncedAt?.getTime() ?? null,
  };
}

/** Follows how the status changes: "connected" and the last sync alone don't say if this connection is in step. */
export class Tracker {
  private before: Pick<Seen, "connected" | "failed" | "lastSyncedAt"> = { connected: false, failed: false, lastSyncedAt: null };
  private up = false;
  private caughtUp = false;
  /** The last sync there was when this connection opened: a later one belongs to it. */
  private syncedBefore: number | null = null;

  read(seen: Seen, pending: number): SyncReport {
    const opened = seen.connected && !this.before.connected;
    const broke = seen.failed && !this.before.failed;
    if (opened) {
      this.up = true;
      this.caughtUp = false;
      this.syncedBefore = this.before.lastSyncedAt;
    }
    if (!seen.connected || (broke && !opened)) this.lost();
    if (seen.uploadsFailing) this.caughtUp = false;
    if (this.up && !seen.uploadsFailing && pending === 0 && seen.lastSyncedAt !== null && seen.lastSyncedAt > (this.syncedBefore ?? -Infinity)) {
      this.caughtUp = true;
    }
    this.before = seen;
    return {
      connection: this.up && !seen.uploadsFailing ? "online" : !this.up && !seen.failed ? "connecting" : "offline",
      caughtUp: this.caughtUp,
      synced: seen.lastSyncedAt !== null,
      progress: seen.progress,
      pending,
      lastSyncedAt: seen.lastSyncedAt,
    };
  }

  /** This connection no longer counts, whatever PowerSync says: only a new one will. */
  lost(): void {
    this.up = false;
    this.caughtUp = false;
  }
}

/** It was in step and is now connecting again, with nothing having failed. */
export function reopening(status: SyncReport, told: SyncReport | null): boolean {
  return told !== null && told.caughtUp && !status.caughtUp && status.connection !== "offline";
}

const same = (a: SyncReport, b: SyncReport) =>
  a.connection === b.connection &&
  a.caughtUp === b.caughtUp &&
  a.synced === b.synced &&
  a.progress === b.progress &&
  a.pending === b.pending &&
  a.lastSyncedAt === b.lastSyncedAt;

export interface StatusFollower {
  /** The latest told. */
  current(): SyncReport | null;
  uploadsFailing(failing: boolean): void;
  /** The device was asleep: what it knew no longer counts, and says so at once. */
  distrust(): void;
}

/** Reports the status now (before it resolves) and at every change, connected or not. */
export async function followStatus(db: SqlRunner & StatusSource, report: (status: SyncReport) => void): Promise<StatusFollower> {
  const tracker = new Tracker();
  let failing = false;
  let told: SyncReport | null = null;
  let reopeningSince: number | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  // Every status is read, in order: a connection that closed and opened while the queue was
  // being counted is another connection.
  let unread: Seen[] = [];
  let reading: Promise<void> | null = null;

  function read(status: EngineStatus = db.currentStatus): Promise<void> {
    unread.push(seenIn(status, failing));
    return (reading ??= readAll().finally(() => {
      reading = null;
    }));
  }

  async function readAll() {
    while (unread.length > 0) {
      let pending: number;
      try {
        const row = await db.getOptional<{ n: number }>("SELECT count(*) AS n FROM ps_crud");
        pending = Number(row?.n ?? 0);
      } catch (e) {
        console.error("Counting the changes to upload failed", e);
        return; // what's unread is read with the next change
      }
      const batch = unread;
      unread = [];
      let status: SyncReport | null = null;
      for (const seen of batch) status = tracker.read(seen, pending);
      if (status) tell(status);
    }
  }

  function tell(status: SyncReport) {
    clearTimeout(timer);
    if (reopening(status, told)) {
      reopeningSince ??= Date.now();
      const left = reopeningSince + REOPENS_WITHIN_MS - Date.now();
      if (left > 0) {
        status = { ...status, connection: "online", caughtUp: true };
        timer = setTimeout(() => void read(), left);
      }
    } else reopeningSince = null;
    if (told && same(told, status)) return;
    told = status;
    report(status);
  }

  db.registerListener({ statusChanged: (status) => void read(status) });
  db.onChange({ onChange: () => void read() }, { tables: ["ps_crud"] });
  await read();

  return {
    current: () => told,
    uploadsFailing(now) {
      if (failing === now) return;
      failing = now;
      void read();
    },
    distrust() {
      tracker.lost();
      if (told) told = { ...told, caughtUp: false };
      void read();
    },
  };
}
