import type { Auth } from "./auth";
import { RESERVED_USERNAMES, normalizeUsername } from "./username";

export interface NewAccount {
  username: string;
  /** Kept for account recovery only; never in tokens. */
  email: string;
  password: string;
  /** Display name; defaults to the username. */
  name?: string;
}

/**
 * Makes an account. Sign-up is closed over HTTP, so this runs on the server
 * (`pnpm --filter server user:create`) with an auth instance built with
 * `allowSignUp: true`. It goes through Better Auth's own sign-up, so the
 * username and password rules (length, characters, unique username and email,
 * hashing) are exactly the ones sign-in uses.
 */
export async function createAccount(auth: Auth, account: NewAccount): Promise<{ id: string; username: string }> {
  const username = normalizeUsername(account.username);
  if (RESERVED_USERNAMES.has(username)) throw new Error(`"${username}" is reserved`);
  const result = await auth.api.signUpEmail({
    body: {
      username,
      email: account.email.trim().toLowerCase(),
      password: account.password,
      name: account.name?.trim() || username,
    },
  });
  const user = result.user as { id: string; username?: string | null };
  return { id: user.id, username: user.username ?? username };
}

/**
 * Sets a new password and signs the account out everywhere (every session is
 * deleted, so a lost device loses access). The recovery path until password
 * reset by email exists.
 */
export async function setPassword(auth: Auth, username: string, password: string): Promise<void> {
  const ctx = await auth.$context;
  const { minPasswordLength, maxPasswordLength } = ctx.password.config;
  if (password.length < minPasswordLength || password.length > maxPasswordLength) {
    throw new Error(`The password must be ${minPasswordLength}–${maxPasswordLength} characters`);
  }
  const userId = await findUserId(auth, username);
  await ctx.internalAdapter.updatePassword(userId, await ctx.password.hash(password));
  await ctx.internalAdapter.deleteUserSessions(userId);
}

/**
 * Signs an account out on every device without touching its password (a lost
 * or lent PC). Returns how many sessions ended. Each device stops getting new
 * PowerSync tokens at once; a token already issued lives out its 10 minutes.
 */
export async function signOutEverywhere(auth: Auth, username: string): Promise<number> {
  const ctx = await auth.$context;
  const userId = await findUserId(auth, username);
  const sessions = await ctx.internalAdapter.listSessions(userId);
  await ctx.internalAdapter.deleteUserSessions(userId);
  return sessions.length;
}

async function findUserId(auth: Auth, username: string): Promise<string> {
  const ctx = await auth.$context;
  const user = await ctx.adapter.findOne<{ id: string }>({
    model: "user",
    where: [{ field: "username", value: normalizeUsername(username) }],
  });
  if (!user) throw new Error(`No account named "${username}"`);
  return user.id;
}
