import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { createFcm, parseFcmCredential } from "../src/fcm";
import { type PushTry, type Shape, shapedFetch, tryPush } from "../src/push-try";
import { FakeGoogle, refusal, serviceAccount } from "./fake-google";
import { type TestServer, startServer } from "./setup";

const NOW = Date.parse("2026-12-16T17:50:20-05:00");
let server: TestServer;
let google: FakeGoogle;
let owner: string;

beforeAll(async () => {
  server = await startServer();
  owner = (await server.createAccount({ username: "neo", email: "neo@example.test", password: "correct horse battery" })).id;
});
afterAll(() => server.close());
beforeEach(async () => {
  await server.db.exec('DELETE FROM tasks; DELETE FROM reminders_sent; DELETE FROM "session"');
  google = new FakeGoogle();
});

/** A registered device, without going through the API. */
async function device(id: string, token: string | null, { kind = "android", ends = "2027-01-01T00:00Z" } = {}) {
  await server.db.query(`INSERT INTO "session" (id, "userId", token, "expiresAt", "createdAt", "updatedAt") VALUES ($1, $2, $1, $3, now(), now())`, [id, owner, ends]);
  await server.db.query("INSERT INTO devices (session_id, owner_id, kind, time_zone, connected_at, push_token) VALUES ($1, $2, $3, 'America/Bogota', '2026-12-16T12:00Z', $4)", [id, owner, kind, token]);
}
async function run(options: Partial<PushTry> = {}, shape: Shape = "notification") {
  const lines: string[] = [];
  const fcm = createFcm(parseFcmCredential(serviceAccount()), { fetch: shapedFetch(shape, google.fetch), now: () => NOW });
  const ok = await tryPush(server.db, fcm, { username: "neo", type: "reminder", minutes: 10, count: 1, ...options }, (line) => lines.push(line), () => NOW);
  return { ok, text: lines.join("\n") };
}

it("sends what push.ts sends, to the phones that can get it, and says why the others can't", async () => {
  await device("pc", null, { kind: "desktop" });
  await device("good", "secret-token");
  await device("blocked", null);
  await device("old", "expired-token", { ends: "2026-12-01T00:00Z" });
  await server.db.query("INSERT INTO reminders_sent VALUES ($1, 'start:gym:2026-12-15T18:00', '2026-12-15T22:50Z')", [owner]);
  const { ok, text } = await run();
  expect(ok).toBe(true);
  const tag = "start:push-try:2026-12-16T18:00";
  expect(google.got).toEqual([
    {
      token: "secret-token",
      notification: { title: "Test reminder", body: "Starts 18:00 · in 10m" },
      data: { type: "reminder", taskId: "push-try", day: "2026-12-16", tag },
      android: { priority: "HIGH", ttl: "600s", collapse_key: tag, notification: { channel_id: "reminders", tag } },
    },
  ]);
  expect(text).toMatch(/Google accepted it/);
  expect(text).toMatch(/session expired/);
  expect(text).toMatch(/no address/);
  expect(text).toContain("2026-12-15T22:50Z  start:gym:2026-12-15T18:00");
  expect(text).not.toMatch(/token|Phone 4/);
});

it("says what Google refused, and changes nothing", async () => {
  await device("phone", "secret-token");
  google.next = [refusal(404, "NOT_FOUND", "UNREGISTERED"), refusal(403, "PERMISSION_DENIED", "SENDER_ID_MISMATCH")];
  const gone = await run();
  const wrong = await run();
  expect([gone.ok, wrong.ok]).toEqual([false, false]);
  expect(gone.text).toMatch(/UNREGISTERED/);
  expect(wrong.text).toMatch(/403 SENDER_ID_MISMATCH/);
  expect(gone.text + wrong.text).not.toContain("secret-token");
  expect(await server.db.query("SELECT push_token FROM devices")).toEqual([{ push_token: "secret-token" }]);
});

it("a saved task, a summary, and several at once", async () => {
  await device("phone", "t");
  await server.db.query("INSERT INTO tasks (owner_id, id, title, start_date) VALUES ($1, 'essay', 'Essay', '2026-12-20')", [owner]);
  await run({ taskId: "essay" });
  await run({ type: "summary" });
  await run({ count: 3 });
  expect(google.got.map((m) => [m.notification.title, m.data.taskId, m.data.day])).toEqual([
    ["Essay", "essay", "2026-12-20"],
    ["Today", undefined, "2026-12-16"],
    ...[1, 2, 3].map((n) => [`Test reminder ${n} of 3`, "push-try", "2026-12-16"]),
  ]);
  expect(new Set(google.got.map((m) => m.data.tag)).size).toBe(5);
  await expect(run({ taskId: "nope" })).rejects.toThrow("isn't saved");
  await expect(run({ username: "nobody" })).rejects.toThrow('No account named "nobody"');
});

it("the other shapes carry the same", async () => {
  await device("phone", "t");
  for (const shape of ["proxy", "data", "v2"] as const) await run({}, shape);
  const [proxy, data, v2] = google.got as unknown as Record<string, Record<string, unknown>>[];
  const tag = "start:push-try:2026-12-16T18:00";
  expect(proxy!.android!.notification).toEqual({ channel_id: "reminders", tag, proxy: "ALLOW" });
  expect(data).toEqual({
    token: "t",
    data: { type: "reminder", taskId: "push-try", day: "2026-12-16", tag, title: "Test reminder", message: "Starts 18:00 · in 10m", channelId: "reminders" },
    android: { priority: "HIGH", ttl: "600s" },
  });
  expect(v2).toEqual({
    token: "t",
    android_v2: { ttl: "600s", data: { type: "reminder", taskId: "push-try", day: "2026-12-16", tag }, remote_notification: { notification: { title: "Test reminder", body: "Starts 18:00 · in 10m", channel_id: "reminders", tag } } },
  });
});
