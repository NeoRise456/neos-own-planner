/**
 * Sends a test reminder to an account's phones and says what Google answered, to find out why
 * one doesn't arrive (`scripts/push-try.ts`). It's the message `push.ts` builds, through the
 * same `fcm.ts`. It only reads the database, and never says a token.
 */
import { addMinutes, clockFor, reminderText, summaryText } from "@planner/core";
import { taskFromRow } from "@planner/data/rows";
import type { Database } from "./db";
import type { DeviceMessage } from "./devices";
import type { Fcm, FcmResult } from "./fcm";
import { notificationOf } from "./push";
import { dayOf } from "./reminders";
import { offsetIn } from "./time-zone";
import { normalizeUsername } from "./username";

export interface PushTry {
  username: string;
  type: DeviceMessage["type"];
  /** A saved task, so a tap opens it. Unset: a made-up one. */
  taskId?: string;
  /** How far away its moment is. Google stops trying then. */
  minutes: number;
  /** Different reminders, one after the other. */
  count: number;
}

interface Phone {
  token: string | null;
  time_zone: string;
  connected_at: string | Date;
  alive: boolean;
}

/** Says each line as it happens. Resolves to whether Google accepted every message for a phone. */
export async function tryPush(db: Database, fcm: Pick<Fcm, "send">, options: PushTry, say: (line: string) => void, now: () => number = Date.now): Promise<boolean> {
  const username = normalizeUsername(options.username);
  const [user] = await db.query<{ id: string }>(`SELECT id FROM "user" WHERE username = $1`, [username]);
  if (!user) throw new Error(`No account named "${username}"`);

  const phones = await db.query<Phone>(
    `SELECT d.push_token AS token, d.time_zone, d.connected_at, "session"."expiresAt" > $2 AS alive
       FROM devices d JOIN "session" ON "session".id = d.session_id
      WHERE d.owner_id = $1 AND d.kind = 'android'
      ORDER BY d.connected_at DESC`,
    [user.id, new Date(now()).toISOString()],
  );
  if (phones.length === 0) say(`"${username}" has no phone: none has opened the app signed in since it last signed out`);

  const messages = phones.length > 0 ? await messagesOf(db, user.id, options, phones[0]!.time_zone, now()) : [];
  let reached = 0;
  let failed = 0;
  for (const [i, phone] of phones.entries()) {
    say(`Phone ${i + 1} (${phone.time_zone}, last registered ${new Date(phone.connected_at).toISOString().slice(0, 16)}Z)`);
    if (!phone.alive) say("  not sent: its session expired, it has to sign in again");
    else if (phone.token === null) say("  not sent: it has no address. Notifications aren't allowed on it, or Google said the app was gone");
    else {
      for (const { message, expiresAt } of messages) {
        const result = await fcm.send({ token: phone.token, expiresAt, ...notificationOf(message) });
        if (result.status === "sent") reached++;
        else failed++;
        say(`  "${message.title}": ${answer(result)}`);
      }
    }
  }
  if (reached > 0) say("Accepted only means Google has it: if it isn't on the screen soon, look at the phone (signal, battery limits, the app's notification settings)");

  const last = await db.query<{ key: string; sent_at: string | Date }>("SELECT key, sent_at FROM reminders_sent WHERE owner_id = $1 ORDER BY sent_at DESC LIMIT 5", [user.id]);
  say(last.length > 0 ? "The last reminders the server sent by itself:" : "The server hasn't sent this account a reminder by itself in two weeks");
  for (const { key, sent_at } of last) say(`  ${new Date(sent_at).toISOString().slice(0, 16)}Z  ${key}`);
  return reached > 0 && failed === 0;
}

async function messagesOf(db: Database, ownerId: string, { type, taskId, minutes, count }: PushTry, timeZone: string, instant: number) {
  const clock = clockFor({ offset: offsetIn(timeZone, instant) }, instant);
  const today = clock.at.slice(0, 10);
  let title = "Test reminder";
  let day = today;
  if (taskId !== undefined) {
    const [row] = await db.query("SELECT * FROM tasks WHERE owner_id = $1 AND id = $2", [ownerId, taskId]);
    if (!row) throw new Error("That task isn't saved in this account");
    const task = taskFromRow(row);
    title = task.title;
    day = dayOf(task) ?? today;
  }
  return Array.from({ length: count }, (_, i): { message: DeviceMessage; expiresAt: number } => {
    const at = addMinutes(clock.at, minutes + i);
    const expiresAt = instant + (minutes + i) * 60_000;
    if (type === "summary") {
      return { message: { type, key: `summary:${today}`, day: today, ...summaryText({ key: "", day: today, tasks: 3, firstAt: at.slice(11), deadlines: 1 }) }, expiresAt };
    }
    const id = taskId ?? "push-try";
    const key = `start:${id}:${at}`;
    const reminder = { key, kind: "start" as const, taskId: id, title: count > 1 ? `${title} ${i + 1} of ${count}` : title, at, firesAt: clock.at };
    return { message: { type, key, kind: "start", taskId: id, day, ...reminderText(reminder, clock) }, expiresAt };
  });
}

function answer(result: FcmResult): string {
  switch (result.status) {
    case "sent":
      return "Google accepted it";
    case "dead":
      return "the app is gone from that phone, or its address changed (UNREGISTERED). Opening the app registers it again";
    case "retry":
      return `${result.reason}. It may pass: the server would try again`;
    case "refused":
      return `${result.reason}. Trying again won't help: it's the credential, the project or the message`;
  }
}

/**
 * Other ways to send the same notification, to compare them on a phone (docs/MOBILE.md
 * "Several waiting without signal"). Remove once one is chosen.
 */
export const SHAPES = ["notification", "proxy", "data", "v2"] as const;
export type Shape = (typeof SHAPES)[number];

/** `fetch`, with the message changed on its way to Google. */
export function shapedFetch(shape: Shape, request: typeof fetch = fetch): typeof fetch {
  if (shape === "notification") return request;
  return async (url, init) => {
    if (!String(url).endsWith("/messages:send")) return request(url, init);
    const { message } = JSON.parse(init!.body as string) as { message: V1Message };
    return request(url, { ...init, body: JSON.stringify({ message: reshape(message, shape) }) });
  };
}

interface V1Message {
  token: string;
  notification: { title: string; body: string };
  data: Record<string, string>;
  android: { ttl: string; notification: { channel_id: string; tag: string } } & Record<string, unknown>;
}

function reshape({ token, notification, data, android }: V1Message, shape: Exclude<Shape, "notification">) {
  const { channel_id, tag } = android.notification;
  switch (shape) {
    // Play services draws it, without starting the app.
    case "proxy":
      return { token, notification, data, android: { ...android, notification: { ...android.notification, proxy: "ALLOW" } } };
    // expo-notifications draws it from these names, in native code.
    case "data":
      return { token, data: { ...data, title: notification.title, message: notification.body, channelId: channel_id }, android: { priority: "HIGH", ttl: android.ttl } };
    // Google's newer format (a preview): not collapsible unless it's asked to.
    case "v2":
      return { token, android_v2: { ttl: android.ttl, data, remote_notification: { notification: { ...notification, channel_id, tag } } } };
  }
}
