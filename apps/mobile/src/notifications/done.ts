/**
 * The "Done" button of a reminder's notification: which presses reach here, and once each. What a press
 * does is `tick.ts`, loaded only when there is one: with the app closed, Android runs this file for
 * **every** message that arrives, with no screens, and it must cost next to nothing.
 *
 * Loaded by `index.ts`, so it's there before any screen. A press comes by up to three ways, and
 * Android uses more than one for the same press:
 * - the task: with the app closed or behind. While it runs, Android lets timers and requests go on;
 * - the listener: with the app open, in front or behind;
 * - the last response: a press the task couldn't run for, found when the app opens.
 */
import * as Notifications from "expo-notifications";
import * as TaskManager from "expo-task-manager";
import { AppState } from "react-native";

const TASK = "notification-action";
const DONE = "done";
/** The server names it in every reminder (`REMINDER_CATEGORY` in apps/server/src/push.ts). */
export const REMINDER_CATEGORY = "reminder";

/** The presses taken care of, and how that's going, by notification. A new one with the same name has another date. */
const pressed = new Map<string, Promise<void>>();

function onResponse({ actionIdentifier, notification }: Notifications.NotificationResponse): Promise<void> {
  if (actionIdentifier !== DONE) return Promise.resolve();
  const key = `${notification.request.identifier} ${notification.date}`;
  const before = pressed.get(key);
  if (before) return before;
  // `require`: `import()` would ask Metro for it over the network while developing.
  const { tickFrom } = require("./tick") as typeof import("./tick");
  const now = tickFrom(notification.request, AppState.currentState === "active").then((saved) => {
    if (!saved) pressed.delete(key); // the button is still there: it can be pressed again
  });
  pressed.set(key, now);
  return now;
}

TaskManager.defineTask<Notifications.NotificationTaskPayload>(TASK, async ({ data }) => {
  if (data && "actionIdentifier" in data) await onResponse(data);
});
Notifications.addNotificationResponseReceivedListener((response) => void onResponse(response));
const last = Notifications.getLastNotificationResponse();
if (last) void onResponse(last);

/** Android keeps both, also with the app closed. Called each time it opens, like the channels. */
export async function offerDone(): Promise<void> {
  await Notifications.registerTaskAsync(TASK);
  await Notifications.setNotificationCategoryAsync(REMINDER_CATEGORY, [{ identifier: DONE, buttonTitle: "Done", options: { opensAppToForeground: false } }]);
}
