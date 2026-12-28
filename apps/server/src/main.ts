import { getConnInfo } from "@hono/node-server/conninfo";
import { createApp } from "./app";
import { createAuth } from "./auth";
import { loadConfig } from "./config";
import { createPool, poolDatabase } from "./db";
import { createDeviceHub } from "./devices";
import { createFcm } from "./fcm";
import { listen } from "./listen";
import { createPush } from "./push";
import { sendDueReminders, startScheduler } from "./reminders";

const config = loadConfig();
const pool = createPool(config.databaseUrl);
const db = poolDatabase(pool);
const hub = createDeviceHub(db);
const push = config.fcm && createPush({ db, fcm: createFcm(config.fcm) });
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
if (config.fcm) console.log(`Phone reminders on (Firebase project ${config.fcm.projectId})`);
else if (config.fcmProblem) console.error(`PHONE REMINDERS ARE OFF: ${config.fcmProblem}. Everything else works`);
else console.log("Phone reminders off: FCM_SERVICE_ACCOUNT isn't set");
const stopReminders = startScheduler(() => sendDueReminders({ db, hub, push }));

// Docker stops containers with SIGTERM: finish what's running, then close the pool.
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    void Promise.all([stopReminders().then(() => push?.stop()), server.close()])
      .then(() => pool.end())
      .finally(() => process.exit(0));
  });
}
