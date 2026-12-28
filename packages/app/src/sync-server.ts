/**
 * The requests sync makes to our API (apps/server/src/app.ts), and nothing else: what each
 * answer means is decided by who asks. The session token goes in and never comes out: every
 * error here is one of our own sentences, never the request's or the answer's text.
 */
import type { SignInAnswer } from "./account-backend";

/** What this needs from `fetch`. The app passes its own. */
export type HttpFetch = (
  url: string,
  init: { method: string; headers: Record<string, string>; body?: string; credentials: "omit"; redirect: "error"; signal: AbortSignal },
) => Promise<{ status: number; headers: { get(name: string): string | null }; json(): Promise<unknown> }>;

/** What the server needs to know about a phone to remind it of anything. */
export interface PushDevice {
  /** Google's address for this app on this phone; null = notifications aren't allowed. */
  token: string | null;
  /** IANA, "America/Bogota". */
  timeZone: string;
}

interface Answer {
  status: number;
  header(name: string): string | null;
  /** Undefined when it wasn't JSON (a proxy's page). */
  body: unknown;
}

const TIMEOUT_MS = 30_000;
/** An upload can be 4 MB, over a phone's connection. */
const UPLOAD_TIMEOUT_MS = 60_000;
/** Ending a session is best effort: it doesn't keep anyone waiting. */
const SIGN_OUT_TIMEOUT_MS = 8_000;
/** Seconds to wait when the server says "too many tries" without saying for how long. */
const DEFAULT_RETRY_AFTER = 60;

export const NOT_UNDERSTOOD = "The server's answer wasn't understood.";
export const answeredWith = (status: number) => `The server answered with an error (${status}).`;
export const isOk = (status: number) => status >= 200 && status < 300;

/** Why a sign-in was refused, from the answer's status; null = it wasn't. */
export function refusal(status: number, retryAfter: string | null): Exclude<SignInAnswer, { result: "ok" }> | null {
  if (isOk(status)) return null;
  // 422 = a username the server would never have: the same to whoever typed it.
  if (status === 401 || status === 422) return { result: "wrong-credentials" };
  if (status === 429) {
    const seconds = retryAfter?.trim() ?? "";
    return { result: "rate-limited", retryAfterSeconds: /^\d+$/.test(seconds) ? Number(seconds) : DEFAULT_RETRY_AFTER };
  }
  // The proxy answers, our server doesn't. 511 = a public Wi-Fi that wants its page accepted.
  if (status === 502 || status === 503 || status === 504 || status === 511) return { result: "unreachable" };
  return { result: "unknown", message: answeredWith(status) };
}

/**
 * Our server always answers in JSON. Something else did when it isn't: a café's Wi-Fi asking to
 * accept its page first, which is having no connection, whatever its status says. Only these are
 * worth believing from the proxy in front of our server: too large, too many tries, and down.
 */
const fromProxy = (status: number) => status === 413 || status === 429 || status >= 500;

export type SyncServer = ReturnType<typeof syncServer>;

export function syncServer(apiUrl: string, fetch: HttpFetch) {
  /** Fails (never hangs) when there's no answer in time, or when `stop` is aborted. */
  async function ask(
    method: "GET" | "POST" | "PUT",
    path: string,
    { token, body, stop, timeoutMs = TIMEOUT_MS }: { token?: string; body?: string; stop?: AbortSignal; timeoutMs?: number },
  ): Promise<Answer> {
    if (stop?.aborted) throw new Error("Syncing was stopped.");
    const request = new AbortController();
    const abort = () => request.abort();
    const timer = setTimeout(abort, timeoutMs);
    stop?.addEventListener("abort", abort);
    try {
      const response = await fetch(`${apiUrl}${path}`, {
        method,
        headers: {
          Accept: "application/json",
          ...(token !== undefined && { Authorization: `Bearer ${token}` }),
          ...(body !== undefined && { "Content-Type": "application/json" }),
        },
        ...(body !== undefined && { body }),
        // The server also sets a cookie on signing in. Kept, it would travel with the next account's requests.
        credentials: "omit",
        // Our server never sends anyone elsewhere; a public Wi-Fi does, and would get the password.
        redirect: "error",
        signal: request.signal,
      });
      // Read here, so the timeout also covers a connection cut halfway through the answer.
      // 204 says there's none; a café's page always has one.
      const parsed = response.status === 204 ? null : await response.json().catch(() => undefined);
      if (request.signal.aborted || (parsed === undefined && !fromProxy(response.status))) throw new Error();
      return { status: response.status, header: (name) => response.headers.get(name), body: parsed };
    } catch {
      throw new Error(stop?.aborted ? "Syncing was stopped." : "The server didn't answer.");
    } finally {
      clearTimeout(timer);
      stop?.removeEventListener("abort", abort);
    }
  }

  return {
    signIn: (username: string, password: string) =>
      ask("POST", "/api/auth/sign-in/username", { body: JSON.stringify({ username, password }) }),

    /** Best effort: with no connection the session just runs out on the server. */
    async endSession(token: string): Promise<void> {
      await ask("POST", "/api/auth/sign-out", { token, body: "{}", timeoutMs: SIGN_OUT_TIMEOUT_MS }).catch(() => {});
    },

    /** The short-lived token for PowerSync. */
    syncToken: (token: string, stop: AbortSignal) => ask("GET", "/api/auth/token", { token, stop }),

    /** Where the reminders reach this phone; `null` = it isn't allowed to show them. */
    pushDevice: (token: string, device: PushDevice) => ask("PUT", "/api/devices/push", { token, body: JSON.stringify(device) }),

    /** `changes`: each already in JSON. */
    upload: (token: string, owner: string, changes: string[], stop: AbortSignal) =>
      ask("POST", "/api/upload", {
        token,
        stop,
        body: `{"owner":${JSON.stringify(owner)},"changes":[${changes.join(",")}]}`,
        timeoutMs: UPLOAD_TIMEOUT_MS,
      }),
  };
}
