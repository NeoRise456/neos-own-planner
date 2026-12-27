import { serve } from "@hono/node-server";
import { getConnInfo } from "@hono/node-server/conninfo";
import { createApp } from "./app";
import { createAuth } from "./auth";
import { loadConfig } from "./config";
import { createPool, poolDatabase } from "./db";

const config = loadConfig();
const pool = createPool(config.databaseUrl);
const auth = createAuth(config, pool);
const app = createApp({
  auth,
  config,
  db: poolDatabase(pool),
  remoteAddress: (c) => getConnInfo(c).remote.address,
});

const server = serve({ fetch: app.fetch, port: config.port }, (info) => {
  console.log(`NeoPlanner server on :${info.port} (public URL ${config.publicUrl})`);
});

// Docker stops containers with SIGTERM: finish open requests, then close the pool.
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    server.close(() => {
      void pool.end().finally(() => process.exit(0));
    });
  });
}
