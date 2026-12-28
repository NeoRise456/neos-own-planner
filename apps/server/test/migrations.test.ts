import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { PGliteDialect } from "kysely-pglite-dialect";
import { expect, it } from "vitest";
import { createAuth } from "../src/auth";
import { migrateApp, migrateAuth } from "../src/db";
import { pgliteDatabase, testConfig } from "./setup";

const FILES = ["001_synced_tables.sql", "002_reminders.sql", "003_push_devices.sql", "004_reminder_sent_again.sql"];

async function emptyDatabase() {
  const pglite = new PGlite();
  await migrateAuth(createAuth(testConfig, { dialect: new PGliteDialect(pglite), type: "postgres" }));
  return { pglite, db: pgliteDatabase(pglite) };
}

// Each starts its own Postgres, slow on a busy computer.
const SLOW = { timeout: 30_000 };

it("run on an empty database, once", SLOW, async () => {
  const { pglite, db } = await emptyDatabase();
  expect(await migrateApp(db)).toEqual(FILES);
  expect(await migrateApp(db)).toEqual([]);
  await pglite.close();
});

it("003 and 004 run on a database already in use, and what it had stays", SLOW, async () => {
  const { pglite, db } = await emptyDatabase();
  await db.exec("CREATE TABLE app_migrations (name text PRIMARY KEY, ran_at timestamptz NOT NULL DEFAULT now())");
  for (const name of FILES.slice(0, 2)) {
    await db.exec(await readFile(new URL(`../migrations/${name}`, import.meta.url), "utf8"));
    await db.query("INSERT INTO app_migrations (name) VALUES ($1)", [name]);
  }
  await db.exec(`
    INSERT INTO "user" (id, name, email, "emailVerified", "createdAt", "updatedAt") VALUES ('u', 'neo', 'neo@example.test', false, now(), now());
    INSERT INTO "session" (id, "userId", token, "expiresAt", "createdAt", "updatedAt") VALUES ('pc', 'u', 'a', now(), now(), now()), ('pc2', 'u', 'b', now(), now(), now()), ('phone', 'u', 'c', now(), now(), now());
    INSERT INTO devices VALUES ('pc', 'u', 'desktop', 'America/Bogota', now()), ('pc2', 'u', 'desktop', 'America/Bogota', now());
    INSERT INTO reminders_sent VALUES ('u', 'start:gym:2026-12-16T18:00', now());
  `);
  expect(await migrateApp(db)).toEqual(FILES.slice(2));
  expect(await db.query("SELECT key, sent_local FROM reminders_sent")).toEqual([{ key: "start:gym:2026-12-16T18:00", sent_local: null }]);
  await db.exec("INSERT INTO devices VALUES ('phone', 'u', 'android', 'America/Bogota', now(), 'token')");
  expect(await db.query("SELECT session_id, kind, push_token FROM devices ORDER BY session_id")).toEqual([
    { session_id: "pc", kind: "desktop", push_token: null },
    { session_id: "pc2", kind: "desktop", push_token: null },
    { session_id: "phone", kind: "android", push_token: "token" },
  ]);
  await pglite.close();
});
