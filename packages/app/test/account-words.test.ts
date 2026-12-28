import { describe, expect, test } from "vitest";
import {
  type AccountState,
  type SyncState,
  accountAlert,
  accountLine,
  longStatus,
  matchesOffset,
  OFFSETS,
  removeDataText,
  shortStatus,
  signInError,
  signOutBlockedText,
  signOutPendingText,
  signOutStep,
  timeLabel,
} from "../src/index";

const NEO = { id: "u1", username: "neo" };
const REFUSED = { id: "r1", what: "Task “Essay”", reason: "The deadline is before the start.", at: "2026-12-27T10:00:00Z" };
const sync = (over: Partial<SyncState> = {}): SyncState => ({
  connection: "online",
  caughtUp: true,
  firstDownload: "done",
  firstUpload: null,
  pending: 0,
  canUndo: false,
  lastSyncedAt: "2026-12-27T19:02:00Z",
  rejected: [],
  ...over,
});
const signedIn = (over?: Partial<SyncState>): AccountState => ({ status: "signed-in", user: NEO, sync: sync(over) });
const time = () => "14:02";

test("a time says its day only when it isn't today, in the zone from Settings", () => {
  const now = Date.parse("2026-12-28T03:00:00Z"); // still the 27th at UTC−05:00
  expect(timeLabel("2026-12-27T19:02:00Z", -300, now)).toBe("14:02");
  expect(timeLabel("2026-12-27T19:02:00Z", 0, now)).toBe("Sun 27 Dec 19:02");
});

describe("the state", () => {
  test("nothing to say when all is well, or without an account", () => {
    for (const s of [signedIn(), { status: "guest" } as const]) {
      expect(shortStatus(s)).toBe("");
      expect(accountAlert(s)).toBe("");
    }
    expect(longStatus(sync(), time, "PC")).toBe("Synced · 14:02");
  });

  test("the alert leaves out what passes by itself", () => {
    const passing: Partial<SyncState>[] = [
      { connection: "connecting" },
      { pending: 3 },
      { caughtUp: false },
      { firstDownload: { progress: null }, connection: "offline" },
    ];
    for (const over of passing) {
      expect(shortStatus(signedIn(over))).not.toBe("");
      expect(accountAlert(signedIn(over))).toBe("");
    }
    expect(accountAlert(signedIn({ connection: "offline" }))).toBe("Not connected");
    expect(accountAlert(signedIn({ rejected: [REFUSED], connection: "connecting" }))).toBe("1 refused");
    expect(accountAlert({ status: "expired", user: NEO, pending: 0 })).toBe("Session ended");
  });

  test("not connected: only the desktop loses its reminders", () => {
    expect(longStatus(sync({ connection: "offline" }), time, "PC")).toMatch(/no reminders arrive\. Last synced 14:02\.$/);
    expect(longStatus(sync({ connection: "offline" }), time, "phone")).not.toMatch(/reminder/);
  });

  test("the line in Settings", () => {
    expect(accountLine(signedIn({ pending: 1 }), time, "phone")).toBe("Uploading 1 change.");
    expect(accountLine({ status: "expired", user: NEO, pending: 2 }, time, "phone")).toBe("Session ended · 2 changes waiting to upload");
    expect(accountLine({ status: "expired", user: NEO, pending: 0 }, time, "phone")).toBe("Session ended");
  });
});

test("why signing in failed", () => {
  expect(signInError({ ok: false, reason: "wrong-credentials" }, "phone")).toBe("Wrong username or password.");
  expect(signInError({ ok: false, reason: "rate-limited", retryAfterSeconds: 42 }, "phone")).toBe("Too many tries. Try again in 42\u00a0s.");
  expect(signInError({ ok: false, reason: "other-account", owner: "neo" }, "phone")).toBe("This phone holds neo's data. Sign in as neo, or remove that data first.");
  expect(signInError({ ok: false, reason: "unknown" }, "phone")).toBe("Something went wrong. Try again.");
});

test("what would be lost, one change or many", () => {
  expect(removeDataText("neo", 1, "phone")).toBe(
    "1 change from neo hasn't reached the server. Sign in as neo to upload it first, or remove neo's data from this phone and lose it.",
  );
  expect(removeDataText("neo", 0, "PC")).toMatch(/^neo's data will be removed from this PC\. It's safe on the server/);
  expect(signOutBlockedText(1204, "phone")).toMatch(/^1,204 changes on this phone haven't reached the server\..* lose them for good\.$/);
  expect(signOutPendingText(sync())).toBeNull();
  expect(signOutPendingText(sync({ pending: 1 }))).toBe("1 change uploads first.");
  expect(signOutPendingText(sync({ pending: 2, connection: "offline" }))).toBe("2 changes haven't uploaded yet, and there's no connection.");
});

test("the steps of signing out", () => {
  const s: AccountState = { status: "signing-out", user: NEO, step: "server", pending: 0 };
  expect([signOutStep(s, "uploading"), signOutStep(s, "server"), signOutStep(s, "clearing")]).toEqual(["done", "now", "next"]);
  expect(signOutStep({ status: "guest" }, "clearing")).toBe("done");
});

test("an offset is found however it's typed", () => {
  const find = (typed: string) => OFFSETS.filter((o) => matchesOffset(typed, o));
  expect(find("")).toHaveLength(OFFSETS.length);
  for (const typed of ["-5:00", "−05:00", "UTC-0500"]) expect(find(typed)).toEqual([-300]);
  expect(find("-5")).toEqual([-330, -300]);
  expect(find("utc +5:30")).toEqual([330]);
  expect(find("5:30")).toEqual([-330, 330]);
  expect(find("99")).toEqual([]);
});
