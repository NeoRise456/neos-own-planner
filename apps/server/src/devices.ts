/**
 * The account's devices (PLAN.md §7a). The desktops connected right now, each through one open
 * WebSocket: one that isn't connected gets nothing, and nothing is kept for it. The phones
 * only register; what they get goes through Google (`push.ts`).
 */
import type { ReminderKind } from "@planner/core";
import type { Database } from "./db";

/** What the server sends to a device, as JSON text. */
export type DeviceMessage =
  /** `day`: where to look for the task. One of a routine isn't stored until it's touched, so its id isn't enough. */
  | { type: "reminder"; key: string; kind: ReminderKind; taskId: string; day: string; title: string; body: string }
  | { type: "summary"; key: string; day: string; title: string; body: string };

export interface Device {
  /** The session it signed in with: one session = one device. */
  sessionId: string;
  ownerId: string;
  kind: "desktop";
  timeZone: string;
}

/** A phone: `pushToken` is null while it isn't allowed to show notifications. */
export interface PushDevice {
  sessionId: string;
  ownerId: string;
  timeZone: string;
  pushToken: string | null;
}

/** Records the phone, or what changed in it, and takes its token from any other session. */
export async function registerPushDevice(db: Database, device: PushDevice, instant = Date.now()): Promise<void> {
  try {
    await db.transaction(async (tx) => {
      // The phone moved to another account, or signed in again without signing out.
      if (device.pushToken !== null) {
        await tx.query("UPDATE devices SET push_token = NULL WHERE push_token = $1 AND session_id <> $2", [device.pushToken, device.sessionId]);
      }
      await tx.query(
        `INSERT INTO devices (session_id, owner_id, kind, time_zone, connected_at, push_token) VALUES ($1, $2, 'android', $3, $4, $5)
         ON CONFLICT (session_id) DO UPDATE
           SET kind = excluded.kind, time_zone = excluded.time_zone, connected_at = excluded.connected_at, push_token = excluded.push_token`,
        [device.sessionId, device.ownerId, device.timeZone, new Date(instant).toISOString(), device.pushToken],
      );
    });
  } catch (error) {
    // Postgres quotes the values in some errors, and this one ends in the log.
    throw new Error(`Could not register a phone (${(error as { code?: string }).code ?? "no code"})`);
  }
}

/** The open socket. Tests put a plain object here. */
export interface Connection {
  send(text: string): void;
  close(code: number, reason: string): void;
}

/**
 * Why the server closed a socket. 4001: the session ended, don't reconnect. 4002: a newer
 * socket of the same device took its place. 1012: the server is restarting, reconnect.
 */
export const CLOSE = { signedOut: 4001, replaced: 4002, restarting: 1012 } as const;

export type DeviceHub = ReturnType<typeof createDeviceHub>;

export function createDeviceHub(db: Database) {
  const open = new Map<string, { ownerId: string; connection: Connection }>();

  return {
    /** Records the device; `opened` follows once its socket is open. */
    async register(device: Device, instant = Date.now()): Promise<void> {
      await db.query(
        `INSERT INTO devices (session_id, owner_id, kind, time_zone, connected_at) VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (session_id) DO UPDATE SET time_zone = excluded.time_zone, connected_at = excluded.connected_at`,
        [device.sessionId, device.ownerId, device.kind, device.timeZone, new Date(instant).toISOString()],
      );
    },

    /** One socket per device: a reconnect replaces the old one, which may be long dead. */
    opened({ sessionId, ownerId }: Pick<Device, "sessionId" | "ownerId">, connection: Connection): void {
      const previous = open.get(sessionId);
      open.set(sessionId, { ownerId, connection });
      previous?.connection.close(CLOSE.replaced, "replaced");
    },

    /** The late close of a replaced socket must not drop the new one. */
    closed(sessionId: string, connection: Connection): void {
      if (open.get(sessionId)?.connection === connection) open.delete(sessionId);
    },

    /** Sends to every connected device of the account. Returns how many. */
    send(ownerId: string, message: DeviceMessage): number {
      const text = JSON.stringify(message);
      let sent = 0;
      for (const device of open.values()) {
        if (device.ownerId !== ownerId) continue;
        try {
          device.connection.send(text);
          sent++;
        } catch (error) {
          console.error("Could not send to a device:", error);
        }
      }
      return sent;
    },

    /** Closes the sockets whose session ended since they opened (signed out, expired, `user:signout`). */
    async closeEnded(instant = Date.now()): Promise<void> {
      if (open.size === 0) return;
      const connectedBefore = [...open];
      const rows = await db.query<{ id: string }>(`SELECT id FROM "session" WHERE "expiresAt" > $1`, [new Date(instant).toISOString()]);
      const alive = new Set(rows.map((r) => r.id));
      for (const [sessionId, { connection }] of connectedBefore) {
        if (alive.has(sessionId)) continue;
        if (open.get(sessionId)?.connection === connection) open.delete(sessionId);
        connection.close(CLOSE.signedOut, "signed out");
      }
    },

    count: () => open.size,
  };
}
