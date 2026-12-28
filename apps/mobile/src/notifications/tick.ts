/**
 * Ticks the task of a reminder whose "Done" was pressed (`done.ts`), also with no screens. The
 * notification goes only once it's saved, so one that disappears is always done.
 */
import { currentAccount, readNotice, tickReminder, untilAccountRead, untilInStep, untilSent, STALE_AFTER_MS } from "@planner/app";
import type { Db } from "@planner/data";
import * as Notifications from "expo-notifications";
import { phoneBackend } from "@/data/account-backend";
import { openData } from "@/data/db";
import { account } from "@/lib/account";

/**
 * With the app closed or behind, Android may stop this code some 10 s after the press.
 * A task that isn't here is looked for within that; what couldn't be sent goes up on the next opening.
 */
const LOOK_MS = 8_000;
const SEND_MS = 20_000;
const READ_MS = 5_000;

const NOT_HERE = "Not ticked: it hasn't reached this phone yet. Tap to open it.";
const FAILED = "Not ticked: it couldn't be saved. Tap to open it.";

/** `front`: the app is on screen, so its connection is alive and nothing stops it. Resolves to whether the notification was dealt with; never rejects. */
export async function tickFrom({ identifier, content }: Notifications.NotificationRequest, front: boolean): Promise<boolean> {
  const notice = readNotice(content.data);
  if (notice?.type !== "reminder") return true;
  const pressedAt = Date.now();
  try {
    const data = await openData();
    if (!data.db || !data.repos) throw new Error(data.unavailable);
    // The same start as with screens, which come later or not at all: it's done once per process.
    account.attach(data);
    // Behind, the connection may be long dead. One that's just starting takes no notice.
    if (!front) phoneBackend.wake(STALE_AFTER_MS);
    await untilAccountRead(READ_MS);

    // Signed out just now: its task isn't this phone's any more.
    if (["guest", "signing-out"].includes(currentAccount().status)) {
      await Notifications.dismissNotificationAsync(identifier);
      return true;
    }
    const db = data.db as unknown as Db;
    // To the second, which is how PowerSync keeps it.
    const since = front ? 0 : Math.floor(pressedAt / 1_000) * 1_000;
    const outcome = await tickReminder(notice, { db, repos: data.repos, inStep: () => untilInStep(LOOK_MS, since) });
    if (outcome === "not-here") {
      await say(NOT_HERE);
      return true;
    }
    await Notifications.dismissNotificationAsync(identifier);
    if (outcome === "ticked" && !front) await untilSent(db, SEND_MS);
    return true;
  } catch (e) {
    console.error("A reminder's Done failed", e);
    await say(FAILED, content.categoryIdentifier ?? undefined).catch(() => {});
    return false;
  }

  /** In place of the reminder, under its name. A tap still opens the task. */
  function say(body: string, categoryIdentifier?: string) {
    return Notifications.scheduleNotificationAsync({
      identifier,
      content: { title: content.title, body, data: content.data, categoryIdentifier },
      trigger: { channelId: "reminders" },
    });
  }
}
