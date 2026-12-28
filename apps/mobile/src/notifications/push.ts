/**
 * Reminders on this phone (docs/MOBILE.md "Reminders"): the server decides and sends them through
 * Google, and Android draws them with the app closed. Here: Android's channels, whether it lets the
 * app show anything, and telling the server where this phone is. Screens read `usePush()`.
 *
 * The server is told when the app opens signed in, and when the permission, Google's token or the
 * time zone change. If it can't be reached, again as soon as sync connects or the app comes back.
 */
import { currentAccount, onAccountChange } from "@planner/app";
import * as Notifications from "expo-notifications";
import { AppState } from "react-native";
import { create } from "zustand";
import { phoneBackend } from "@/data/account-backend";
import { offerDone } from "./done";

/** The server names them in every message (`CHANNEL` in apps/server/src/push.ts). Once made, only Android's settings change them. */
export const CHANNELS = { reminders: "Reminders", summary: "Morning summary" } as const;
export type Channel = keyof typeof CHANNELS;

interface PushState {
  /** null until it's read. "ask": Android still shows its question. "blocked": only its settings change it now. */
  permission: "granted" | "ask" | "blocked" | null;
  /** Turned off by hand in Android, with a long press on a notification. */
  off: Channel[];
}

export const usePush = create<PushState>(() => ({ permission: null, off: [] }));

const signedIn = () => currentAccount().status === "signed-in";

async function makeChannels(): Promise<void> {
  const { AndroidImportance: importance, AndroidNotificationVisibility: visibility } = Notifications;
  // PRIVATE: whether the lock screen shows the title is Android's own setting.
  const common = { lockscreenVisibility: visibility.PRIVATE, showBadge: false };
  await Notifications.setNotificationChannelAsync("reminders", { ...common, name: CHANNELS.reminders, description: "Before a task starts and before its deadline", importance: importance.HIGH });
  await Notifications.setNotificationChannelAsync("summary", { ...common, name: CHANNELS.summary, description: "The day, once each morning", importance: importance.DEFAULT });
}

/** Reads what Android allows, then tells the server if it isn't up to date. */
export async function refreshPush(): Promise<void> {
  const { granted, canAskAgain } = await Notifications.getPermissionsAsync();
  const channels = await Notifications.getNotificationChannelsAsync();
  const off = channels.filter((c) => c.importance === Notifications.AndroidImportance.NONE).map((c) => c.id as Channel);
  usePush.setState({ permission: granted ? "granted" : canAskAgain ? "ask" : "blocked", off: off.filter((id) => id in CHANNELS) });
  await register();
}

/** Android's question. Resolves to whether it lets the app show notifications. */
export async function askPermission(): Promise<boolean> {
  await Notifications.requestPermissionsAsync();
  await refreshPush();
  return usePush.getState().permission === "granted";
}

/** What the server knows, so it's told once per opening and at every change. */
let known = "";
let registering: Promise<void> | null = null;

/** One at a time; what changes meanwhile goes in the next one. */
function register(): Promise<void> {
  return (registering ??= tell()
    .catch((e) => console.warn("The server doesn't know where to send this phone's reminders yet:", e instanceof Error ? e.message : e))
    .finally(() => (registering = null)));
}

async function tell(): Promise<void> {
  const account = currentAccount();
  const { permission } = usePush.getState();
  if (account.status !== "signed-in" || permission === null) return;
  const token = permission === "granted" ? String((await Notifications.getDevicePushTokenAsync()).data) : null;
  const device = { token, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone };
  const now = JSON.stringify([account.user.id, device]);
  if (now === known) return;
  if (await phoneBackend.registerPush(device)) known = now;
}

/** Once, when the app starts. */
export function startPush(): () => void {
  void makeChannels()
    // Without it reminders work the same, with no button.
    .then(() => offerDone().catch((e) => console.warn("Reminders have no \"Done\" button", e)))
    .then(refreshPush)
    .catch((e) => console.error("Reminders couldn't be set up", e));
  const front = AppState.addEventListener("change", (state) => void (state === "active" && refreshPush().catch(() => {})));
  const token = Notifications.addPushTokenListener(() => void register());
  const link = () => {
    const a = currentAccount();
    return a.status === "signed-in" ? `${a.user.id} ${a.sync.connection}` : "";
  };
  let before = link();
  const account = onAccountChange(() => {
    const after = link();
    if (after === before) return;
    before = after;
    // Signed out: the server forgot this phone with the session, and it must be told again next time.
    if (!signedIn()) known = "";
    else void register();
  });
  return () => {
    front.remove();
    token.remove();
    account();
  };
}
