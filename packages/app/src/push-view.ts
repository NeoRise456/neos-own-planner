/**
 * What the phone says about its reminders (docs/MOBILE.md "Reminders"): when it asks for the
 * permission, and what Settings shows when Android holds something back. No React Native here:
 * the phone passes in what Android told it.
 */
import type { AccountState } from "./account";

/** null: not read yet. "ask": Android still shows its question. "blocked": only its settings change it now. */
export type PushPermission = "granted" | "ask" | "blocked" | null;

/**
 * Whether to ask now: signed in, with everything downloaded, and once per account on this phone.
 * `askedFor`: the account it was already settled for; undefined while that isn't known.
 */
export function asksForReminders(state: AccountState, permission: PushPermission, askedFor: string | null | undefined): boolean {
  return (
    state.status === "signed-in" && state.sync.firstDownload === "done" && permission === "ask" && askedFor !== undefined && askedFor !== state.user.id
  );
}

export interface PushNotice {
  title: string;
  text: string;
  button: string;
  /** What the button does: Android's question, this app's notification settings, or one channel's. */
  opens: "question" | "app" | "reminders" | "summary";
}

/** Settings → Reminders, at the top. Null: nothing to say. `summaryOn`: turned off here, its channel doesn't matter. */
export function pushNotice({ permission, off }: { permission: PushPermission; off: readonly string[] }, summaryOn: boolean): PushNotice | null {
  if (permission === null) return null;
  if (permission === "ask") {
    return { title: "Not turned on yet", text: "This phone hasn't been allowed to show reminders.", button: "Turn on", opens: "question" };
  }
  const button = "Open Android's settings";
  if (permission === "blocked") {
    return { title: "Notifications are off", text: "Android doesn't let this app show them, so no reminder appears on this phone.", button, opens: "app" };
  }
  const reminders = off.includes("reminders");
  const summary = summaryOn && off.includes("summary");
  if (reminders && summary) {
    return { title: "Both kinds are off", text: "“Reminders” and “Morning summary” are turned off in Android's settings for this app.", button, opens: "app" };
  }
  if (reminders) return { title: "Reminders are off", text: "“Reminders” is turned off in Android's settings for this app.", button, opens: "reminders" };
  if (summary) return { title: "The morning summary is off", text: "“Morning summary” is turned off in Android's settings for this app.", button, opens: "summary" };
  return null;
}

/** OPPO, realme and OnePlus share a system that limits apps in the background, each on its "Battery usage" page. */
const LIMITS_APPS = ["oppo", "realme", "oneplus"];

export const limitsBackground = (manufacturer: string): boolean => LIMITS_APPS.includes(manufacturer.trim().toLowerCase());
