/**
 * Tapping a notification: a reminder opens its task over whatever is open, the summary opens Todo
 * on its day. The tap waits here until there's something to show it on (`tapStep`), and is written
 * down once used: Android gives the same one again when it rebuilds the screen, or when the app is
 * opened from the recent ones after being closed.
 *
 * With the app in front, expo-notifications draws the ones that arrive like Android does: on their
 * channel, with its sound, and with the message's `tag`, so the same one is never there twice.
 */
import { useEffect, useState } from "react";
import { AppState, Keyboard } from "react-native";
import { todayOf } from "@planner/core";
import { currentClock, type Notice, readNotice, tapStep, useAccount } from "@planner/app";
import * as Notifications from "expo-notifications";
import { useNavigationContainerRef } from "expo-router";
import * as SecureStore from "expo-secure-store";
import { create } from "zustand";
import { useCovered } from "@/account/layer";
import { followScreens, nav, type Screen } from "@/lib/nav";
import { useUi } from "@/stores/ui";

interface Tap {
  /** The same for the same tap, however many times it comes. */
  key: string;
  notice: Notice;
}

/** The last one wins. */
const useTap = create<{ tap: Tap | null }>(() => ({ tap: null }));

const USED = "used-notifications";
/** More than the ones Android can give again: the one the app started with and the last one. */
const KEEP = 10;
let used: string[] | null = null;

function usedTaps(): string[] {
  if (used) return used;
  try {
    const kept: unknown = JSON.parse(SecureStore.getItem(USED) ?? "[]");
    used = Array.isArray(kept) ? kept.filter((k) => typeof k === "string") : [];
  } catch {
    used = [];
  }
  return used;
}

function markUsed(key: string) {
  used = [key, ...usedTaps()].slice(0, KEEP);
  useTap.setState({ tap: null });
  SecureStore.setItemAsync(USED, JSON.stringify(used)).catch((e) => console.warn("A used notification wasn't written down", e));
}

function receive({ actionIdentifier, notification: { request, date } }: Notifications.NotificationResponse) {
  Notifications.clearLastNotificationResponse();
  if (actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
  const notice = readNotice(request.content.data);
  const key = `${request.identifier} ${date}`;
  if (notice && !usedTaps().includes(key)) useTap.setState({ tap: { key, notice } });
}

function open(notice: Notice) {
  Keyboard.dismiss();
  if (notice.type === "reminder") return nav.reminder(notice.taskId, notice.day);
  useUi.setState({ day: notice.day === todayOf(currentClock()) ? null : notice.day, tagFilter: null });
  nav.summary();
}

/** Coming back resets Todo's day (`useFreshStart`), so a tap opens after that. */
function useInFront(): boolean {
  const [front, setFront] = useState(AppState.currentState !== "background");
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => setFront(state !== "background"));
    return () => sub.remove();
  }, []);
  return front;
}

/** Once, over the screens. */
export function useTappedNotifications() {
  const navigation = useNavigationContainerRef();
  useEffect(() => followScreens(() => screensIn(navigation.current?.getRootState())), [navigation]);

  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener(receive);
    // The one that opened the app.
    const last = Notifications.getLastNotificationResponse();
    if (last) receive(last);
    return () => sub.remove();
  }, []);

  const tap = useTap((s) => s.tap);
  const { status } = useAccount();
  const covered = useCovered();
  const front = useInFront();
  const step = front ? tapStep(status, covered) : "wait";
  useEffect(() => {
    if (!tap || step === "wait") return;
    markUsed(tap.key);
    if (step === "open") open(tap.notice);
  }, [tap, step]);
}

interface State {
  routes: { name: string; params?: object; state?: unknown }[];
}

/** The root layout's stack: the router keeps it inside a state of its own. */
function screensIn(state: unknown): Screen[] {
  const { routes = [] } = (state ?? {}) as Partial<State>;
  const inside = routes.length === 1 && routes[0]?.state;
  return inside ? screensIn(inside) : routes.map(({ name, params }) => ({ name, id: (params as { id?: string } | undefined)?.id }));
}
