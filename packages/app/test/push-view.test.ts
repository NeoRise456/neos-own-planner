import { describe, expect, test } from "vitest";
import { type AccountState, asksForReminders, limitsBackground, type PushPermission, pushNotice, type SyncState } from "../src/index";

const NEO = { id: "u1", username: "neo" };
const signedIn = (over: Partial<SyncState> = {}): AccountState => ({
  status: "signed-in",
  user: NEO,
  sync: { connection: "online", caughtUp: true, firstDownload: "done", firstUpload: null, pending: 0, canUndo: false, lastSyncedAt: null, rejected: [], ...over },
});

describe("asking for the permission", () => {
  test("once signed in, the first time", () => {
    expect(asksForReminders(signedIn(), "ask", null)).toBe(true);
  });
  test("offline too: Android's question needs no connection", () => {
    expect(asksForReminders(signedIn({ connection: "offline" }), "ask", null)).toBe(true);
  });
  test("not again for the same account, but yes for another one", () => {
    expect(asksForReminders(signedIn(), "ask", "u1")).toBe(false);
    expect(asksForReminders(signedIn(), "ask", "u2")).toBe(true);
  });
  test("not while it isn't known whether it was asked", () => {
    expect(asksForReminders(signedIn(), "ask", undefined)).toBe(false);
  });
  test("not when Android wouldn't show its question, or already allows it", () => {
    for (const permission of ["granted", "blocked", null] as const) expect(asksForReminders(signedIn(), permission, null)).toBe(false);
  });
  test("not during the first download", () => {
    expect(asksForReminders(signedIn({ firstDownload: { progress: 0.4 } }), "ask", null)).toBe(false);
  });
  test("never without an account, nor with its session ended", () => {
    expect(asksForReminders({ status: "guest" }, "ask", null)).toBe(false);
    expect(asksForReminders({ status: "loading" }, "ask", null)).toBe(false);
    expect(asksForReminders({ status: "expired", user: NEO, pending: 0 }, "ask", null)).toBe(false);
  });
});

describe("what Settings says", () => {
  const opens = (permission: PushPermission, off: string[], summaryOn = true) => pushNotice({ permission, off }, summaryOn)?.opens ?? null;

  test("nothing when all is well, or not read yet", () => {
    expect(opens("granted", [])).toBeNull();
    expect(opens(null, [])).toBeNull();
  });
  test("a permission that's missing goes before a kind that's off", () => {
    expect(opens("ask", ["reminders"])).toBe("question");
    expect(opens("blocked", ["reminders"])).toBe("app");
  });
  test("one kind off opens that one; both, the app's", () => {
    expect(opens("granted", ["reminders"])).toBe("reminders");
    expect(opens("granted", ["summary"])).toBe("summary");
    expect(opens("granted", ["reminders", "summary"])).toBe("app");
  });
  test("a summary turned off in the app doesn't need its kind", () => {
    expect(opens("granted", ["summary"], false)).toBeNull();
    expect(opens("granted", ["reminders", "summary"], false)).toBe("reminders");
  });
});

test("the makers that limit apps in the background", () => {
  for (const name of ["OPPO", "realme", "OnePlus"]) expect(limitsBackground(name)).toBe(true);
  for (const name of ["Google", "samsung", ""]) expect(limitsBackground(name)).toBe(false);
});
