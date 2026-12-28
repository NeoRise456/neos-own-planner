/**
 * The phone's account backend: @planner/app's sync, with the session in the phone's encrypted
 * store, and a new connection when the app comes back to the front.
 */
import { createSyncBackend } from "@planner/app";
import { fetch } from "expo/fetch";
import * as SecureStore from "expo-secure-store";
import { AppState } from "react-native";
import { DATABASE } from "./db";
import { SERVERS } from "./servers";

export const phoneBackend = createSyncBackend({
  ...SERVERS,
  database: DATABASE,
  store: { get: SecureStore.getItemAsync, set: SecureStore.setItemAsync, delete: SecureStore.deleteItemAsync },
  fetch,
});

// Android stops the app's code and its connections some time after it leaves the screen, without
// telling anyone. Nothing is stopped on leaving: what was being sent goes on while Android lets it.
// It can also start with no screen, for a button on a notification: that counts as being away.
let leftAt: number | null = AppState.currentState === "background" ? Date.now() : null;
AppState.addEventListener("change", (state) => {
  if (state === "background") leftAt ??= Date.now();
  else if (state === "active" && leftAt !== null) {
    phoneBackend.wake(Date.now() - leftAt);
    leftAt = null;
  }
});
