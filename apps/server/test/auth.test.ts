import { createLocalJWKSet, decodeProtectedHeader, jwtVerify, type JSONWebKeySet } from "jose";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { setPassword, signOutEverywhere } from "../src/accounts";
import { bearer, startServer, type TestServer } from "./setup";

const PASSWORD = "correct horse battery";
let server: TestServer;
let userId: string;

type SessionBody = { user: { id: string; username: string }; session: { expiresAt: string } };

beforeAll(async () => {
  server = await startServer();
  ({ id: userId } = await server.createAccount({ username: "neo", email: "Neo@Example.test", password: PASSWORD }));
});
afterAll(() => server.close());

async function signedIn(username = "neo", password = PASSWORD): Promise<string> {
  const res = await server.signIn(username, password, server.newIp());
  expect(res.status).toBe(200);
  const token = res.headers.get("set-auth-token");
  expect(token).toBeTruthy();
  return token!;
}

describe("health", () => {
  it("answers ok while the database is reachable", async () => {
    const res = await server.request("/health");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  it("answers 503 when the database is down", async () => {
    server.setDatabaseUp(false);
    try {
      expect((await server.request("/health")).status).toBe(503);
    } finally {
      server.setDatabaseUp(true);
    }
  });
});

describe("accounts", () => {
  it("can't be made over HTTP: sign-up is closed", async () => {
    const res = await server.request("/api/auth/sign-up/email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username: "intruder", email: "x@example.test", password: PASSWORD, name: "x" }),
    });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { code: string }).code).toBe("EMAIL_PASSWORD_SIGN_UP_DISABLED");
  });

  it("are made by the server script, with unique usernames", async () => {
    await expect(
      server.createAccount({ username: "NEO", email: "other@example.test", password: PASSWORD }),
    ).rejects.toThrow();
  });

  it("follow the username rules: normalized first, then a–z 0–9 . - only, 3–30 long", async () => {
    const made = await server.createAccount({ username: "  Ana.Maria ", email: "ana@example.test", password: PASSWORD });
    expect(made.username).toBe("ana.maria");
    for (const bad of ["jo", "josé", "neo_planner", "ana..maria", "-neo", "x".repeat(31)]) {
      await expect(
        server.createAccount({ username: bad, email: `${bad.length}${bad.charCodeAt(0)}@example.test`, password: PASSWORD }),
      ).rejects.toThrow();
    }
  });

  it("can't take a reserved name", async () => {
    await expect(
      server.createAccount({ username: "Admin", email: "admin@example.test", password: PASSWORD }),
    ).rejects.toThrow(/reserved/);
  });

  it("need a password of 6+ characters", async () => {
    const shorty = { username: "shorty", email: "shorty@example.test" };
    await expect(server.createAccount({ ...shorty, password: "k7m2x" })).rejects.toThrow();
    await server.createAccount({ ...shorty, password: "k7m2xq" });
    expect((await server.signIn("shorty", "k7m2xq", server.newIp())).status).toBe(200);
  });
});

describe("sign in", () => {
  it("with username + password gives a session token in set-auth-token (no Origin header, like the Rust client)", async () => {
    const res = await server.signIn("neo", PASSWORD, server.newIp());
    expect(res.status).toBe(200);
    expect(res.headers.get("set-auth-token")).toMatch(/\S+/);
    const body = (await res.json()) as SessionBody;
    expect(body.user.username).toBe("neo");
  });

  it("ignores the username's case and the spaces around it", async () => {
    expect((await server.signIn("Neo", PASSWORD, server.newIp())).status).toBe(200);
    expect((await server.signIn("  NEO ", PASSWORD, server.newIp())).status).toBe(200);
  });

  it("has one way in: no email sign-in, no username availability check", async () => {
    const post = (path: string, body: object) =>
      server.request(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    expect((await post("/api/auth/sign-in/email", { email: "neo@example.test", password: PASSWORD })).status).toBe(404);
    expect((await post("/api/auth/is-username-available", { username: "neo" })).status).toBe(404);
  });

  it("refuses a wrong password or an unknown user, the same way", async () => {
    const wrong = await server.signIn("neo", "wrong password!", server.newIp());
    const unknown = await server.signIn("nobody", PASSWORD, server.newIp());
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    const code = async (r: Response) => ((await r.json()) as { code: string }).code;
    expect(await code(wrong)).toBe(await code(unknown));
  });

  it("is rate-limited per IP: the 6th attempt in a minute gets 429", async () => {
    const ip = server.newIp();
    for (let i = 0; i < 5; i++) {
      expect((await server.signIn("neo", "wrong password!", ip)).status).toBe(401);
    }
    expect((await server.signIn("neo", PASSWORD, ip)).status).toBe(429);
    // Another IP is not affected.
    expect((await server.signIn("neo", PASSWORD, server.newIp())).status).toBe(200);
  });

  it("counts per socket address when no proxy set X-Forwarded-For (not one bucket for everyone)", async () => {
    for (let i = 0; i < 5; i++) {
      expect((await server.signInDirect("neo", "wrong password!", "192.0.2.7")).status).toBe(401);
    }
    expect((await server.signInDirect("neo", PASSWORD, "192.0.2.7")).status).toBe(429);
    expect((await server.signInDirect("neo", PASSWORD, "192.0.2.8")).status).toBe(200);
  });
});

describe("session (bearer)", () => {
  it("the token reads the session back", async () => {
    const token = await signedIn();
    const res = await server.request("/api/auth/get-session", { headers: bearer(token) });
    expect(res.status).toBe(200);
    const body = (await res.json()) as SessionBody;
    expect(body.user.id).toBe(userId);
    expect(body.user.username).toBe("neo");
  });

  it("lasts about 90 days", async () => {
    const token = await signedIn();
    const body = (await (await server.request("/api/auth/get-session", { headers: bearer(token) })).json()) as SessionBody;
    const days = (new Date(body.session.expiresAt).getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(89);
    expect(days).toBeLessThanOrEqual(90);
  });

  it("sign-out ends it", async () => {
    const token = await signedIn();
    const out = await server.request("/api/auth/sign-out", { method: "POST", headers: bearer(token) });
    expect(out.status).toBe(200);
    expect((await server.request("/api/auth/token", { headers: bearer(token) })).status).toBe(401);
  });

  it("a made-up token gets nothing", async () => {
    expect((await server.request("/api/auth/token", { headers: bearer("not-a-real-token") })).status).toBe(401);
  });
});

describe("token for PowerSync", () => {
  it("needs a session", async () => {
    expect((await server.request("/api/auth/token")).status).toBe(401);
  });

  it("is a short EdDSA JWT that verifies against /api/auth/jwks, with sub = user id and no personal data", async () => {
    const session = await signedIn();
    const res = await server.request("/api/auth/token", { headers: bearer(session) });
    expect(res.status).toBe(200);
    const { token } = (await res.json()) as { token: string };

    const jwksRes = await server.request("/api/auth/jwks");
    expect(jwksRes.status).toBe(200);
    const jwks = (await jwksRes.json()) as JSONWebKeySet;
    expect(jwks.keys.length).toBeGreaterThan(0);
    for (const key of jwks.keys) expect(key).not.toHaveProperty("d"); // public keys only

    const header = decodeProtectedHeader(token);
    expect(header.alg).toBe("EdDSA");
    expect(jwks.keys.map((k) => k.kid)).toContain(header.kid); // PowerSync needs a matching kid

    const { payload } = await jwtVerify(token, createLocalJWKSet(jwks), {
      issuer: "http://localhost:3000",
      audience: "powersync-test",
    });
    expect(payload.sub).toBe(userId);
    expect(payload.exp! - payload.iat!).toBe(600);
    expect(JSON.stringify(payload)).not.toMatch(/example\.test|neo/i);
  });
});

describe("set password (server script)", () => {
  it("changes the password and signs out every device", async () => {
    await server.createAccount({ username: "lost", email: "lost@example.test", password: PASSWORD });
    const oldSession = await signedIn("lost");

    await setPassword(server.auth, "Lost", "a brand new password");

    expect((await server.request("/api/auth/token", { headers: bearer(oldSession) })).status).toBe(401);
    expect((await server.signIn("lost", PASSWORD, server.newIp())).status).toBe(401);
    expect((await server.signIn("lost", "a brand new password", server.newIp())).status).toBe(200);
  });

  it("refuses an unknown account or a short password", async () => {
    await expect(setPassword(server.auth, "nobody", "long enough pw")).rejects.toThrow(/No account/);
    await expect(setPassword(server.auth, "neo", "short")).rejects.toThrow(/characters/);
  });
});

describe("sign out everywhere (server script)", () => {
  it("ends every session of the account but keeps the password", async () => {
    await server.createAccount({ username: "lent", email: "lent@example.test", password: PASSWORD });
    const a = await signedIn("lent");
    const b = await signedIn("lent");

    expect(await signOutEverywhere(server.auth, " Lent ")).toBe(2);

    for (const token of [a, b]) {
      expect((await server.request("/api/auth/token", { headers: bearer(token) })).status).toBe(401);
    }
    expect((await server.signIn("lent", PASSWORD, server.newIp())).status).toBe(200);
  });

  it("refuses an unknown account", async () => {
    await expect(signOutEverywhere(server.auth, "nobody")).rejects.toThrow(/No account/);
  });
});

describe("CORS", () => {
  it("lets the desktop webview call the API and read set-auth-token", async () => {
    const res = await server.request("/api/auth/sign-in/username", {
      method: "OPTIONS",
      headers: {
        origin: "http://tauri.localhost",
        "access-control-request-method": "POST",
        "access-control-request-headers": "content-type",
      },
    });
    expect(res.headers.get("access-control-allow-origin")).toBe("http://tauri.localhost");
    const signIn = await server.app.request("http://localhost:3000/api/auth/sign-in/username", {
      method: "POST",
      headers: { origin: "http://tauri.localhost", "content-type": "application/json", "x-forwarded-for": server.newIp() },
      body: JSON.stringify({ username: "neo", password: PASSWORD }),
    });
    expect(signIn.status).toBe(200);
    expect(signIn.headers.get("access-control-expose-headers")).toMatch(/set-auth-token/i);
  });

  it("doesn't open the API to other sites", async () => {
    const res = await server.request("/api/auth/sign-in/username", {
      method: "OPTIONS",
      headers: { origin: "https://evil.example", "access-control-request-method": "POST" },
    });
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
  });
});
