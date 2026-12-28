/**
 * Tapping a notification: a reminder opens its task over whatever is open, the summary opens Todo
 * on its day. The tap waits here until there's something to show it on (`tapStep`), and is used once.
 */
import { useEffect, useState } from "react";
import { AppState, Keyboard } from "react-native";
import { todayOf } from "@planner/core";
import { currentClock, type Notice, readNotice, tapStep, useAccount } from "@planner/app";
import * as Notifications from "expo-notifications";
import { useNavigationContainerRef } from "expo-router";
import { create } from "zustand";
import { useCovered } from "@/account/layer";
import { followScreens, nav, type Screen } from "@/lib/nav";
import { useUi } from "@/stores/ui";

/** The last one tapped. */
const useTap = create<{ tap: Notice | null }>(() => ({ tap: null }));

function receive({ actionIdentifier, notification }: Notifications.NotificationResponse) {
  // Or it would open again when Android rebuilds the screen.
  Notifications.clearLastNotificationResponse();
  const tap = readNotice(notification.request.content.data);
  if (tap && actionIdentifier === Notifications.DEFAULT_ACTION_IDENTIFIER) useTap.setState({ tap });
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
    useTap.setState({ tap: null });
    if (step === "open") open(tap);
  }, [tap, step]);
}

interface State {
  index?: number;
  routes: { name: string; params?: object; state?: unknown }[];
}

/** The root layout's stack: the router keeps it inside a state of its own. */
function screensIn(state: unknown): Screen[] {
  const { routes = [] } = (state ?? {}) as Partial<State>;
  const inside = routes.length === 1 && routes[0]?.name !== SECTIONS && routes[0]?.state;
  return inside ? screensIn(inside) : routes.map((r) => ({ name: r.name === SECTIONS ? sectionIn(r.state) : r.name, id: (r.params as { id?: string } | undefined)?.id }));
}

const SECTIONS = "(tabs)";

/** The section on screen. Until one is opened there's no state: it's Todo. */
function sectionIn(state: unknown): string {
  const { routes = [], index = 0 } = (state ?? {}) as Partial<State>;
  return routes[index]?.name ?? "index";
}
