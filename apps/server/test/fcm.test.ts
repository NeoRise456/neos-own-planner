import { jwtVerify } from "jose";
import { beforeEach, describe, expect, it } from "vitest";
import { type FcmNotification, createFcm, parseFcmCredential } from "../src/fcm";
import { FakeGoogle, keys, refusal, serviceAccount, unreachable } from "./fake-google";

const NOW = Date.parse("2026-12-16T17:50:00.400-05:00");
let google: FakeGoogle;
let now: number;
beforeEach(() => {
  google = new FakeGoogle();
  now = NOW;
});
const client = (options = {}) => createFcm(parseFcmCredential(serviceAccount()), { fetch: google.fetch, now: () => now, ...options });
const GYM: FcmNotification = {
  token: "phone-1",
  title: "Gym",
  body: "Starts 18:00 · in 10m",
  channel: "reminders",
  tag: "abc",
  data: { type: "reminder" },
  expiresAt: Date.parse("2026-12-16T18:00:00-05:00"),
};

describe("a send", () => {
  it("is what FCM's HTTP v1 expects: high priority, only data so none replaces another, gone at its moment", async () => {
    expect(await client().send(GYM)).toEqual({ status: "sent" });
    expect(google.urls).toEqual(["https://fcm.googleapis.com/v1/projects/planner-test/messages:send"]);
    expect(google.got).toEqual([
      {
        token: "phone-1",
        data: { type: "reminder", title: "Gym", message: "Starts 18:00 · in 10m", channelId: "reminders", tag: "abc" },
        android: { priority: "HIGH", ttl: "599s" },
      },
    ]);
  });

  it("past its moment, goes now or never", async () => {
    await client().send({ ...GYM, expiresAt: NOW - 30_000 });
    expect(google.got[0]!.android.ttl).toBe("0s");
  });
});

describe("the access token", () => {
  it("is asked for with a request signed by the service account", async () => {
    await client().send(GYM);
    const { payload, protectedHeader } = await jwtVerify(google.assertions[0]!, keys.publicKey, { currentDate: new Date(NOW) });
    const iat = Math.floor(NOW / 1000);
    expect(protectedHeader.alg).toBe("RS256");
    expect(payload).toEqual({
      iss: "push@planner-test.iam.gserviceaccount.com",
      scope: "https://www.googleapis.com/auth/firebase.messaging",
      aud: "https://oauth2.googleapis.com/token",
      iat,
      exp: iat + 3600,
    });
  });

  it("is shared, and renewed before it ends or when FCM refuses it", async () => {
    const fcm = client();
    await Promise.all([fcm.send(GYM), fcm.send(GYM)]);
    now += 54 * 60_000;
    await fcm.send(GYM);
    expect(google.assertions).toHaveLength(1);
    now += 2 * 60_000;
    google.next = [refusal(401, "UNAUTHENTICATED")];
    expect(await fcm.send(GYM)).toEqual({ status: "retry", reason: "FCM answered 401 UNAUTHENTICATED" });
    await fcm.send(GYM);
    expect(google.bearers).toEqual(["Bearer access-1", "Bearer access-1", "Bearer access-1", "Bearer access-2", "Bearer access-3"]);
  });

  it("refused, says why; a passing failure can be tried again", async () => {
    const fcm = client();
    google.nextAccess = [
      () => Response.json({ error: "invalid_grant", error_description: "Invalid JWT Signature." }, { status: 400 }),
      () => new Response("oops", { status: 503 }),
      unreachable,
    ];
    expect(await fcm.send(GYM)).toEqual({ status: "refused", reason: "Google didn't accept the credential: 400 invalid_grant Invalid JWT Signature.", credential: true });
    expect(await fcm.send(GYM)).toMatchObject({ status: "retry" });
    expect(await fcm.send(GYM)).toEqual({ status: "retry", reason: "Google can't be reached (ECONNREFUSED)" });
    expect(await fcm.send(GYM)).toEqual({ status: "sent" });
    expect(google.got).toHaveLength(1);
  });
});

describe("Google's answers", () => {
  it("tell a dead token, a passing failure and one that stays", async () => {
    const fcm = client();
    const date = new Date(NOW - 400 + 90_000).toUTCString();
    const cases = [
      [refusal(404, "NOT_FOUND", "UNREGISTERED"), { status: "dead" }],
      // Not a dead phone: the project doesn't exist.
      [refusal(404, "NOT_FOUND"), { status: "refused", reason: "FCM answered 404 NOT_FOUND" }],
      [refusal(400, "INVALID_ARGUMENT", "INVALID_ARGUMENT"), { status: "refused", reason: "FCM answered 400 INVALID_ARGUMENT" }],
      [refusal(403, "PERMISSION_DENIED"), { status: "refused", reason: "FCM answered 403 PERMISSION_DENIED", credential: true }],
      [refusal(403, "PERMISSION_DENIED", "SENDER_ID_MISMATCH"), { status: "refused", reason: "FCM answered 403 SENDER_ID_MISMATCH" }],
      [refusal(503, "UNAVAILABLE", "UNAVAILABLE"), { status: "retry", reason: "FCM answered 503 UNAVAILABLE" }],
      [refusal(503, "UNAVAILABLE", undefined, { "retry-after": "30" }), { status: "retry", waitMs: 30_000, reason: "FCM answered 503 UNAVAILABLE" }],
      [refusal(503, "UNAVAILABLE", undefined, { "retry-after": date }), { status: "retry", waitMs: 89_600, reason: "FCM answered 503 UNAVAILABLE" }],
      [refusal(429, "RESOURCE_EXHAUSTED", "QUOTA_EXCEEDED"), { status: "retry", waitMs: 60_000, reason: "FCM answered 429 QUOTA_EXCEEDED" }],
      [() => new Response("<html>", { status: 502 }), { status: "retry", reason: "FCM answered 502" }],
      [unreachable, { status: "retry", reason: "Google can't be reached (ECONNREFUSED)" }],
    ] as const;
    for (const [answer, result] of cases) {
      google.next = [answer];
      expect(await fcm.send(GYM)).toEqual(result);
    }
  });

  it("don't wait forever", async () => {
    google.next = [() => new Promise<Response>(() => {})];
    expect(await client({ timeoutMs: 30 }).send(GYM)).toEqual({ status: "retry", reason: "Google didn't answer in time" });
  });
});
