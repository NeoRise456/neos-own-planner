import { getConnInfo } from "@hono/node-server/conninfo";
import { createApp } from "./app";
import { createAuth } from "./auth";
import { loadConfig } from "./config";
import { createPool, poolDatabase } from "./db";
import { createDeviceHub } from "./devices";
import { listen } from "./listen";
import { sendDueReminders, startScheduler } from "./reminders";

const config = loadConfig();
const pool = createPool(config.databaseUrl);
const db = poolDatabase(pool);
const hub = createDeviceHub(db);
const auth = createAuth(config, pool);
const app = createApp({
  auth,
  config,
  db,
  hub,
  remoteAddress: (c) => getConnInfo(c).remote.address,
});

const server = await listen({ fetch: app.fetch, port: config.port });
console.log(`NeoPlanner server on :${server.port} (public URL ${config.publicUrl})`);
const stopReminders = startScheduler(() => sendDueReminders({ db, hub }));

// Docker stops containers with SIGTERM: finish what's running, then close the pool.
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    void Promise.all([stopReminders(), server.close()])
      .then(() => pool.end())
      .finally(() => process.exit(0));
  });
}
