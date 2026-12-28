/**
 * Google's push service, FCM (HTTP v1): the credential, the access token and one send. Who
 * gets a push and when it's tried again is `push.ts`. Nothing here logs or puts in an error
 * the credential, an access token or a device's token.
 */
import { type KeyObject, createPrivateKey, sign } from "node:crypto";

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SCOPE = "https://www.googleapis.com/auth/firebase.messaging";
/** Google's own calls time out at 10 s; it asks senders not to give up sooner. */
const TIMEOUT_MS = 10_000;
/** Renew an access token this long before it ends. */
const RENEW_BEFORE_MS = 5 * 60_000;

/** A service account allowed to send (role "Firebase Cloud Messaging API Admin"). */
export interface FcmCredential {
  projectId: string;
  clientEmail: string;
  /** A `KeyObject`, which prints as `PrivateKeyObject {}`: the key can't end up in a log. */
  privateKey: KeyObject;
}

/**
 * Reads the service account's key file: its JSON, or that JSON in base64 (one line, safe in
 * any `.env`). Throws what's wrong, never quoting the value: the parsers' own errors do.
 */
export function parseFcmCredential(value: string): FcmCredential {
  const text = value.trimStart().startsWith("{") ? value : Buffer.from(value, "base64").toString("utf8");
  let file: Record<string, unknown>;
  try {
    file = JSON.parse(text) as Record<string, unknown>;
    if (typeof file !== "object" || file === null) throw new Error();
  } catch {
    throw new Error("isn't a service account key file, as JSON or in base64");
  }
  if (file.type !== "service_account") throw new Error(`isn't a service account key ("type" must be "service_account"; google-services.json is another file)`);
  const field = (name: string): string => {
    const found = file[name];
    if (typeof found !== "string" || found.trim() === "") throw new Error(`has no "${name}"`);
    return found;
  };
  const projectId = field("project_id");
  const clientEmail = field("client_email");
  const pem = field("private_key");
  let privateKey: KeyObject;
  try {
    privateKey = createPrivateKey(pem);
  } catch {
    throw new Error(`has a "private_key" that can't be read (cut short, or its line breaks were lost)`);
  }
  if (privateKey.asymmetricKeyType !== "rsa") throw new Error(`has a "private_key" that isn't RSA`);
  return { projectId, clientEmail, privateKey };
}

/** One notification for one phone. */
export interface FcmNotification {
  token: string;
  title: string;
  body: string;
  /** The app's Android channel. */
  channel: string;
  /** Which of the app's sets of buttons it carries. Unset: none. */
  category?: string;
  /** What it's about. One with the same tag replaces the one on screen. */
  tag: string;
  /** What the app reads when it's tapped. Text only. */
  data: Record<string, string>;
  /** When Google stops trying to deliver it (epoch ms). */
  expiresAt: number;
}

export type FcmResult =
  | { status: "sent" }
  /** The app is gone from that phone, or its token was replaced. */
  | { status: "dead" }
  /** Passing: worth another try, not sooner than `waitMs` when Google said so. */
  | { status: "retry"; reason: string; waitMs?: number }
  /** Repeating won't help. `credential`: it's ours, so every send fails; otherwise, this message or phone. */
  | { status: "refused"; reason: string; credential?: true };

export interface FcmOptions {
  fetch?: typeof fetch;
  now?: () => number;
  timeoutMs?: number;
}

export type Fcm = ReturnType<typeof createFcm>;

export function createFcm(credential: FcmCredential, { fetch: request = fetch, now = Date.now, timeoutMs = TIMEOUT_MS }: FcmOptions = {}) {
  let access: { token: string; renewAt: number } | undefined;
  let asking: Promise<string> | undefined;

  /** The access token; phones reached at the same time share one request for it. */
  function accessToken(): Promise<string> {
    if (access && now() < access.renewAt) return Promise.resolve(access.token);
    asking ??= askAccessToken().finally(() => {
      asking = undefined;
    });
    return asking;
  }

  async function askAccessToken(): Promise<string> {
    const issued = Math.floor(now() / 1000);
    const claims = { iss: credential.clientEmail, scope: SCOPE, aud: TOKEN_URL, iat: issued, exp: issued + 3600 };
    const unsigned = `${base64url({ alg: "RS256", typ: "JWT" })}.${base64url(claims)}`;
    const assertion = `${unsigned}.${sign("RSA-SHA256", Buffer.from(unsigned), credential.privateKey).toString("base64url")}`;
    const response = await request(TOKEN_URL, {
      method: "POST",
      body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const body = await jsonOf(response);
    if (!response.ok) {
      const outcome = outcomeOf(response, now());
      throw new Failure(
        `Google didn't accept the credential: ${[response.status, body.error, body.error_description].filter(Boolean).join(" ")}`,
        outcome.status === "refused" ? { ...outcome, credential: true } : outcome,
      );
    }
    if (typeof body.access_token !== "string") throw new Failure("Google's answer had no access token", { status: "retry" });
    const lifetime = typeof body.expires_in === "number" ? body.expires_in * 1000 : 0;
    access = { token: body.access_token, renewAt: now() + lifetime - RENEW_BEFORE_MS };
    return body.access_token;
  }

  return {
    projectId: credential.projectId,

    /** Never throws. */
    async send(notification: FcmNotification): Promise<FcmResult> {
      try {
        const token = await accessToken();
        const response = await request(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(credential.projectId)}/messages:send`, {
          method: "POST",
          headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
          body: JSON.stringify({ message: messageOf(notification, now()) }),
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (response.ok) {
          await response.body?.cancel();
          return { status: "sent" };
        }
        const { status, errorCode } = errorOf(await jsonOf(response));
        // Only this code: a plain 404 is a wrong project, and would wipe every phone's token.
        if (errorCode === "UNREGISTERED") return { status: "dead" };
        const reason = ["FCM answered", response.status, errorCode ?? status].filter(Boolean).join(" ");
        // Our access token ended early (the key was changed): ask for another one.
        if (response.status === 401) {
          if (access?.token === token) access = undefined;
          return { status: "retry", reason };
        }
        // Without FCM's own code, it's the service account: it lacks the role, or the API is off.
        if (response.status === 403 && errorCode === undefined) return { status: "refused", reason, credential: true };
        return { ...outcomeOf(response, now()), reason };
      } catch (error) {
        if (error instanceof Failure) return { ...error.outcome, reason: error.message };
        // No network, or no answer in time.
        return { status: "retry", reason: networkReason(error) };
      }
    },
  };
}

/**
 * The message, and nothing else about the task (docs/MOBILE.md "Reminders"). It has no
 * `notification` on purpose: of several of those waiting for a phone without signal, Google
 * only delivers the last. expo-notifications draws it instead, in native code, from these names.
 */
function messageOf({ token, title, body, channel, category, tag, data, expiresAt }: FcmNotification, now: number) {
  return {
    token,
    data: { ...data, title, message: body, channelId: channel, ...(category !== undefined && { categoryId: category }), tag },
    android: {
      // What a message with only data doesn't get by itself: it wakes a sleeping phone.
      priority: "HIGH",
      // Rounded down, so it never arrives after its moment. "0s": now or never.
      ttl: `${Math.max(0, Math.floor((expiresAt - now) / 1000))}s`,
    },
  };
}

type Outcome = { status: "retry"; waitMs?: number } | { status: "refused"; credential?: true };

class Failure extends Error {
  constructor(
    message: string,
    readonly outcome: Outcome,
  ) {
    super(message);
  }
}

/** Too many requests and Google's own failures pass; any other refusal stays. */
function outcomeOf(response: Response, now: number): Outcome {
  if (response.status !== 429 && response.status < 500) return { status: "refused" };
  const waitMs = retryAfter(response.headers.get("retry-after"), now) ?? (response.status === 429 ? 60_000 : undefined);
  return waitMs === undefined ? { status: "retry" } : { status: "retry", waitMs };
}

/** `Retry-After` is seconds or a date. */
function retryAfter(value: string | null, now: number): number | undefined {
  if (!value) return undefined;
  const ms = /^\d+$/.test(value.trim()) ? Number(value) * 1000 : Date.parse(value) - now;
  return Number.isNaN(ms) ? undefined : Math.max(0, ms);
}

async function jsonOf(response: Response): Promise<Record<string, unknown>> {
  const body: unknown = await response.json().catch(() => null);
  return typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
}

/** `{ error: { status, details: [{ "@type": "…FcmError", errorCode }] } }` */
function errorOf(body: Record<string, unknown>): { status?: string; errorCode?: string } {
  const error = (body.error ?? {}) as { status?: string; details?: unknown };
  const details = Array.isArray(error.details) ? (error.details as { "@type"?: string; errorCode?: string }[]) : [];
  return { status: error.status, errorCode: details.find((d) => d?.["@type"]?.endsWith("FcmError"))?.errorCode };
}

function networkReason(error: unknown): string {
  if (error instanceof Error && error.name === "TimeoutError") return "Google didn't answer in time";
  const code = error instanceof Error ? (error.cause as { code?: string } | undefined)?.code : undefined;
  return `Google can't be reached${code ? ` (${code})` : ""}`;
}

const base64url = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
