/** `pnpm --filter server migrate`: create or update the server's tables, then exit. */
import { createAuth } from "./auth";
import { loadConfig } from "./config";
import { createPool, migrateApp, migrateAuth, poolDatabase } from "./db";

const config = loadConfig();
const pool = createPool(config.databaseUrl);
try {
  const changes = await migrateAuth(createAuth(config, pool));
  const files = await migrateApp(poolDatabase(pool));
  const lines = [...changes, ...files.map((f) => `ran ${f}`)];
  console.log(lines.length ? lines.map((c) => `  ${c}`).join("\n") : "  tables up to date");
} finally {
  await pool.end();
}
