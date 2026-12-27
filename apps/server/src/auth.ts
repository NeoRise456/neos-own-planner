import { betterAuth, type BetterAuthOptions } from "better-auth";
import { bearer } from "better-auth/plugins/bearer";
import { jwt } from "better-auth/plugins/jwt";
import { username } from "better-auth/plugins/username";
import type { Config } from "./config";
import { USERNAME_MAX, USERNAME_MIN, isValidUsername, normalizeUsername } from "./username";

/** A session lasts 90 days and is extended on use (at most once a day): no regular sign-in. */
const SESSION_DAYS = 90;

/**
 * Lifetime of the JWT handed to PowerSync. PowerSync accepts at most 60 min and
 * can't revoke a token, so keep it short; the app asks for a new one when it expires.
 */
export const SYNC_TOKEN_LIFETIME = "10m";

export interface AuthOptions {
  /**
   * Open sign-up, without signing the new user in. Only the account scripts
   * (`scripts/create-user.ts`) use this, in-process; the HTTP server never
   * does — accounts are made on the server, not by visitors.
   */
  allowSignUp?: boolean;
}

/**
 * Better Auth for NeoPlanner (PLAN.md §7, "Auth"):
 * - username + password (`username` plugin); the account also keeps an email, for recovery only;
 * - sign-up closed (`disableSignUp`);
 * - `bearer`: the apps send `Authorization: Bearer <session token>` (no cookies);
 * - `jwt`: `GET /api/auth/token` gives a short JWT for PowerSync, which checks it
 *   against `GET /api/auth/jwks`. Its `sub` is the user id (rows are filtered by `owner_id`);
 * - login attempts rate-limited per IP, counted in Postgres.
 */
export function createAuth(config: Config, database: BetterAuthOptions["database"], options: AuthOptions = {}) {
  return betterAuth({
    appName: "NeoPlanner",
    baseURL: config.publicUrl,
    secret: config.authSecret,
    database,
    trustedOrigins: config.trustedOrigins,
    telemetry: { enabled: false },
    // One way in: username + password. Email sign-in would be a second door
    // (the email is for recovery only), and the availability check would let
    // anyone find out which usernames exist.
    disabledPaths: ["/sign-in/email", "/is-username-available"],
    emailAndPassword: {
      enabled: true,
      disableSignUp: !options.allowSignUp,
      autoSignIn: false,
      minPasswordLength: 10,
    },
    session: {
      expiresIn: SESSION_DAYS * 24 * 60 * 60,
      updateAge: 24 * 60 * 60,
    },
    rateLimit: {
      enabled: true,
      storage: "database",
      customRules: {
        "/sign-in/username": { window: 60, max: config.signInPerMinute },
      },
    },
    advanced: {
      ipAddress: { trustedProxies: config.trustedProxies },
    },
    plugins: [
      username({
        minUsernameLength: USERNAME_MIN,
        maxUsernameLength: USERNAME_MAX,
        usernameNormalization: normalizeUsername,
        usernameValidator: isValidUsername,
        validationOrder: { username: "post-normalization" },
      }),
      bearer(),
      jwt({
        jwt: {
          issuer: config.publicUrl,
          audience: config.powersyncAudience,
          expirationTime: SYNC_TOKEN_LIFETIME,
          // Only the standard claims (sub, iat, exp, iss, aud): no email or
          // name in a token that other services read.
          definePayload: () => ({}),
        },
      }),
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;
