/**
 * This app's account: @planner/app's steps, on the Rust side. Screens read `useAccount()`
 * (@planner/app) and call the `account.*` actions; the session token never reaches the webview.
 */
import { type AccountState, accountStore, createAccount } from "@planner/app";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { rustBackend } from "./account-backend";

/**
 * With an account the app stays in the tray when its window closes, and signed in it waits for
 * reminders there (`Mode` in background.rs). The states in between change nothing.
 */
const BACKGROUND: Partial<Record<AccountState["status"], "off" | "expired" | "on">> = {
  guest: "off",
  "confirm-upload": "off",
  expired: "expired",
  "signed-in": "on",
};

/** What Rust was last told about staying in the tray. */
let mode: string | undefined;

export const account = createAccount(rustBackend, {
  get: accountStore.get,
  set(state) {
    accountStore.set(state);
    const next = BACKGROUND[state.status];
    if (!next || next === mode || !isTauri()) return;
    mode = next;
    invoke("background", { mode }).catch((e) => console.error("Staying in the background failed", e));
  },
});
