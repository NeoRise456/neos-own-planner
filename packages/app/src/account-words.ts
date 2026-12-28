/**
 * The account in words, the same on every app. Display only: the state and what can be done
 * come from `account.ts`.
 */
import { clockAt, momentLocal, nowMoment, splitDateTime, todayOf } from "@planner/core";
import type { AccountState, SignInResult, SyncState } from "./account";
import { useSettings } from "./settings";
import { dayShort } from "./task-view";

/** What the texts call the device the app is on ("This PC holds neo's data"). */
export type DeviceWord = "PC" | "phone";

/** "1 change", "2 changes", "1,204 changes" */
export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-GB")} ${n === 1 ? one : many}`;

/** "14:02", or "Mon 14 Dec 14:02" on another day, in the time zone from Settings. */
export function timeLabel(iso: string, offset: number, now: number): string {
  const { date, time } = splitDateTime(momentLocal(nowMoment(clockAt(Date.parse(iso), offset))));
  return date === todayOf(clockAt(now, offset)) ? time : `${dayShort(date)} ${time}`;
}

export function useTimeLabel(): (iso: string) => string {
  const { offset } = useSettings();
  return (iso) => timeLabel(iso, offset, Date.now());
}

/** The short mark next to the name; "" when all is well. */
export function shortStatus(s: AccountState): string {
  switch (s.status) {
    case "signed-in": {
      const { sync } = s;
      if (sync.firstDownload !== "done") return "Syncing";
      if (sync.connection === "offline") return "Not connected";
      if (sync.connection === "connecting") return "Connecting";
      if (sync.pending > 0) return `Catching up · ${sync.pending}`;
      if (!sync.caughtUp) return "Catching up";
      if (sync.rejected.length > 0) return `${sync.rejected.length} refused`;
      return "";
    }
    case "expired":
      return "Session ended";
    case "signing-out":
      return "Signing out";
    case "confirm-upload":
      return "Waiting";
    default:
      return "";
  }
}

/** Only what the user should know about, for where there's no room for what passes by itself; "" otherwise. */
export function accountAlert(s: AccountState): string {
  if (s.status === "expired") return "Session ended";
  if (s.status !== "signed-in" || s.sync.firstDownload !== "done") return "";
  if (s.sync.connection === "offline") return "Not connected";
  return s.sync.rejected.length > 0 ? `${s.sync.rejected.length} refused` : "";
}

/** One plain sentence about the connection. `time`: from `useTimeLabel`. */
export function longStatus(sync: SyncState, time: (iso: string) => string, device: DeviceWord): string {
  const last = sync.lastSyncedAt ? ` Last synced ${time(sync.lastSyncedAt)}.` : "";
  if (sync.firstDownload !== "done") return "Getting your account from the server.";
  if (sync.connection === "offline") {
    // The phone's reminders don't come through this connection, and wait for a signal (TASK.md "Reminders").
    const locked = device === "PC" ? "routines and protocols can't be edited, and no reminders arrive" : "routines and protocols can't be edited";
    return `Not connected. Tasks work as always and upload when the connection is back; ${locked}.${last}`;
  }
  if (sync.connection === "connecting") return `Connecting to the server.${last}`;
  if (sync.pending > 0) return `Uploading ${plural(sync.pending, "change")}.`;
  if (!sync.caughtUp) return "Getting the latest changes from the server.";
  return sync.lastSyncedAt ? `Synced · ${time(sync.lastSyncedAt)}` : "Synced";
}

/** Under the name in Settings, for any state with a user. */
export function accountLine(s: AccountState, time: (iso: string) => string, device: DeviceWord): string {
  switch (s.status) {
    case "signed-in":
      return longStatus(s.sync, time, device);
    case "expired":
      return s.pending > 0 ? `Session ended · ${plural(s.pending, "change")} waiting to upload` : "Session ended";
    case "signing-out":
      return "Signing out…";
    case "confirm-upload":
      return "Waiting for your answer";
    default:
      return "";
  }
}

export function signInError(r: Exclude<SignInResult, { ok: true }>, device: DeviceWord): string {
  switch (r.reason) {
    case "cancelled":
      return "";
    case "wrong-credentials":
      return "Wrong username or password.";
    case "rate-limited":
      return `Too many tries. Try again in ${r.retryAfterSeconds}\u00a0s.`;
    case "unreachable":
      return "Can't reach the server. Check your connection and try again.";
    case "other-account":
      return `This ${device} holds ${r.owner}'s data. Sign in as ${r.owner}, or remove that data first.`;
    default:
      return r.message ?? "Something went wrong. Try again.";
  }
}

/** Before using another account after the session ended: what removing this one's data costs. */
export function removeDataText(name: string, pending: number, device: DeviceWord): string {
  if (pending === 0) return `${name}'s data will be removed from this ${device}. It's safe on the server; signing in as ${name} again brings it back.`;
  const [hasnt, it] = pending === 1 ? ["hasn't", "it"] : ["haven't", "them"];
  return `${plural(pending, "change")} from ${name} ${hasnt} reached the server. Sign in as ${name} to upload ${it} first, or remove ${name}'s data from this ${device} and lose ${it}.`;
}

/** Signing out stopped because there's no connection. */
export function signOutBlockedText(pending: number, device: DeviceWord): string {
  const [hasnt, it] = pending === 1 ? ["hasn't", "it"] : ["haven't", "them"];
  return `${plural(pending, "change")} on this ${device} ${hasnt} reached the server. Connect and sign out again, or sign out now and lose ${it} for good.`;
}

/** What waits when asking to sign out, or null. */
export function signOutPendingText(sync: SyncState): string | null {
  if (sync.pending === 0) return null;
  const one = sync.pending === 1;
  const changes = plural(sync.pending, "change");
  return sync.connection === "online"
    ? `${changes} ${one ? "uploads" : "upload"} first.`
    : `${changes} ${one ? "hasn't" : "haven't"} uploaded yet, and there's no connection.`;
}

const SIGN_OUT_STEPS = ["uploading", "server", "clearing"] as const;

/** Where signing out is with one of its steps. */
export function signOutStep(s: AccountState, step: (typeof SIGN_OUT_STEPS)[number]): "done" | "now" | "next" {
  if (s.status !== "signing-out") return s.status === "guest" ? "done" : "next";
  const at = SIGN_OUT_STEPS.indexOf(s.step);
  const me = SIGN_OUT_STEPS.indexOf(step);
  return me < at ? "done" : me === at ? "now" : "next";
}
