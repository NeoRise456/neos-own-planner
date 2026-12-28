/**
 * A reminder that arrives with the app in front. Ours carry only data (docs/MOBILE.md "Reminders"),
 * and those `expo-notifications` draws by itself only when the app isn't in front. The tag stays its
 * name, so the same one replaces the one already on screen.
 *
 * Listens from when this file loads, once per process: Android can rebuild the screen meanwhile.
 */
import { currentAccount } from "@planner/app";
import * as Notifications from "expo-notifications";
import { CHANNELS } from "./push";

Notifications.addNotificationReceivedListener(({ request: { identifier, trigger, content } }) => {
  // What's drawn here comes through again, as a local one.
  if (!trigger || !("type" in trigger) || trigger.type !== "push") return;
  // One with a `notification` in it was already drawn.
  if ("remoteMessage" in trigger && trigger.remoteMessage?.notification) return;
  // Sent just before signing out.
  if (["guest", "signing-out"].includes(currentAccount().status)) return;
  const channelId = content.data?.channelId;
  if (!content.title || typeof channelId !== "string" || !(channelId in CHANNELS)) return;
  Notifications.scheduleNotificationAsync({
    identifier,
    // With the buttons it came with.
    content: { title: content.title, body: content.body, data: content.data, categoryIdentifier: content.categoryIdentifier ?? undefined },
    trigger: { channelId },
  }).catch((e) => console.warn("A reminder couldn't be shown", e));
});
