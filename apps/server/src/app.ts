import { upgradeWebSocket } from "@hono/node-server";
import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { cors } from "hono/cors";
import type { Auth } from "./auth";
import type { Config } from "./config";
import type { Database } from "./db";
import { type Connection, type Device, type DeviceHub, registerPushDevice } from "./devices";
import { isTimeZone } from "./time-zone";
import { MAX_CHANGES, applyUpload } from "./upload";

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
/** Google doesn't say how long a token can be; they're under 200 characters today. */
const PUSH_TOKEN = /^[\x21-\x7e]{1,4096}$/;

export interface AppDeps {
  auth: Auth;
  config: Config;
  db: Database;
  /** The devices connected for reminders. */
  hub: DeviceHub;
  /**
   * The address of the connection's other end (in Node: the socket's). Used as
   * the client IP when no proxy set `X-Forwarded-For`, so the login rate limit
   * still counts per IP instead of in one bucket shared by everyone.
   */
  remoteAddress?: (c: Context) => string | undefined;
}

/**
 * The HTTP API. Better Auth answers everything under `/api/auth/*`
 * (sign-in, sign-out, session, `/token` for PowerSync, `/jwks`); `/api/upload` takes
 * the changes devices make (downloads go through PowerSync, never through here).
 */
export function createApp({ auth, config, db, hub, remoteAddress }: AppDeps) {
  const app = new Hono<{ Variables: { device: Device } }>();

  // Dokploy / Docker health check: the process answers and Postgres is reachable.
  app.get("/health", async (c) => {
    try {
      await db.query("select 1");
      return c.json({ ok: true });
    } catch {
      return c.json({ ok: false, error: "database unreachable" }, 503);
    }
  });

  // The desktop webview may call the API from its own origin. No cookies are
  // used (the apps send a bearer token), so no credentials mode.
  app.use(
    "/api/*",
    cors({
      origin: config.trustedOrigins,
      allowHeaders: ["Content-Type", "Authorization"],
      allowMethods: ["GET", "POST", "OPTIONS"],
      exposeHeaders: ["set-auth-token", "set-auth-jwt"],
      maxAge: 600,
    }),
  );

  app.on(["GET", "POST"], "/api/auth/*", (c) => auth.handler(withClientIp(c, remoteAddress)));

  /**
   * `{ owner, changes: [{ op, table, id, data }] }` → 200 `{ results: [...] }`, one per
   * change, in order. What the other answers mean to a device:
   * - 401: the session is over. Keep everything, sign in again.
   * - 409: the data on the device belongs to another account. Never upload it here.
   * - 400 / 413: the request itself is wrong (a bug, or not split); repeating won't help.
   * - 5xx: a passing problem, nothing was written. Repeat later.
   */
  app.post("/api/upload", bodyLimit({ maxSize: MAX_UPLOAD_BYTES, onError: (c) => c.json({ error: "too_large" }, 413) }), async (c) => {
    const session = await auth.api.getSession({ headers: c.req.raw.headers });
    if (!session) return c.json({ error: "unauthorized" }, 401);

    const body: unknown = await c.req.json().catch(() => null);
    const { owner, changes } = (body ?? {}) as { owner?: unknown; changes?: unknown };
    if (typeof owner !== "string" || !Array.isArray(changes)) return c.json({ error: "malformed" }, 400);
    if (owner !== session.user.id) return c.json({ error: "other_owner" }, 409);
    if (changes.length > MAX_CHANGES) return c.json({ error: "too_large", max: MAX_CHANGES }, 413);

    return c.json({ results: await applyUpload(db, session.user.id, changes) });
  });

  /**
   * The WebSocket a signed-in device keeps open for reminders (PLAN.md §7a):
   * `?timeZone=America/Bogota`, the session token as in every request. The server sends
   * `DeviceMessage`s; the device sends nothing. When its zone changes, it reconnects.
   */
  app.get(
    "/api/devices/connect",
    async (c, next) => {
      if (c.req.header("upgrade")?.toLowerCase() !== "websocket") return c.json({ error: "websocket_only" }, 426);
      const session = await auth.api.getSession({ headers: c.req.raw.headers });
      if (!session) return c.json({ error: "unauthorized" }, 401);
      const timeZone = c.req.query("timeZone") ?? "";
      if (!isTimeZone(timeZone)) return c.json({ error: "unknown_time_zone" }, 400);

      const device: Device = { sessionId: session.session.id, ownerId: session.user.id, kind: "desktop", timeZone };
      await hub.register(device);
      c.set("device", device);
      await next();
    },
    upgradeWebSocket((c) => {
      const { device } = c.var as { device: Device };
      let connection: Connection;
      return {
        onOpen(_event, socket) {
          connection = { send: (text) => socket.send(text), close: (code, reason) => socket.close(code, reason) };
          hub.opened(device, connection);
        },
        onClose: () => hub.closed(device.sessionId, connection),
      };
    }),
  );

  /**
   * A signed-in phone, when it opens and when its token or its zone changes:
   * `{ token, timeZone }` → 204. `token: null` when notifications aren't allowed: the phone
   * stays registered (its zone counts) and gets none. Signing out needs no call.
   */
  app.put("/api/devices/push", bodyLimit({ maxSize: 16 * 1024, onError: (c) => c.json({ error: "too_large" }, 413) }), async (c) => {
    const session = await auth.api.getSession({ headers: c.req.raw.headers });
    if (!session) return c.json({ error: "unauthorized" }, 401);

    const body: unknown = await c.req.json().catch(() => null);
    const { token, timeZone } = (body ?? {}) as { token?: unknown; timeZone?: unknown };
    const isToken = token === null || (typeof token === "string" && PUSH_TOKEN.test(token));
    if (!isToken || typeof timeZone !== "string") return c.json({ error: "malformed" }, 400);
    if (!isTimeZone(timeZone)) return c.json({ error: "unknown_time_zone" }, 400);

    await registerPushDevice(db, { sessionId: session.session.id, ownerId: session.user.id, timeZone, pushToken: token });
    return c.body(null, 204);
  });

  // Nothing about the failure leaves the server; the log has it.
  app.onError((error, c) => {
    console.error(error);
    return c.json({ error: "internal" }, 500);
  });

  app.notFound((c) => c.json({ error: "not found" }, 404));

  return app;
}

/**
 * Better Auth reads the client IP from `X-Forwarded-For`. Behind Traefik it's
 * always set (Traefik replaces whatever the client sent); without a proxy (local
 * runs) it's filled from the socket.
 */
function withClientIp(c: Context, remoteAddress: AppDeps["remoteAddress"]): Request {
  const request = c.req.raw;
  if (request.headers.has("x-forwarded-for")) return request;
  const ip = remoteAddress?.(c);
  if (!ip) return request;
  const headers = new Headers(request.headers);
  headers.set("x-forwarded-for", ip);
  return new Request(request, { headers, duplex: "half" } as RequestInit);
}
