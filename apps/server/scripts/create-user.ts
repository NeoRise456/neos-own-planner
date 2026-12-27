/**
 * Makes an account (sign-up is closed over HTTP).
 *
 *   pnpm --filter server user:create --username neo --email you@example.com [--name "Neo"]
 *
 * Asks for the password at a hidden prompt, or reads it from stdin when piped.
 * In production, run it inside the server container (Dokploy → the app → Terminal):
 *   node --import tsx scripts/create-user.ts --username … --email …
 */
import { createAccount } from "../src/accounts";
import { fail, flags, readPassword, withAuth } from "./cli";

try {
  const args = flags({ username: { type: "string" }, email: { type: "string" }, name: { type: "string" } });
  if (!args.username || !args.email) {
    throw new Error("Usage: user:create --username <name> --email <address> [--name <display name>]");
  }
  const password = await readPassword();
  const user = await withAuth(
    (auth) => createAccount(auth, { username: args.username!, email: args.email!, password, name: args.name }),
    { allowSignUp: true },
  );
  console.log(`Created account "${user.username}" (id ${user.id})`);
} catch (error) {
  fail(error);
}
