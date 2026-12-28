/** Google's two addresses, without Google: the access token and FCM's send. */
import { generateKeyPairSync } from "node:crypto";

export const keys = generateKeyPairSync("rsa", { modulusLength: 2048 });

/** A service account's key file, made up. */
export function serviceAccount(changes: Record<string, unknown> = {}): string {
  return JSON.stringify({
    type: "service_account",
    project_id: "planner-test",
    client_email: "push@planner-test.iam.gserviceaccount.com",
    private_key: keys.privateKey.export({ type: "pkcs8", format: "pem" }),
    ...changes,
  });
}

export interface SentMessage {
  token: string;
  notification: { title: string; body: string };
  data: Record<string, string>;
  android: { priority: string; ttl: string; collapse_key: string; notification: { channel_id: string; tag: string } };
}

type Answer = () => Response | Promise<Response>;

/** FCM's error, in the shape of its documentation. */
export const refusal =
  (code: number, status: string, errorCode?: string, headers: Record<string, string> = {}): Answer =>
  () =>
    Response.json(
      { error: { code, message: "…", status, details: errorCode ? [{ "@type": "type.googleapis.com/google.firebase.fcm.v1.FcmError", errorCode }] : [] } },
      { status: code, headers },
    );
export const unreachable: Answer = () => Promise.reject(new TypeError("fetch failed", { cause: { code: "ECONNREFUSED" } }));

export class FakeGoogle {
  /** Every send, also the ones refused. */
  got: SentMessage[] = [];
  urls: string[] = [];
  bearers: (string | null)[] = [];
  /** The signed requests for an access token. */
  assertions: string[] = [];
  /** Answers to the next sends; none left = accepted. */
  next: Answer[] = [];
  /** The same for the access token. */
  nextAccess: Answer[] = [];
  /** Decides by phone, before `next`. */
  phone: Record<string, Answer> = {};

  tokens = () => this.got.map((m) => m.token);

  fetch = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = String(input);
    // Like the real one: gives up when the signal says so.
    const aborted = new Promise<never>((_, reject) => init.signal?.addEventListener("abort", () => reject(init.signal!.reason as Error)));
    aborted.catch(() => {});
    if (url === "https://oauth2.googleapis.com/token") {
      const form = init.body as URLSearchParams;
      this.assertions.push(form.get("assertion")!);
      const answer = this.nextAccess.shift() ?? (() => Response.json({ access_token: `access-${this.assertions.length}`, expires_in: 3600, token_type: "Bearer" }));
      return Promise.race([answer(), aborted]);
    }
    const { message } = JSON.parse(init.body as string) as { message: SentMessage };
    this.urls.push(url);
    this.got.push(message);
    this.bearers.push(new Headers(init.headers).get("authorization"));
    const answer = this.phone[message.token] ?? this.next.shift() ?? (() => Response.json({ name: "projects/planner-test/messages/1" }));
    return Promise.race([answer(), aborted]);
  }) as typeof fetch;
}
