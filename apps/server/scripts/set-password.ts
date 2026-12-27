/**
 * Sets a new password for an account and signs it out on every device.
 *
 *   pnpm --filter server user:password --username neo
 *
 * Asks for the password at a hidden prompt, or reads it from stdin when piped.
 */
import { setPassword } from "../src/accounts";
import { fail, flags, readPassword, withAuth } from "./cli";

try {
  const args = flags({ username: { type: "string" } });
  if (!args.username) throw new Error("Usage: user:password --username <name>");
  const password = await readPassword();
  await withAuth((auth) => setPassword(auth, args.username!, password));
  console.log(`New password set for "${args.username}"; every session was signed out`);
} catch (error) {
  fail(error);
}
