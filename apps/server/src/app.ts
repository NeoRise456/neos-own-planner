import { Hono, type Context } from "hono";
import { cors } from "hono/cors";
import type { Auth } from "./auth";
import type { Config } from "./config";

export interface AppDeps {
  auth: Auth;
  config: Config;
  /** Throws when the database can't be reached (used by `/health`). */
  pingDatabase: () => Promise<void>;
  /**
   * The address of the connection's other end (in Node: the socket's). Used as
   * the client IP when no proxy set `X-Forwarded-For`, so the login rate limit
   * still counts per IP instead of in one bucket shared by everyone.
   */
  remoteAddress?: (c: Context) => string | undefined;
}

/**
 * The HTTP API. Better Auth answers everything under `/api/auth/*`
 * (sign-in, sign-out, session, `/token` for PowerSync, `/jwks`).
 * The sync upload endpoint (`/api/upload`) joins in step 7.5.
 */
export function createApp({ auth, config, pingDatabase, remoteAddress }: AppDeps) {
  const app = new Hono();

  // Dokploy / Docker health check: the process answers and Postgres is reachable.
  app.get("/health", async (c) => {
    try {
      await pingDatabase();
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
