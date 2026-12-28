import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { signOutEverywhere } from "../src/accounts";
import { CLOSE, type Connection, type DeviceHub, type DeviceMessage, createDeviceHub } from "../src/devices";
import { sendDueReminders, startScheduler } from "../src/reminders";
import { isTimeZone, offsetIn } from "../src/time-zone";
import { type TestServer, bearer, startServer } from "./setup";

const PASSWORD = "correct horse battery";
let server: TestServer;
let hub: DeviceHub;
let neo: Session;
let ana: Session;

interface Session {
  username: string;
  id: string;
  token: string;
  sessionId: string;
}

async function signIn(username: string): Promise<Session> {
  const res = await server.signIn(username, PASSWORD, server.newIp());
  const token = res.headers.get("set-auth-token")!;
  const session = (await (await server.request("/api/auth/get-session", { headers: bearer(token) })).json()) as { session: { id: string; userId: string } };
  return { username, id: session.session.userId, token, sessionId: session.session.id };
}

beforeAll(async () => {
  server = await startServer();
  for (const username of ["neo", "ana"]) await server.createAccount({ username, email: `${username}@example.test`, password: PASSWORD });
});
afterAll(() => server.close());
beforeEach(async () => {
  for (const table of ["tasks", "routines", "routine_entries", "settings", "reminders_sent", '"session"']) await server.db.exec(`DELETE FROM ${table}`);
  hub = createDeviceHub(server.db);
  neo = await signIn("neo");
  ana = await signIn("ana");
});

/** A connected device that keeps what it's sent. */
class FakeDevice implements Connection {
  got: DeviceMessage[] = [];
  closedWith?: number;
  send(text: string) {
    this.got.push(JSON.parse(text) as DeviceMessage);
  }
  close(code: number) {
    this.closedWith = code;
  }
  keys = () => this.got.map((m) => m.key);
}

async function connect(who: Session, timeZone = "America/Bogota"): Promise<FakeDevice> {
  const device = new FakeDevice();
  await hub.register({ sessionId: who.sessionId, ownerId: who.id, kind: "desktop", timeZone });
  hub.opened({ sessionId: who.sessionId, ownerId: who.id }, device);
  return device;
}

async function insert(table: string, who: Session, row: Record<string, string | number | null>) {
  const columns = { owner_id: who.id, ...row };
  const names = Object.keys(columns);
  await server.db.query(`INSERT INTO ${table} (${names.join(", ")}) VALUES (${names.map((_, i) => `$${i + 1}`).join(", ")})`, Object.values(columns));
}
const task = (who: Session, id: string, row: Record<string, string | number | null>) => insert("tasks", who, { id, title: id, ...row });
const GYM = { start_date: "2026-12-16", start_time: "18:00" };

/** A round at a local time in Bogota (UTC−5, no daylight saving). */
const round = (local: string, offset = "-05:00") => sendDueReminders({ db: server.db, hub }, Date.parse(`${local}:00${offset}`));

describe("a reminder", () => {
  it("goes out at its time, once, to every connected device of the account and to nobody else", async () => {
    const pc = await connect(neo);
    const laptop = await connect(await signIn("neo"));
    const other = await connect(ana);
    await task(neo, "gym", GYM);

    await round("2026-12-16T17:49");
    expect(pc.got).toEqual([]);
    await round("2026-12-16T17:50");
    await round("2026-12-16T17:51");

    const reminder = { type: "reminder", key: "start:gym:2026-12-16T18:00", kind: "start", taskId: "gym", day: "2026-12-16", title: "gym", body: "Starts 18:00 · in 10m" };
    expect(pc.got).toEqual([reminder]);
    expect(laptop.got).toEqual([reminder]);
    expect(other.got).toEqual([]);
  });

  it("the same task id in two accounts reminds each one", async () => {
    const [a, b] = [await connect(neo), await connect(ana)];
    await task(neo, "same", GYM);
    await task(ana, "same", GYM);
    await round("2026-12-16T17:50");
    expect([a.got.length, b.got.length]).toEqual([1, 1]);
  });

  it("not for a task ticked or cancelled in time", async () => {
    const pc = await connect(neo);
    await task(neo, "done", { ...GYM, done_at: "2026-12-16T17:00-05:00" });
    await task(neo, "off", { ...GYM, cancelled_at: "2026-12-16T17:00-05:00" });
    await round("2026-12-16T17:50");
    expect(pc.got).toEqual([]);
  });

  it("goes out again when the task moves", async () => {
    const pc = await connect(neo);
    await task(neo, "gym", GYM);
    await round("2026-12-16T17:50");
    await server.db.exec("UPDATE tasks SET start_time = '19:00'");
    await round("2026-12-16T18:50");
    expect(pc.keys()).toEqual(["start:gym:2026-12-16T18:00", "start:gym:2026-12-16T19:00"]);
  });

  it("goes out again when it's changed to later, once, and not when it's changed to earlier", async () => {
    const pc = await connect(neo);
    await task(neo, "gym", { ...GYM, remind_start: "1440" });
    await round("2026-12-15T18:00");
    await server.db.exec("UPDATE tasks SET remind_start = '10'");
    await round("2026-12-15T18:01");
    await round("2026-12-16T17:49");
    expect(pc.got).toHaveLength(1);
    await round("2026-12-16T17:50");
    await round("2026-12-16T17:51");
    expect(pc.keys()).toEqual(["start:gym:2026-12-16T18:00", "start:gym:2026-12-16T18:00"]);
    await server.db.exec("UPDATE tasks SET remind_start = '60'");
    await round("2026-12-16T17:52");
    expect(pc.got).toHaveLength(2);
    await server.db.exec("UPDATE tasks SET remind_start = NULL");
    await insert("settings", neo, { id: "settings", before_start: 5 });
    await round("2026-12-16T17:55");
    expect(pc.got).toHaveLength(3);
  });

  it("one sent before this rule never goes out again", async () => {
    const pc = await connect(neo);
    await task(neo, "gym", GYM);
    await server.db.query("INSERT INTO reminders_sent (owner_id, key, sent_at) VALUES ($1, 'start:gym:2026-12-16T18:00', '2026-12-15T23:00Z')", [neo.id]);
    await round("2026-12-16T17:50");
    expect(pc.got).toEqual([]);
  });

  it("is lost for a device that wasn't connected, even if it connects before the moment", async () => {
    await hub.register({ sessionId: neo.sessionId, ownerId: neo.id, kind: "desktop", timeZone: "America/Bogota" });
    await task(neo, "gym", GYM);
    await round("2026-12-16T17:50");
    const pc = await connect(neo);
    await round("2026-12-16T17:52");
    expect(pc.got).toEqual([]);
  });

  it("still goes out late when the scheduler missed its minute, but not after its moment", async () => {
    const pc = await connect(neo);
    await task(neo, "gym", GYM);
    await task(neo, "early", { start_date: "2026-12-16", start_time: "17:30" });
    await round("2026-12-16T17:58");
    expect(pc.got.map((m) => m.body)).toEqual(["Starts 18:00 · in 2m"]);
  });

  it("uses the account's own minutes, and a week's lead", async () => {
    const pc = await connect(neo);
    await insert("settings", neo, { id: "settings", before_start: 25, summary_on: 0 });
    await task(neo, "gym", GYM);
    await task(neo, "trip", { start_date: "2026-12-23", start_time: "17:35", remind_start: "10080" });
    await round("2026-12-16T17:35");
    expect(pc.keys().sort()).toEqual(["start:gym:2026-12-16T18:00", "start:trip:2026-12-23T17:35"]);
  });
});

describe("the time zone", () => {
  it("is the device's while the setting is unset, and the setting's once set", async () => {
    const pc = await connect(neo, "Europe/Madrid");
    await task(neo, "gym", GYM);
    await round("2026-12-16T17:50", "+01:00");
    expect(pc.got).toHaveLength(1);

    await task(neo, "call", GYM);
    await insert("settings", neo, { id: "settings", utc_offset: -300 });
    await round("2026-12-16T17:50", "-05:00");
    expect(pc.keys()).toEqual(["start:gym:2026-12-16T18:00", "start:call:2026-12-16T18:00"]);
  });

  it("is that of the device that connected last", async () => {
    await connect(neo, "Europe/Madrid");
    const second = await signIn("neo");
    await hub.register({ sessionId: second.sessionId, ownerId: neo.id, kind: "desktop", timeZone: "Asia/Tokyo" }, Date.now() + 1000);
    const laptop = new FakeDevice();
    hub.opened({ sessionId: second.sessionId, ownerId: neo.id }, laptop);
    await task(neo, "gym", GYM);
    await round("2026-12-16T17:50", "+09:00");
    expect(laptop.got).toHaveLength(1);
  });

  it("follows daylight saving", () => {
    const at = (iso: string) => Date.parse(iso);
    expect(offsetIn("Europe/Madrid", at("2026-07-01T12:00Z"))).toBe(120);
    expect(offsetIn("Europe/Madrid", at("2026-12-01T12:00Z"))).toBe(60);
    expect(offsetIn("America/Bogota", at("2026-12-01T12:00Z"))).toBe(-300);
    expect(offsetIn("Asia/Kolkata", at("2026-12-01T12:00Z"))).toBe(330);
    expect(offsetIn("UTC", at("2026-12-01T12:00Z"))).toBe(0);
    expect(["America/Bogota", "Nowhere/Land", ""].map(isTimeZone)).toEqual([true, false, false]);
  });
});

describe("routine tasks", () => {
  const version = (perDay: object) =>
    JSON.stringify([{ from: "2026-12-01", title: "Calculus", tags: [], rule: { freq: "daily", interval: 1 }, perDay }]);
  async function routine(perDay: object, published: string | null = "2026-12-01T08:00-05:00") {
    await insert("routines", neo, { id: "uni", title: "Uni", start_date: "2026-12-01", end_date: "2026-12-31", lineage: "uni", published_at: published });
    await insert("routine_entries", neo, { id: "calc", routine_id: "uni", versions: version(perDay) });
  }
  const AT_18 = { kind: "times", times: [{ startTime: "18:00" }] };

  it("remind without being stored, every day", async () => {
    const pc = await connect(neo);
    await routine(AT_18);
    await round("2026-12-16T17:50");
    await round("2026-12-17T17:50");
    expect(pc.keys()).toEqual(["start:calc:2026-12-16T18:00", "start:calc:2026-12-17T18:00"]);
    expect(pc.got.map((m) => m.day)).toEqual(["2026-12-16", "2026-12-17"]);
  });

  it("don't when the saved copy is done, or the routine is a draft", async () => {
    const pc = await connect(neo);
    await routine(AT_18);
    await task(neo, "copy", { ...GYM, routine_entry_id: "calc", occurrence_date: "2026-12-16", occurrence_slot: 1, done_at: "2026-12-16T17:00-05:00" });
    await round("2026-12-16T17:50");
    await server.db.exec("UPDATE routines SET published_at = NULL");
    await round("2026-12-17T17:50");
    expect(pc.got).toEqual([]);
  });

  it("copies due at the same time send one, with the progress", async () => {
    const pc = await connect(neo);
    await routine({ kind: "count", count: 4, dueTime: "20:00" });
    await task(neo, "copy", {
      start_date: "2026-12-16", due_date: "2026-12-16", due_time: "20:00", routine_entry_id: "calc", occurrence_date: "2026-12-16", occurrence_slot: 1, done_at: "2026-12-16T17:00-05:00",
    });
    await round("2026-12-16T19:30");
    expect(pc.got.map((m) => m.title)).toEqual(["Calculus 1/4"]);
  });

  it("a copy from an earlier day keeps its deadline, even after the routine ended", async () => {
    const pc = await connect(neo);
    await routine(AT_18);
    await server.db.exec("UPDATE routines SET end_date = '2026-12-14'");
    await task(neo, "copy", { start_date: "2026-12-14", start_time: "18:00", due_date: "2026-12-16", due_time: "20:00", routine_entry_id: "calc", occurrence_date: "2026-12-14", occurrence_slot: 1 });
    await round("2026-12-16T19:30");
    expect(pc.keys()).toEqual(["deadline:calc:2026-12-16T20:00"]);
  });
});

describe("the morning summary", () => {
  it("goes out once at its time, and not when it's off", async () => {
    const [a, b] = [await connect(neo), await connect(ana)];
    await insert("settings", ana, { id: "settings", summary_on: 0 });
    for (const who of [neo, ana]) await task(who, "gym", GYM);
    await round("2026-12-16T08:00");
    await round("2026-12-16T08:01");
    expect(a.got).toEqual([{ type: "summary", key: "summary:2026-12-16", day: "2026-12-16", title: "Today", body: "1 task · first at 18:00" }]);
    expect(b.got).toEqual([]);
  });
});

describe("devices", () => {
  it("a reconnect replaces the old socket, whose late close changes nothing", async () => {
    const old = await connect(neo);
    const fresh = await connect(neo);
    hub.closed(neo.sessionId, old);
    expect(old.closedWith).toBe(CLOSE.replaced);
    expect(hub.count()).toBe(1);
    await task(neo, "gym", GYM);
    await round("2026-12-16T17:50");
    expect([old.got.length, fresh.got.length]).toEqual([0, 1]);
  });

  it("signing out removes the device and closes its socket before anything is sent", async () => {
    const pc = await connect(neo);
    const other = await connect(ana);
    await task(neo, "gym", GYM);
    const res = await server.request("/api/auth/sign-out", { method: "POST", headers: { ...bearer(neo.token), "content-type": "application/json" }, body: "{}" });
    expect(res.status).toBe(200);
    expect(await server.db.query("SELECT 1 FROM devices WHERE owner_id = $1", [neo.id])).toEqual([]);
    await round("2026-12-16T17:50");
    expect(pc.got).toEqual([]);
    expect([pc.closedWith, other.closedWith]).toEqual([CLOSE.signedOut, undefined]);
  });

  it("user:signout closes every device of the account; an expired session too", async () => {
    const [pc, laptop, other] = [await connect(neo), await connect(await signIn("neo")), await connect(ana)];
    await signOutEverywhere(server.auth, "neo");
    await hub.closeEnded();
    expect([pc.closedWith, laptop.closedWith, other.closedWith]).toEqual([CLOSE.signedOut, CLOSE.signedOut, undefined]);
    await server.db.exec(`UPDATE "session" SET "expiresAt" = now() - interval '1 minute'`);
    await hub.closeEnded();
    expect(other.closedWith).toBe(CLOSE.signedOut);
  });

  it("one broken socket or account doesn't stop the others", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const broken = await connect(neo);
    broken.send = () => {
      throw new Error("gone");
    };
    const laptop = await connect(await signIn("neo"));
    const other = await connect(ana);
    for (const who of [neo, ana]) await task(who, "gym", GYM);
    await round("2026-12-16T17:50");
    expect([laptop.got.length, other.got.length]).toEqual([1, 1]);
    expect(log).toHaveBeenCalledWith("Could not send to a device:", expect.anything());
    log.mockClear();

    await insert("settings", neo, { id: "settings", summary_at: "nonsense" });
    await insert("routines", neo, { id: "r", title: "R", start_date: "2026-12-01", end_date: "2026-12-31", published_at: "x" });
    await insert("routine_entries", neo, { id: "e", routine_id: "r", versions: '[{"from":"2026-12-01"}]' });
    await server.db.exec("UPDATE tasks SET start_time = '19:00'");
    await round("2026-12-16T18:50");
    expect(other.got).toHaveLength(2);
    expect(log).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith(`Reminders failed for account ${neo.id}:`, expect.anything());
    log.mockRestore();
  });

  it("forgets what was sent after two weeks", async () => {
    await connect(neo);
    await task(neo, "gym", GYM);
    await round("2026-12-16T17:50");
    await round("2026-12-29T12:00");
    expect(await server.db.query("SELECT key FROM reminders_sent")).toHaveLength(1);
    await round("2026-12-31T12:00");
    expect(await server.db.query("SELECT key FROM reminders_sent")).toHaveLength(0);
  });
});

describe("the scheduler", () => {
  it("runs on the minute, survives a failed round, and never overlaps", async () => {
    vi.useFakeTimers({ now: Date.parse("2026-12-16T12:00:20Z") });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const starts: string[] = [];
      let release = () => {};
      const stop = startScheduler(async () => {
        starts.push(new Date().toISOString().slice(11, 19));
        if (starts.length === 1) throw new Error("database down");
        if (starts.length === 2) await new Promise<void>((resolve) => (release = resolve));
      });
      await vi.advanceTimersByTimeAsync(39_000);
      expect(starts).toEqual([]);
      await vi.advanceTimersByTimeAsync(61_000 + 60_000 + 30_000);
      expect(starts).toEqual(["12:01:00", "12:02:00"]);
      release();
      await vi.advanceTimersByTimeAsync(60_000);
      expect(starts).toEqual(["12:01:00", "12:02:00", "12:04:00"]);
      await stop();
      await vi.advanceTimersByTimeAsync(180_000);
      expect(starts).toHaveLength(3);
    } finally {
      log.mockRestore();
      vi.useRealTimers();
    }
  });
});
