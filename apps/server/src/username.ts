/**
 * Username rules (decided 2026-12-17). Applied by Better Auth's `username`
 * plugin after normalizing (`validationOrder: post-normalization`), so they hold
 * the same at sign-in and when an account is made.
 */

export const USERNAME_MIN = 3;
export const USERNAME_MAX = 30;

/** Spaces around are dropped and letters lowercased: `" Neo "` is `neo`. */
export function normalizeUsername(username: string): string {
  return username.trim().toLowerCase();
}

/**
 * `a–z`, `0–9`, `.` and `-`; starts and ends with a letter or digit; never two
 * `.`/`-` in a row. (Length is checked by the plugin: 3–30.)
 */
const USERNAME_PATTERN = /^[a-z0-9]+(?:[.-][a-z0-9]+)*$/;

export function isValidUsername(username: string): boolean {
  return USERNAME_PATTERN.test(username);
}

/**
 * Names no account may take: they read as the system's own. Checked only when
 * an account is made (signing in with one just fails, as no such account exists).
 */
export const RESERVED_USERNAMES: ReadonlySet<string> = new Set([
  "admin",
  "administrator",
  "root",
  "system",
  "support",
  "help",
  "api",
  "auth",
  "sync",
  "server",
  "www",
  "mail",
  "planner",
  "neoplanner",
  "powersync",
  "null",
  "undefined",
]);
