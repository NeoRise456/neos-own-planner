import "./in-front";
import { useTappedNotifications } from "./open";
import { useTidyNotifications } from "./tidy";

/** What the app does with its notifications. Once, in the root layout, inside the account's layer. */
export function NotificationsLayer() {
  useTappedNotifications();
  useTidyNotifications();
  return null;
}
