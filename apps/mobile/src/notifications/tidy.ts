/**
 * Takes away the notifications that aren't useful any more (`staleNotices`, @planner/app): when the
 * app opens or comes back, when a task changes (here or by sync) and when the account does. Signed
 * out, all of them. With none on screen it reads nothing from the database.
 */
import { useEffect } from "react";
import { AppState } from "react-native";
import type { PowerSyncDatabase } from "@powersync/react-native";
import { currentAccount, currentClock, onAccountChange, staleNotices, tagOnScreen } from "@planner/app";
import type { Db, Repositories } from "@planner/data";
import { useData } from "@planner/data/react";
import * as Notifications from "expo-notifications";

/** A download changes many rows in a row. */
const THROTTLE_MS = 1_000;

const inStep = () => {
  const account = currentAccount();
  return account.status === "signed-in" && account.sync.caughtUp;
};

function startTidying(db: Db & Pick<PowerSyncDatabase, "onChange">, repos: Repositories): () => void {
  /** Reminders whose task was here at some point since the app opened. */
  const found = new Set<string>();

  async function tidy() {
    if (currentAccount().status === "loading") return;
    const shown = await Notifications.getPresentedNotificationsAsync();
    if (shown.length === 0) return;
    if (currentAccount().status === "guest") return Notifications.dismissAllNotificationsAsync();
    const ids = shown.map((n) => n.request.identifier);
    const stale = new Set(await staleNotices(ids.map(tagOnScreen), { db, repos, clock: currentClock, inStep }, found));
    await Promise.all(ids.filter((id) => stale.has(tagOnScreen(id))).map((id) => Notifications.dismissNotificationAsync(id)));
  }

  /** One at a time; what happens meanwhile gets one more. */
  let running = false;
  let again = false;
  async function run() {
    again = true;
    if (running) return;
    running = true;
    while (again) {
      again = false;
      await tidy().catch((e) => console.warn("Old notifications weren't taken away", e));
    }
    running = false;
  }

  void run();
  const front = AppState.addEventListener("change", (state) => void (state === "active" && run()));
  const stopTasks = db.onChange({ onChange: run }, { tables: ["tasks", "routines", "routine_entries"], throttleMs: THROTTLE_MS });
  const link = () => `${currentAccount().status} ${inStep()}`;
  let before = link();
  const stopAccount = onAccountChange(() => {
    const after = link();
    if (after === before) return;
    before = after;
    void run();
  });
  return () => {
    front.remove();
    stopTasks();
    stopAccount();
  };
}

/** Once, over the screens. */
export function useTidyNotifications() {
  const { db, repos } = useData();
  useEffect(() => {
    if (db && repos) return startTidying(db as unknown as Parameters<typeof startTidying>[0], repos);
  }, [db, repos]);
}
