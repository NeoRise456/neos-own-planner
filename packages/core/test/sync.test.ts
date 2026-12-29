import { describe, expect, it } from "vitest";
import {
  DEFAULT_REMINDERS,
  PLANS_NEED_CONNECTION,
  type StoredSettings,
  type Task,
  editSettings,
  TAGS_NEED_CONNECTION,
  planEditIssue,
  tagCleanupIssue,
  resolveSettingsUpload,
  resolveTaskUpload,
  resolveUpload,
  settingsFrom,
  validateReminderDefaults,
  validateTag,
} from "../src";

const task = (fields: Partial<Task> = {}): Task => ({ id: "t", title: "Gym", tags: [], ...fields });

describe("settings", () => {
  it("what was never set takes its default; the time zone follows the computer", () => {
    expect(settingsFrom({}, -300)).toEqual({ ...DEFAULT_REMINDERS, offset: -300 });
    expect(settingsFrom({ beforeStart: 15, offset: 60 }, -300)).toEqual({ ...DEFAULT_REMINDERS, beforeStart: 15, offset: 60 });
  });

  it("stores only what you changed; null puts a field back to its default", () => {
    const one = editSettings({}, { beforeDue: 45 });
    expect(one.ok && one.value).toEqual({ beforeDue: 45 });
    const two = editSettings({ beforeDue: 45, offset: 60 }, { offset: null, summaryOn: false });
    expect(two.ok && two.value).toEqual({ beforeDue: 45, summaryOn: false });
  });

  it("refuses a bad time zone, lead or summary time", () => {
    expect(editSettings({}, { offset: 900 }).ok).toBe(false);
    expect(editSettings({}, { beforeStart: -1 }).ok).toBe(false);
    expect(editSettings({}, { beforeStart: 10081 }).ok).toBe(false);
    expect(editSettings({}, { summaryAt: "25:00" }).ok).toBe(false);
    expect(editSettings({}, { beforeStart: 0, summaryAt: "06:30" }).ok).toBe(true);
  });
});

describe("the offline lock (routines and protocols)", () => {
  it("locks only when signed in and not connected", () => {
    expect(planEditIssue({ signedIn: true, connected: false })?.message).toBe(PLANS_NEED_CONNECTION);
    expect(planEditIssue({ signedIn: true, connected: true })).toBeNull();
    expect(planEditIssue({ signedIn: false, connected: false })).toBeNull();
  });

  it("merging or deleting a tag follows it, with its own words", () => {
    expect(tagCleanupIssue({ signedIn: true, connected: false })?.message).toBe(TAGS_NEED_CONNECTION);
    expect(tagCleanupIssue({ signedIn: true, connected: true })).toBeNull();
    expect(tagCleanupIssue({ signedIn: false, connected: false })).toBeNull();
  });
});

describe("uploads — the general rule", () => {
  const tag = { id: "g", name: "Uni", color: "blue" };
  const validate = (t: typeof tag) => validateTag(t);

  it("a delete deletes; a delete of something already gone is done (safe to replay)", () => {
    expect(resolveUpload(tag, { op: "delete", id: "g" }, validate)).toEqual({ action: "delete" });
    expect(resolveUpload(null, { op: "delete", id: "g" }, validate)).toEqual({ action: "ignore", reason: "already_deleted" });
  });

  it("an edit of something deleted elsewhere is dropped: deletes win", () => {
    expect(resolveUpload(null, { op: "patch", id: "g", fields: { name: "Work" } }, validate)).toEqual({
      action: "ignore",
      reason: "deleted_elsewhere",
    });
  });

  it("a put on a missing row creates it — also a row coming back right after its delete (Undo)", () => {
    expect(resolveUpload(null, { op: "put", id: "g", fields: { name: "Uni", color: "blue" } }, validate)).toEqual({
      action: "write",
      row: tag,
    });
  });

  it("the last change to arrive wins, field by field; the rest stays", () => {
    const out = resolveUpload(tag, { op: "patch", id: "g", fields: { color: "pink" } }, validate);
    expect(out).toEqual({ action: "write", row: { ...tag, color: "pink" } });
  });

  it("a result that breaks a rule is rejected, never written", () => {
    const out = resolveUpload(tag, { op: "patch", id: "g", fields: { name: "  " } }, validate);
    expect(out.action).toBe("reject");
  });
});

describe("uploads — a task's state: the latest action wins", () => {
  const cancelledAt9 = task({ cancelledAt: "2026-12-16T09:00+01:00", stateAt: "2026-12-16T09:00+01:00" });
  const tick10 = {
    doneAt: "2026-12-16T10:00+01:00",
    loggedAt: "2026-12-16T10:00+01:00",
    cancelledAt: undefined,
    stateAt: "2026-12-16T10:00+01:00",
  };

  it("cancelled on the phone at 09:00, ticked on the PC at 10:00 → done, whichever arrives first", () => {
    const tickFirst = resolveTaskUpload(task({ ...tick10 }), {
      op: "patch",
      id: "t",
      fields: { cancelledAt: "2026-12-16T09:00+01:00", doneAt: undefined, loggedAt: undefined, stateAt: "2026-12-16T09:00+01:00" },
    });
    expect(tickFirst.action === "write" && tickFirst.row.doneAt).toBe(tick10.doneAt);
    expect(tickFirst.action === "write" && tickFirst.row.cancelledAt).toBeUndefined();

    const cancelFirst = resolveTaskUpload(cancelledAt9, { op: "patch", id: "t", fields: tick10 });
    expect(cancelFirst.action === "write" && cancelFirst.row).toEqual(task({ ...tick10, cancelledAt: undefined }));
  });

  it("an older state is left out, but the rest of the change still applies", () => {
    const out = resolveTaskUpload(task({ ...tick10 }), {
      op: "patch",
      id: "t",
      fields: { title: "Gym (legs)", doneAt: undefined, loggedAt: undefined, stateAt: "2026-12-16T08:00+01:00" },
    });
    expect(out).toEqual({
      action: "write",
      row: task({ ...tick10, title: "Gym (legs)" }),
      ignored: ["doneAt", "loggedAt", "stateAt"],
    });
  });

  it("state_at is compared as UTC, not as text", () => {
    // The cancel: 09:00 at UTC+01:00 = 08:00 UTC. The tick: 10:30 at UTC+02:00 = 08:30 UTC, later.
    const out = resolveTaskUpload(cancelledAt9, {
      op: "patch",
      id: "t",
      fields: { ...tick10, doneAt: "2026-12-16T10:30+02:00", loggedAt: "2026-12-16T10:30+02:00", stateAt: "2026-12-16T10:30+02:00" },
    });
    expect(out.action === "write" && out.row.doneAt).toBe("2026-12-16T10:30+02:00");
    // 09:30 at UTC+02:00 is 07:30 UTC: older than 08:00 UTC.
    const older = resolveTaskUpload(cancelledAt9, {
      op: "patch",
      id: "t",
      fields: { ...tick10, doneAt: "2026-12-16T09:30+02:00", loggedAt: "2026-12-16T09:30+02:00", stateAt: "2026-12-16T09:30+02:00" },
    });
    expect(older.action === "write" && older.row).toEqual(cancelledAt9);
  });

  it("the same moment: the one arriving now wins", () => {
    const out = resolveTaskUpload(cancelledAt9, { op: "patch", id: "t", fields: { ...tick10, stateAt: cancelledAt9.stateAt } });
    expect(out.action === "write" && out.row.doneAt).toBe(tick10.doneAt);
  });

  it("changes from before state_at existed win only while the stored task has none", () => {
    const legacy = { doneAt: "2026-11-20T10:00+01:00", loggedAt: "2026-11-20T10:00+01:00" };
    const onOld = resolveTaskUpload(task(), { op: "patch", id: "t", fields: legacy });
    expect(onOld.action === "write" && onOld.row).toEqual(task(legacy));
    const onNew = resolveTaskUpload(cancelledAt9, { op: "patch", id: "t", fields: legacy });
    expect(onNew.action === "write" && onNew.row).toEqual(cancelledAt9);
  });

  it("never done and cancelled at once", () => {
    const out = resolveTaskUpload(task({ ...tick10 }), {
      op: "patch",
      id: "t",
      fields: { cancelledAt: "2026-12-16T11:00+01:00", stateAt: "2026-12-16T11:00+01:00" },
    });
    expect(out.action).toBe("reject");
  });

  it("deletes win over any state", () => {
    expect(resolveTaskUpload(null, { op: "patch", id: "t", fields: tick10 }).action).toBe("ignore");
    expect(resolveTaskUpload(cancelledAt9, { op: "delete", id: "t" })).toEqual({ action: "delete" });
  });
});

describe("uploads — settings", () => {
  type Row = StoredSettings & { id: string };
  const validate = (s: Row) => validateReminderDefaults({ ...DEFAULT_REMINDERS, ...s });
  const account: Row = { id: "settings", beforeStart: 15, offset: -300 };

  it("a device's first write adds its own choices and leaves the account's others", () => {
    const out = resolveSettingsUpload(account, { op: "put", id: "settings", fields: { summaryOn: false, offset: undefined } }, validate);
    expect(out).toEqual({ action: "write", row: { ...account, summaryOn: false } });
  });

  it("a later edit can put a field back to its default", () => {
    const out = resolveSettingsUpload(account, { op: "patch", id: "settings", fields: { offset: undefined } }, validate);
    expect(out).toEqual({ action: "write", row: { id: "settings", beforeStart: 15 } });
  });
});
