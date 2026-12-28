/**
 * Sends a real test reminder to an account's phones and says what Google answered. For when a
 * reminder doesn't arrive.
 *
 *   pnpm --filter server push:try --username neo [--type summary] [--task <id>] [--minutes 10] [--count 3]
 *
 * `--minutes`: how far away its moment is; Google stops trying then. `--task`: a saved task, so a
 * tap opens it. `--as proxy`: drawn by Play services instead (docs/MOBILE.md, to compare them).
 * In production, inside the server container, from /repo/apps/server:
 *   node --import tsx scripts/push-try.ts --username …
 */
import { loadConfig } from "../src/config";
import { createPool, poolDatabase } from "../src/db";
import { createFcm } from "../src/fcm";
import { SHAPES, type Shape, shapedFetch, tryPush } from "../src/push-try";
import { fail, flags } from "./cli";

const whole = (name: string, value: string | undefined, fallback: number, max: number): number => {
  const number = value === undefined ? fallback : Number(value);
  if (!Number.isInteger(number) || number < 1 || number > max) throw new Error(`--${name} must be a whole number from 1 to ${max}`);
  return number;
};

try {
  const text = { type: "string" } as const;
  const args = flags({ username: text, type: text, task: text, minutes: text, count: text, as: text });
  if (!args.username) throw new Error("Usage: push:try --username <name> [--type reminder|summary] [--task <id>] [--minutes 10] [--count 1]");
  const type = args.type ?? "reminder";
  if (type !== "reminder" && type !== "summary") throw new Error("--type is reminder or summary");
  const shape = (args.as ?? "data") as Shape;
  if (!SHAPES.includes(shape)) throw new Error(`--as is one of: ${SHAPES.join(", ")}`);
  const options = { username: args.username, type, taskId: args.task, minutes: whole("minutes", args.minutes, 10, 10_080), count: whole("count", args.count, 1, 10) } as const;

  const config = loadConfig();
  if (!config.fcm) throw new Error(`${config.fcmProblem ?? "FCM_SERVICE_ACCOUNT isn't set"}: this server doesn't send to phones`);
  console.log(`Firebase project ${config.fcm.projectId}`);
  const pool = createPool(config.databaseUrl);
  try {
    const accepted = await tryPush(poolDatabase(pool), createFcm(config.fcm, { fetch: shapedFetch(shape) }), options, console.log);
    if (!accepted) process.exitCode = 1;
  } finally {
    await pool.end();
  }
} catch (error) {
  fail(error);
}
