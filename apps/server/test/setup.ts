/**
 * A real server for tests, on PGlite (Postgres compiled to WASM, in memory):
 * the same SQL dialect and migrations as production, without Docker.
 */
import { PGlite } from "@electric-sql/pglite";
import { PGliteDialect } from "kysely-pglite-dialect";
import { createAccount, type NewAccount } from "../src/accounts";
import { createApp } from "../src/app";
import { createAuth } from "../src/auth";
import { loadConfig, type Config } from "../src/config";
import { migrateAuth } from "../src/db";

export const BASE = "http://localhost:3000";

export const testConfig: Config = loadConfig({
  DATABASE_URL: "postgres://unused",
  BETTER_AUTH_SECRET: "test-secret-test-secret-test-secret-0123",
  BETTER_AUTH_URL: BASE,
  POWERSYNC_AUDIENCE: "powersync-test",
  SIGN_IN_PER_MINUTE: "5",
});

export async function startServer() {
  const pglite = new PGlite();
  const database = { dialect: new PGliteDialect(pglite), type: "postgres" as const };
  const auth = createAuth(testConfig, database);
  const scriptAuth = createAuth(testConfig, database, { allowSignUp: true });
  await migrateAuth(auth);

  let databaseUp = true;
  const app = createApp({
    auth,
    config: testConfig,
    pingDatabase: async () => {
      if (!databaseUp) throw new Error("down");
      await pglite.query("select 1");
    },
    // Stands in for the socket address: tests pass it as Hono's env.
    remoteAddress: (c) => (c.env as { socketIp?: string } | undefined)?.socketIp,
  });

  let ipCounter = 0;
  return {
    app,
    auth,
    scriptAuth,
    setDatabaseUp: (up: boolean) => {
      databaseUp = up;
    },
    createAccount: (account: NewAccount) => createAccount(scriptAuth, account),
    /** A fresh client IP, so rate-limit counts don't leak between tests. */
    newIp: () => `203.0.113.${++ipCounter}`,
    request: (path: string, init: RequestInit = {}) => app.request(`${BASE}${path}`, init),
    signIn: (username: string, password: string, ip = "198.51.100.1") =>
      app.request(`${BASE}/api/auth/sign-in/username`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": ip },
        body: JSON.stringify({ username, password }),
      }),
    /** Sign-in straight from a socket, with no proxy header (a local run). */
    signInDirect: (username: string, password: string, socketIp: string) =>
      app.request(
        `${BASE}/api/auth/sign-in/username`,
        { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username, password }) },
        { socketIp },
      ),
    close: () => pglite.close(),
  };
}

export type TestServer = Awaited<ReturnType<typeof startServer>>;

export const bearer = (token: string) => ({ authorization: `Bearer ${token}` });
