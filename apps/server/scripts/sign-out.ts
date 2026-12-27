/**
 * Signs an account out on every device, keeping its password (a lost or lent PC).
 *
 *   pnpm --filter server user:signout --username neo
 */
import { signOutEverywhere } from "../src/accounts";
import { fail, flags, withAuth } from "./cli";

try {
  const args = flags({ username: { type: "string" } });
  if (!args.username) throw new Error("Usage: user:signout --username <name>");
  const ended = await withAuth((auth) => signOutEverywhere(auth, args.username!));
  console.log(`Signed "${args.username}" out of ${ended} session(s)`);
} catch (error) {
  fail(error);
}
