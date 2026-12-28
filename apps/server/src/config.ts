import { type FcmCredential, parseFcmCredential } from "./fcm";

/**
 * Server settings, read once from the environment. Every secret comes from
 * here (a `.env` file in development, Dokploy's environment in production);
 * nothing secret is ever written in the repo. See `.env.example`.
 */
export interface Config {
  /** Postgres connection string. */
  databaseUrl: string;
  /** Signs session tokens and encrypts the JWT private keys. At least 32 characters. */
  authSecret: string;
  /** Public URL of this server, e.g. `https://api.planner.neomaticlabs.com`. Also the JWT issuer. */
  publicUrl: string;
  /** The `aud` PowerSync expects (one of `client_auth.audience` in its config). */
  powersyncAudience: string;
  /** Browser origins allowed to call the API (the desktop webview). */
  trustedOrigins: string[];
  /** Reverse proxies in front of the server (IPs or CIDRs), skipped when reading the client IP. */
  trustedProxies: string[];
  /** Login attempts allowed per IP per minute. */
  signInPerMinute: number;
  port: number;
  /** Google's credential for the phones' reminders. Undefined: the server runs without them. */
  fcm: FcmCredential | undefined;
  /** What's wrong with the credential that was set, without its value. Never stops the server: the desktops don't need it. */
  fcmProblem: string | undefined;
}

type Env = Record<string, string | undefined>;

/** Origins of the Tauri webview: the built app on Windows, and `pnpm dev`. */
const DEFAULT_ORIGINS = ["http://tauri.localhost", "http://localhost:1420"];

export function loadConfig(env: Env = process.env): Config {
  const problems: string[] = [];
  const required = (name: string): string => {
    const value = env[name]?.trim();
    if (!value) problems.push(`${name} is required`);
    return value ?? "";
  };

  const databaseUrl = required("DATABASE_URL");
  const authSecret = required("BETTER_AUTH_SECRET");
  if (authSecret && authSecret.length < 32) {
    problems.push("BETTER_AUTH_SECRET must be at least 32 characters (openssl rand -base64 32)");
  }

  const publicUrl = (env.BETTER_AUTH_URL?.trim() || "http://localhost:3000").replace(/\/+$/, "");
  if (!/^https?:\/\//.test(publicUrl)) problems.push("BETTER_AUTH_URL must start with http:// or https://");

  const port = integer(env.PORT, 3000, "PORT", problems);
  const signInPerMinute = integer(env.SIGN_IN_PER_MINUTE, 5, "SIGN_IN_PER_MINUTE", problems);

  const fcmText = env.FCM_SERVICE_ACCOUNT?.trim();
  let fcm: FcmCredential | undefined;
  let fcmProblem: string | undefined;
  if (fcmText) {
    try {
      fcm = parseFcmCredential(fcmText);
    } catch (error) {
      fcmProblem = `FCM_SERVICE_ACCOUNT ${(error as Error).message}`;
    }
  }

  if (problems.length > 0) {
    throw new Error(`Invalid server settings:\n- ${problems.join("\n- ")}`);
  }

  return {
    databaseUrl,
    authSecret,
    publicUrl,
    powersyncAudience: env.POWERSYNC_AUDIENCE?.trim() || "powersync-dev",
    trustedOrigins: list(env.TRUSTED_ORIGINS) ?? DEFAULT_ORIGINS,
    trustedProxies: list(env.TRUSTED_PROXIES) ?? [],
    signInPerMinute,
    port,
    fcm,
    fcmProblem,
  };
}

function list(value: string | undefined): string[] | undefined {
  if (value === undefined || value.trim() === "") return undefined;
  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function integer(value: string | undefined, fallback: number, name: string, problems: string[]): number {
  if (value === undefined || value.trim() === "") return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    problems.push(`${name} must be a positive whole number`);
    return fallback;
  }
  return parsed;
}
