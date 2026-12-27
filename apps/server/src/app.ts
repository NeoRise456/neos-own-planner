import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { cors } from "hono/cors";
import type { Auth } from "./auth";
import type { Config } from "./config";
import type { Database } from "./db";
import { MAX_CHANGES, applyUpload } from "./upload";

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export interface AppDeps {
  auth: Auth;
  config: Config;
  db: Database;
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
export function createApp({ auth, config, db, remoteAddress }: AppDeps) {
  const app = new Hono();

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
