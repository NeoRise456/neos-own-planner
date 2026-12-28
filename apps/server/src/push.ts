/**
 * Reminders for the phones (PLAN.md §7a): to every signed-in phone of the account, through
 * Google (`fcm.ts`). Google keeps one for a phone without signal until it expires.
 *
 * Sending runs on its own: the round that asked for it never waits, so a slow or broken
 * Google can't delay the desktop's reminders or the next round.
 */
import { setTimeout as sleep } from "node:timers/promises";
import type { Database } from "./db";
import type { DeviceMessage } from "./devices";
import type { Fcm } from "./fcm";

/** The Android channels the app creates (docs/MOBILE.md). One that doesn't exist loses its settings. */
export const CHANNEL = { reminder: "reminders", summary: "summary" } as const;
/** The buttons the app gives a reminder ("Done"). A phone whose app never made it shows the reminder with none. */
export const REMINDER_CATEGORY = "reminder";

/** Waits between tries: about two and a half minutes in all. Google asks for 10 s at least. */
const RETRY_MS = [10_000, 20_000, 40_000, 80_000];
/** Google takes 4 KB a message; a longer title would lose the reminder. */
const TITLE_MAX = 200;
/** On shutdown, how long to wait for the sends in progress (Docker gives 10 s in all). */
const STOP_MS = 5_000;

export interface PushDeps {
  db: Database;
  fcm: Pick<Fcm, "send">;
  now?: () => number;
  /** Rejects when aborted. */
  wait?: (ms: number, signal: AbortSignal) => Promise<unknown>;
}

/** The message as it should be said at an instant (epoch ms); undefined: it no longer applies. */
export type Current = (instant: number) => Promise<DeviceMessage | undefined>;

export type Push = ReturnType<typeof createPush>;

export function createPush({ db, fcm, now = Date.now, wait = (ms, signal) => sleep(ms, undefined, { signal }) }: PushDeps) {
  const running = new Set<Promise<void>>();
  const stopping = new AbortController();
  /** Google refuses the credential. Said once, until a send works again. */
  let refused = false;

  async function toAccount(ownerId: string, message: DeviceMessage, expiresAt: number, current: Current): Promise<void> {
    const phones = await db.query<{ session_id: string }>("SELECT session_id FROM devices WHERE owner_id = $1 AND push_token IS NOT NULL", [ownerId]);
    await Promise.all(phones.map((phone) => toPhone(phone.session_id, ownerId, message, expiresAt, current)));
  }

  async function toPhone(sessionId: string, ownerId: string, first: DeviceMessage, expiresAt: number, current: Current): Promise<void> {
    for (let attempt = 0; ; attempt++) {
      // While it waited, the task may have been ticked, moved or deleted.
      const message = attempt === 0 ? first : await current(now());
      if (message === undefined) return;
      // Read again on every try: it may have signed out, or changed its token, while waiting.
      const token = await liveToken(sessionId, ownerId);
      if (token === undefined) return;
      const result = await fcm.send({ token, expiresAt, ...notificationOf(message) });

      if (result.status === "sent") {
        refused = false;
        return;
      }
      if (result.status === "dead") {
        await db.query("UPDATE devices SET push_token = NULL WHERE session_id = $1 AND push_token = $2", [sessionId, token]);
        return;
      }
      if (result.status === "refused" && result.credential) {
        if (!refused) console.error(`Phone reminders aren't going out: Google refuses FCM_SERVICE_ACCOUNT (${result.reason})`);
        refused = true;
        return;
      }
      const pause = RETRY_MS[attempt];
      const delay = result.status === "retry" && pause !== undefined ? Math.max(pause * (1 + Math.random() / 4), result.waitMs ?? 0) : undefined;
      if (delay === undefined || now() + delay >= expiresAt || stopping.signal.aborted) {
        console.error(`A push for account ${ownerId} wasn't sent: ${result.reason}`);
        return;
      }
      try {
        await wait(delay, stopping.signal);
      } catch {
        return; // the server is stopping
      }
    }
  }

  async function liveToken(sessionId: string, ownerId: string): Promise<string | undefined> {
    const rows = await db.query<{ push_token: string }>(
      `SELECT d.push_token FROM devices d
         JOIN "session" ON "session".id = d.session_id AND "session"."expiresAt" > $3
        WHERE d.session_id = $1 AND d.owner_id = $2 AND d.push_token IS NOT NULL`,
      [sessionId, ownerId, new Date(now()).toISOString()],
    );
    return rows[0]?.push_token;
  }

  return {
    /**
     * Starts sending and returns at once. `expiresAt`: when it stops being useful (epoch ms).
     * `current` is asked before each new try.
     */
    send(ownerId: string, message: DeviceMessage, expiresAt: number, current: Current): void {
      const sending = toAccount(ownerId, message, expiresAt, current)
        .catch((error: unknown) => console.error(`Push failed for account ${ownerId}:`, error instanceof Error ? error.message : "unknown error"))
        .finally(() => running.delete(sending));
      running.add(sending);
    },

    /** Resolves when nothing is being sent or waiting for another try. */
    async idle(): Promise<void> {
      while (running.size > 0) await Promise.all(running);
    },

    /** Gives up on the ones waiting for another try, and lets the sends in progress end. */
    async stop(): Promise<void> {
      stopping.abort();
      const giveUp = new AbortController();
      await Promise.race([this.idle(), sleep(STOP_MS, undefined, { signal: giveUp.signal }).catch(() => {})]);
      giveUp.abort();
    },
  };
}

/**
 * What Google gets: the text of the notification, and only what opens the task when it's
 * tapped. The tag is the reminder's key: it's all that's left of a notification on screen,
 * and the app reads from it which task and moment each one is about, to take away the old ones.
 */
export function notificationOf(message: DeviceMessage) {
  const letters = [...message.title];
  return {
    title: letters.length > TITLE_MAX ? `${letters.slice(0, TITLE_MAX - 1).join("")}…` : message.title,
    body: message.body,
    channel: CHANNEL[message.type],
    ...(message.type === "reminder" && { category: REMINDER_CATEGORY }),
    tag: message.key,
    data: { type: message.type, day: message.day, ...(message.type === "reminder" && { taskId: message.taskId }) },
  };
}
