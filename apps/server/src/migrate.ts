/** `pnpm --filter server migrate`: create or update the server's tables, then exit. */
import { createAuth } from "./auth";
import { loadConfig } from "./config";
import { createPool, migrateAuth } from "./db";

const config = loadConfig();
const pool = createPool(config.databaseUrl);
try {
  const changes = await migrateAuth(createAuth(config, pool));
  console.log(changes.length ? changes.map((c) => `  ${c}`).join("\n") : "  auth tables up to date");
} finally {
  await pool.end();
}
