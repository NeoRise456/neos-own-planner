import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { signOutEverywhere } from "../src/accounts";
import { type DeviceMessage, createDeviceHub } from "../src/devices";
import { createFcm, parseFcmCredential } from "../src/fcm";
import { type Push, createPush } from "../src/push";
import { sendDueReminders } from "../src/reminders";
import { FakeGoogle, refusal, serviceAccount, unreachable } from "./fake-google";
import { type TestServer, bearer, startServer } from "./setup";

const PASSWORD = "correct horse battery";
const ZONE = "America/Bogota";
let server: TestServer;
let google: FakeGoogle;
let push: Push;
/** The server's clock: waiting for another try moves it. */
let now: number;
let waits: number[];
let log: ReturnType<typeof vi.spyOn>;
const ids: Record<string, string> = {};

beforeAll(async () => {
  server = await startServer();
  for (const username of ["neo", "ana"]) ids[username] = (await server.createAccount({ username, email: `${username}@example.test`, password: PASSWORD })).id;
});
afterAll(() => server.close());
beforeEach(async () => {
  for (const table of ["tasks", "routines", "routine_entries", "settings", "reminders_sent", '"session"']) await server.db.exec(`DELETE FROM ${table}`);
  google = new FakeGoogle();
  waits = [];
  now = 0;
  push = createPush({
    db: server.db,
    fcm: createFcm(parseFcmCredential(serviceAccount()), { fetch: google.fetch, now: () => now }),
    now: () => now,
    wait: async (ms) => {
      waits.push(ms);
      now += ms;
    },
  });
  log?.mockRestore();
  log = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterAll(() => log.mockRestore());

const signIn = async (username: string) => (await server.signIn(username, PASSWORD, server.newIp())).headers.get("set-auth-token")!;
const register = (session: string, body: unknown) =>
  server.request("/api/devices/push", { method: "PUT", headers: { ...bearer(session), "content-type": "application/json" }, body: JSON.stringify(body) });
/** A signed-in phone, registered. Returns its session token. */
async function phone(username: string, token: string | null, timeZone = ZONE): Promise<string> {
  const session = await signIn(username);
  expect((await register(session, { token, timeZone })).status).toBe(204);
  return session;
}
const devices = () => server.db.query<{ owner_id: string; kind: string; time_zone: string; push_token: string | null }>("SELECT owner_id, kind, time_zone, push_token FROM devices ORDER BY connected_at");

async function insert(table: string, username: string, row: Record<string, string | number | null>) {
  const columns = { owner_id: ids[username]!, ...row };
  const names = Object.keys(columns);
  await server.db.query(`INSERT INTO ${table} (${names.join(", ")}) VALUES (${names.map((_, i) => `$${i + 1}`).join(", ")})`, Object.values(columns));
}
const GYM = { id: "gym", title: "Gym", start_date: "2026-12-16", start_time: "18:00" };
/** A round at a local time in Bogota, without waiting for the phones. */
const roundOnly = (local: string, hub = server.hub) => {
  now = Date.parse(`${local}:00-05:00`);
  return sendDueReminders({ db: server.db, hub, push }, now);
};
const round = async (local: string) => {
  await roundOnly(local);
  await push.idle();
};

describe("PUT /api/devices/push", () => {
  it("registers the phone, and updates it", async () => {
    const session = await phone("neo", "token-1");
    expect(await devices()).toEqual([{ owner_id: ids.neo, kind: "android", time_zone: ZONE, push_token: "token-1" }]);
    expect((await register(session, { token: "token-2", timeZone: "Europe/Madrid" })).status).toBe(204);
    expect(await devices()).toEqual([{ owner_id: ids.neo, kind: "android", time_zone: "Europe/Madrid", push_token: "token-2" }]);
  });

  it("refuses what isn't a token and a zone, and anyone without a session", async () => {
    const session = await signIn("neo");
    const answer = async (body: unknown, token = session) => {
      const res = await register(token, body);
      return [res.status, ((await res.json()) as { error: string }).error];
    };
    expect(await answer({ token: "t", timeZone: ZONE }, "nonsense")).toEqual([401, "unauthorized"]);
    for (const body of [null, [], "x", {}, { timeZone: ZONE }, { token: "", timeZone: ZONE }, { token: "a b", timeZone: ZONE }, { token: 7, timeZone: ZONE }, { token: "x".repeat(4097), timeZone: ZONE }, { token: "t" }]) {
      expect(await answer(body)).toEqual([400, "malformed"]);
    }
    expect(await answer({ token: "t", timeZone: "Nowhere/Land" })).toEqual([400, "unknown_time_zone"]);
    expect(await answer({ token: "x".repeat(20_000), timeZone: ZONE })).toEqual([413, "too_large"]);
    expect(await devices()).toEqual([]);
  });

  it("a null token stops the notifications and keeps the phone", async () => {
    const session = await phone("neo", "token-1");
    expect((await register(session, { token: null, timeZone: ZONE })).status).toBe(204);
    expect(await devices()).toEqual([{ owner_id: ids.neo, kind: "android", time_zone: ZONE, push_token: null }]);
    await insert("tasks", "neo", GYM);
    await round("2026-12-16T17:50");
    expect(google.got).toEqual([]);
  });

  it("a token that comes with another account leaves the first", async () => {
    await phone("neo", "token-1");
    await phone("ana", "token-1");
    expect((await devices()).map((d) => [d.owner_id, d.push_token])).toEqual([[ids.neo, null], [ids.ana, "token-1"]]);
    await insert("tasks", "neo", GYM);
    await round("2026-12-16T17:50");
    expect(google.got).toEqual([]);
  });

  it("the last device to register or connect gives the account its zone", async () => {
    await phone("neo", "token-1", "Europe/Madrid");
    await phone("neo", "token-2", "America/Bogota");
    await insert("tasks", "neo", GYM);
    await round("2026-12-16T17:50");
    expect(google.tokens().sort()).toEqual(["token-1", "token-2"]);
  });

  it("a failure never writes the token in the log", async () => {
    const session = await signIn("neo");
    await server.db.exec("ALTER TABLE devices ADD CONSTRAINT broken CHECK (push_token <> 'secret-token')");
    expect((await register(session, { token: "secret-token", timeZone: ZONE })).status).toBe(500);
    await server.db.exec("ALTER TABLE devices DROP CONSTRAINT broken");
    expect(log).toHaveBeenCalledTimes(1);
    expect(String(log.mock.calls[0]![0])).toBe("Error: Could not register a phone (23514)");
    expect(log.mock.calls[0]).not.toContainEqual(expect.objectContaining({ detail: expect.anything() }));
  });
});

describe("a reminder on the phone", () => {
  it("goes out once, to every phone of the account, with only what opens the task", async () => {
    await phone("neo", "phone");
    await phone("neo", "tablet");
    await phone("ana", "other");
    await insert("tasks", "neo", { ...GYM, notes: "private", due_date: "2026-12-20" });
    await round("2026-12-16T17:50");
    await round("2026-12-16T17:51");
    expect(google.tokens().sort()).toEqual(["phone", "tablet"]);
    const tag = "start:gym:2026-12-16T18:00";
    expect(google.got.find((m) => m.token === "phone")).toEqual({
      token: "phone",
      data: { type: "reminder", taskId: "gym", day: "2026-12-16", tag, title: "Gym", message: "Starts 18:00", channelId: "reminders", categoryId: "reminder" },
      android: { priority: "HIGH", ttl: "600s" },
    });
  });

  it("expires at the task's moment; one at the moment itself, after core's 5 minutes", async () => {
    await phone("neo", "phone");
    await insert("tasks", "neo", { ...GYM, id: "late", start_time: "17:53" });
    await insert("tasks", "neo", { ...GYM, id: "now", start_time: "17:50", remind_start: "0" });
    await insert("tasks", "neo", { ...GYM, id: "trip", start_date: "2026-12-23", start_time: "17:50", remind_start: "10080" });
    await round("2026-12-16T17:50");
    const ttl = Object.fromEntries(google.got.map((m) => [m.data.taskId, m.android.ttl]));
    expect(ttl).toEqual({ late: "180s", now: "300s", trip: `${7 * 24 * 3600}s` });
  });

  it("counts the expiry in the account's own zone", async () => {
    await phone("neo", "phone", "Europe/Madrid");
    await insert("settings", "neo", { id: "settings", utc_offset: -300, summary_on: 0 });
    await insert("tasks", "neo", GYM);
    await round("2026-12-16T17:55");
    expect(google.got.map((m) => m.android.ttl)).toEqual(["300s"]);
  });

  it("carries the day of a routine task that isn't stored, and of one that was moved", async () => {
    await phone("neo", "phone");
    await insert("routines", "neo", { id: "uni", title: "Uni", start_date: "2026-12-01", end_date: "2026-12-31", lineage: "uni", published_at: "2026-12-01T08:00-05:00" });
    const versions = JSON.stringify([{ from: "2026-12-01", title: "Calculus", tags: [], rule: { freq: "daily", interval: 1 }, perDay: { kind: "times", times: [{ startTime: "18:00" }] } }]);
    await insert("routine_entries", "neo", { id: "calc", routine_id: "uni", versions });
    await insert("tasks", "neo", { id: "moved", title: "Calculus", start_date: "2026-12-16", start_time: "20:00", routine_entry_id: "calc", occurrence_date: "2026-12-14", occurrence_slot: 1 });
    await insert("tasks", "neo", { id: "paper", title: "Paper", due_date: "2026-12-16", due_time: "20:20" });
    await round("2026-12-16T17:50");
    await round("2026-12-16T19:50");
    expect(google.got.map((m) => [m.data.title, m.data.day])).toEqual([["Calculus", "2026-12-16"], ["Calculus", "2026-12-14"], ["Paper", "2026-12-16"]]);
    expect(google.got[1]!.data.taskId).toBe("moved");
    expect(new Set(google.got.map((m) => m.data.tag)).size).toBe(3);
  });

  it("a very long title is cut, so the message fits", async () => {
    await phone("neo", "phone");
    await insert("tasks", "neo", { ...GYM, title: "🏋️".repeat(3000) });
    await round("2026-12-16T17:50");
    expect([...google.got[0]!.data.title!]).toHaveLength(200);
    expect(Buffer.byteLength(JSON.stringify(google.got[0]))).toBeLessThan(4096);
  });

  it("the morning summary has its own channel and lasts 5 minutes", async () => {
    await phone("neo", "phone");
    await insert("tasks", "neo", GYM);
    await round("2026-12-16T08:00");
    expect(google.got).toMatchObject([
      { data: { type: "summary", day: "2026-12-16", title: "Today", message: "1 task · first at 18:00", channelId: "summary" }, android: { ttl: "300s" } },
    ]);
    expect(Object.keys(google.got[0]!.data).sort()).toEqual(["channelId", "day", "message", "tag", "title", "type"]);
  });

  it("without a credential, the desktop's still go out", async () => {
    await phone("neo", "phone");
    await insert("tasks", "neo", GYM);
    await sendDueReminders({ db: server.db, hub: server.hub }, Date.parse("2026-12-16T17:50:00-05:00"));
    expect(await server.db.query("SELECT key FROM reminders_sent")).toHaveLength(1);
    expect(google.got).toEqual([]);
  });
});

describe("only live sessions", () => {
  it("not after signing out, from the phone or from the server, or when the session expired", async () => {
    const session = await phone("neo", "phone");
    await insert("tasks", "neo", GYM);
    await server.request("/api/auth/sign-out", { method: "POST", headers: { ...bearer(session), "content-type": "application/json" }, body: "{}" });
    expect(await devices()).toEqual([]);
    await phone("neo", "phone");
    await signOutEverywhere(server.auth, "neo");
    expect(await devices()).toEqual([]);

    await phone("neo", "expired");
    await server.db.exec(`UPDATE "session" SET "expiresAt" = '2026-12-16T00:00:00Z'`);
    await phone("neo", "alive");
    await round("2026-12-16T17:50");
    expect(google.tokens()).toEqual(["alive"]);
  });

  it("nor when it signs out while a try is waiting; a new token is used instead of the old one", async () => {
    const [leaving, staying] = [await phone("neo", "leaving"), await phone("neo", "old")];
    await insert("tasks", "neo", GYM);
    google.phone = {
      leaving: async () => {
        await server.request("/api/auth/sign-out", { method: "POST", headers: { ...bearer(leaving), "content-type": "application/json" }, body: "{}" });
        return refusal(503, "UNAVAILABLE")();
      },
      old: async () => {
        await register(staying, { token: "new", timeZone: ZONE });
        return refusal(503, "UNAVAILABLE")();
      },
    };
    await round("2026-12-16T17:50");
    expect(google.tokens().sort()).toEqual(["leaving", "new", "old"]);
  });
});

describe("when Google fails", () => {
  it("a dead token is removed; the other phones still get theirs", async () => {
    await phone("neo", "dead");
    await phone("neo", "alive");
    google.phone.dead = refusal(404, "NOT_FOUND", "UNREGISTERED");
    await insert("tasks", "neo", GYM);
    await round("2026-12-16T17:50");
    expect((await devices()).map((d) => d.push_token)).toEqual([null, "alive"]);
    expect(google.tokens().sort()).toEqual(["alive", "dead"]);
    expect(waits).toEqual([]);
  });

  it("a passing failure is tried again as the same notification, with what's left of its time", async () => {
    await phone("neo", "phone");
    google.next = [unreachable, refusal(503, "UNAVAILABLE", undefined, { "retry-after": "45" })];
    await insert("tasks", "neo", GYM);
    await round("2026-12-16T17:50");
    expect(google.got).toHaveLength(3);
    expect(waits[0]).toBeGreaterThanOrEqual(10_000);
    expect(waits[1]).toBe(45_000);
    expect(new Set(google.got.map((m) => m.data.tag)).size).toBe(1);
    expect(Number.parseInt(google.got[2]!.android.ttl)).toBe(Math.floor((600_000 - waits[0]! - waits[1]!) / 1000));
    expect(log).not.toHaveBeenCalled();
  });

  it("one waiting for another try is dropped if its task is ticked, moved or deleted", async () => {
    await phone("neo", "phone");
    await insert("tasks", "neo", GYM);
    const changes = [
      "UPDATE tasks SET done_at = '2026-12-16T17:50-05:00'",
      "UPDATE tasks SET start_time = '20:00'",
      "DELETE FROM tasks",
    ];
    for (const change of changes) {
      await server.db.exec("DELETE FROM reminders_sent; DELETE FROM tasks");
      await insert("tasks", "neo", GYM);
      google.got = [];
      google.next = [
        async () => {
          await server.db.exec(change);
          return refusal(503, "UNAVAILABLE")();
        },
      ];
      await round("2026-12-16T17:50");
      expect(google.got, change).toHaveLength(1);
    }
  });

  it("gives up after a few tries, before its moment, or at once when it's our mistake", async () => {
    await phone("neo", "phone");
    google.phone.phone = unreachable;
    await insert("tasks", "neo", GYM);
    await round("2026-12-16T17:50");
    expect(google.got).toHaveLength(5);

    google.got = [];
    await insert("tasks", "neo", { ...GYM, id: "soon", start_time: "18:32" });
    await round("2026-12-16T18:31");
    expect(google.got.map((m) => m.android.ttl)).toEqual(["60s", expect.stringMatching(/^(4\d|50)s$/), expect.stringMatching(/^(2\d|30)s$/)]);
    expect(now).toBeLessThan(Date.parse("2026-12-16T18:32:00-05:00"));

    google.got = [];
    google.phone.phone = refusal(403, "PERMISSION_DENIED", "SENDER_ID_MISMATCH");
    await insert("tasks", "neo", { ...GYM, id: "more", start_time: "20:00" });
    await round("2026-12-16T19:50");
    expect(google.got).toHaveLength(1);
    expect(log.mock.calls.map((c: unknown[]) => c[0])).toEqual([
      `A push for account ${ids.neo} wasn't sent: Google can't be reached (ECONNREFUSED)`,
      `A push for account ${ids.neo} wasn't sent: Google can't be reached (ECONNREFUSED)`,
      `A push for account ${ids.neo} wasn't sent: FCM answered 403 SENDER_ID_MISMATCH`,
    ]);
  });

  it("a refused credential is said once, not once per reminder, and again if it breaks after working", async () => {
    await phone("neo", "phone");
    await phone("neo", "tablet");
    const badKey = () => Response.json({ error: "invalid_grant", error_description: "Invalid JWT Signature." }, { status: 400 });
    const noRole = refusal(403, "PERMISSION_DENIED");
    let hour = 9;
    const remind = async () => {
      const [start, at] = [`${++hour}:00`, `${hour - 1}:50`];
      await insert("tasks", "neo", { ...GYM, id: start, start_time: start });
      await round(`2026-12-16T${at.padStart(5, "0")}`);
    };
    const lines = () => log.mock.calls.map((c: unknown[]) => c[0]);

    google.nextAccess = [badKey, badKey, badKey, badKey];
    await remind();
    await remind();
    google.nextAccess = [];
    expect(lines()).toEqual(["Phone reminders aren't going out: Google refuses FCM_SERVICE_ACCOUNT (Google didn't accept the credential: 400 invalid_grant Invalid JWT Signature.)"]);

    log.mockClear();
    await remind();
    google.phone = { phone: noRole, tablet: noRole };
    await remind();
    await remind();
    expect(lines()).toEqual(["Phone reminders aren't going out: Google refuses FCM_SERVICE_ACCOUNT (FCM answered 403 PERMISSION_DENIED)"]);
  });

  it("one that never answers doesn't hold the desktop's, the round or the next one", async () => {
    const session = await signIn("neo");
    const { session: pc } = (await (await server.request("/api/auth/get-session", { headers: bearer(session) })).json()) as { session: { id: string } };
    const hub = createDeviceHub(server.db);
    const got: DeviceMessage[] = [];
    await hub.register({ sessionId: pc.id, ownerId: ids.neo!, kind: "desktop", timeZone: ZONE });
    hub.opened({ sessionId: pc.id, ownerId: ids.neo! }, { send: (text) => got.push(JSON.parse(text) as DeviceMessage), close: () => {} });
    await phone("neo", "phone");
    const answers: ((response: Response) => void)[] = [];
    google.phone.phone = () => new Promise<Response>((resolve) => answers.push(resolve));
    await insert("tasks", "neo", GYM);
    await insert("tasks", "neo", { ...GYM, id: "call", start_time: "18:01" });

    await roundOnly("2026-12-16T17:50", hub);
    await roundOnly("2026-12-16T17:51", hub);
    expect(got.map((m) => m.key)).toEqual(["start:gym:2026-12-16T18:00", "start:call:2026-12-16T18:01"]);
    await vi.waitFor(() => expect(google.got).toHaveLength(2));
    for (const answer of answers) answer(Response.json({}));
    await push.idle();
  });

  it("the server stops without waiting for the tries left", async () => {
    await phone("neo", "phone");
    const patient = createPush({ db: server.db, fcm: createFcm(parseFcmCredential(serviceAccount()), { fetch: google.fetch }) });
    google.phone.phone = unreachable;
    patient.send(ids.neo!, { type: "summary", key: "summary:x", day: "2026-12-16", title: "Today", body: "" }, Date.now() + 3_600_000, async () => undefined);
    await vi.waitFor(() => expect(google.got).toHaveLength(1));
    const start = Date.now();
    await patient.stop();
    expect(Date.now() - start).toBeLessThan(1000);
    expect(google.got).toHaveLength(1);
  });
});
