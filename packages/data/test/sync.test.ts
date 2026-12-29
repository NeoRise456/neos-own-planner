/** Phase 7.2: reminder fields, the settings row, the state block and the offline lock. */
import { beforeEach, describe, expect, it } from "vitest";
import { type Clock, type SyncStatus, clockAt, settingsFrom, DEFAULT_REMINDERS } from "@planner/core";
import { DataError, SETTINGS_ID, createRepositories, runQuery, taskFieldsFromColumns, type Repositories } from "../src";
import { type TestDb, testDb } from "./sqlite";

const AT = (h: number, m = 0) => clockAt(Date.UTC(2026, 10, 11, h - 1, m), 60);

let db: TestDb;
let repos: Repositories;
let clock: Clock;
let status: SyncStatus | undefined;
let ids: number;

beforeEach(() => {
  db = testDb();
  clock = AT(10);
  status = undefined;
  ids = 0;
  repos = createRepositories(db, {
    clock: () => clock,
    newId: () => `id-${++ids}`,
    nowUtc: () => "2026-11-11T09:00:00.000Z",
    syncStatus: () => status ?? { signedIn: false, connected: false },
  });
});

const taskRow = (id: string) => db.getOptional<Record<string, unknown>>("SELECT * FROM tasks WHERE id = ?", [id]);
const settingsRow = () => db.getOptional<Record<string, unknown>>("SELECT * FROM settings WHERE id = ?", [SETTINGS_ID]);

describe("a task's reminders", () => {
  it("saves default (empty), off, or minutes", async () => {
    const t = await repos.tasks.create({ title: "Gym", startDate: "2026-11-11", startTime: "18:00" });
    expect(await taskRow(t.id)).toMatchObject({ remind_start: null, remind_due: null });

    const a = await repos.tasks.edit(t.id, { remindStart: 15, remindDue: "off" });
    expect(a).toMatchObject({ remindStart: 15, remindDue: "off" });
    expect(await taskRow(t.id)).toMatchObject({ remind_start: "15", remind_due: "off" });

    const b = await repos.tasks.edit(t.id, { remindStart: undefined });
    expect(b.remindStart).toBeUndefined();
    expect(await taskRow(t.id)).toMatchObject({ remind_start: null, remind_due: "off" });
  });

  it("refuses a lead longer than a week", async () => {
    const t = await repos.tasks.create({ title: "Gym", startDate: "2026-11-11", startTime: "18:00" });
    await expect(repos.tasks.edit(t.id, { remindStart: 10081 })).rejects.toBeInstanceOf(DataError);
  });
});

describe("the state uploads as one block", () => {
  it("any state action writes all four state columns together", async () => {
    const t = await repos.tasks.quickAdd("Gym");
    await repos.tasks.tick(t.id);
    const tick = db.writes.at(-1)!;
    for (const c of ["done_at", "logged_at", "cancelled_at", "state_at"]) expect(tick.sql).toContain(c);

    clock = AT(10, 5);
    await repos.tasks.setDoneAt(t.id, "2026-11-11T09:30+01:00");
    const edit = db.writes.at(-1)!;
    for (const c of ["done_at", "logged_at", "cancelled_at", "state_at"]) expect(edit.sql).toContain(c);
  });

  it("other edits leave the state columns out", async () => {
    const t = await repos.tasks.quickAdd("Gym");
    await repos.tasks.edit(t.id, { title: "Gym (legs)" });
    expect(db.writes.at(-1)!.sql).not.toContain("state_at");
  });
});

describe("an uploaded change, from columns to fields", () => {
  it("keeps only the columns it carries; an empty one clears", () => {
    expect(taskFieldsFromColumns({ title: "Gym", remind_start: "off", done_at: null })).toEqual({
      title: "Gym",
      remindStart: "off",
      doneAt: undefined,
    });
    expect(Object.keys(taskFieldsFromColumns({ tag_ids: '["a"]' }))).toEqual(["tags"]);
  });
});

describe("settings", () => {
  it("nothing stored until something is changed; defaults fill the rest", async () => {
    expect(await runQuery(db, repos.settings.stored())).toEqual([]);
    expect(settingsFrom({}, -300)).toEqual({ ...DEFAULT_REMINDERS, offset: -300 });
  });

  it("the first change stores only that field; later changes only what changed", async () => {
    await repos.settings.edit({ beforeStart: 15 });
    expect(await settingsRow()).toMatchObject({ before_start: 15, before_due: null, utc_offset: null, summary_on: null });
    const insert = db.writes.at(-1)!;
    expect(insert.sql).not.toContain("before_due");

    await repos.settings.edit({ summaryOn: false, offset: -300 });
    expect(await runQuery(db, repos.settings.stored())).toEqual([{ beforeStart: 15, summaryOn: false, offset: -300 }]);
    expect(db.writes.at(-1)!.sql).not.toContain("before_start");
  });

  it("null puts a setting back to its default", async () => {
    await repos.settings.edit({ offset: 60, beforeDue: 45 });
    await repos.settings.edit({ offset: null });
    expect(await runQuery(db, repos.settings.stored())).toEqual([{ beforeDue: 45 }]);
  });

  it("refuses a bad value and changes nothing", async () => {
    await expect(repos.settings.edit({ summaryAt: "8am" })).rejects.toBeInstanceOf(DataError);
    expect(await settingsRow()).toBeNull();
  });
});

describe("the offline lock", () => {
  const plan = { title: "Exercise plan", startDate: "2026-11-01", endDate: "2026-11-30" };

  it("signed in and not connected: routines and protocols refuse changes; tasks don't", async () => {
    const r = await repos.routines.create(plan);
    const p = await repos.protocols.create("Shower", ["Water"]);
    status = { signedIn: true, connected: false };
    const writes = db.writes.length;

    for (const attempt of [
      repos.routines.create(plan),
      repos.routines.edit(r.id, { title: "Gym" }),
      repos.routines.remove(r.id),
      repos.protocols.rename(p.id, "Bath"),
      repos.protocols.create("Teeth"),
    ]) {
      const e = await attempt.then(
        () => null,
        (err: unknown) => err,
      );
      expect(e).toBeInstanceOf(DataError);
      expect((e as DataError).code).toBe("locked");
      expect((e as DataError).message).toBe("Editing routines and protocols needs a connection.");
    }
    expect(db.writes.length).toBe(writes);

    const t = await repos.tasks.quickAdd("Buy milk");
    await repos.tasks.tick(t.id);
  });

  it("merging and deleting a tag wait too; making, renaming and recoloring one don't", async () => {
    const uni = await repos.tags.ensure("Uni", "sky");
    const home = await repos.tags.ensure("Home", "sand");
    const r = await repos.routines.create(plan);
    await repos.routines.addEntry(r.id, { title: "Study", tags: [home.id], rule: { freq: "daily", interval: 1 }, perDay: { kind: "times", times: [{}] } });
    const onTasks = await repos.tags.remove(uni.id);
    const onEntry = await repos.tags.remove(home.id);
    await repos.tags.restore(onEntry);

    status = { signedIn: true, connected: false };
    const again = { ...onEntry, tag: { ...onEntry.tag, id: "other", name: "Other" } };
    for (const attempt of [() => repos.tags.remove(home.id), () => repos.tags.merge(home.id, uni.id), () => repos.tags.restore(again)]) {
      const e = await attempt().then(
        () => null,
        (err: unknown) => err,
      );
      expect((e as DataError).code).toBe("locked");
      expect((e as DataError).message).toBe("Merging or deleting a tag needs a connection.");
    }
    // Undo of a tag no routine had touches only tasks.
    await repos.tags.restore(onTasks);
    await repos.tags.ensure("New", "rose");
    await repos.tags.rename(uni.id, "University");
    await repos.tags.recolor(uni.id, "lime");
  });

  it("connected, or without an account: nothing is locked", async () => {
    status = { signedIn: true, connected: true };
    await repos.routines.create(plan);
    status = { signedIn: false, connected: false };
    await repos.protocols.create("Shower");
  });
});
