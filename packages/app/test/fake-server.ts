/**
 * Our API as the connector sees it, in memory, answering whatever a test needs: its own
 * answers, a status in `next`, a cut connection or no answer at all.
 */
import type { HttpFetch } from "../src/index";

export const API = "http://api.test";
export const SYNC = "http://sync.test";

type Sent = { op: string; table: string; id: string; data: Record<string, unknown> | null };
type Odd = number | "cut" | "never" | ((sent: Sent[]) => Response);

export interface FakeRequest {
  path: string;
  token: string | null;
  body: { owner?: string; changes?: Sent[]; username?: string; token?: string | null; timeZone?: string } | null;
  credentials: string;
}

export function fakeServer() {
  let made = 0;
  const server = {
    /** Every request, in order. */
    log: [] as FakeRequest[],
    /** When each came. */
    times: [] as number[],
    /** token → user id */
    sessions: new Map<string, string>(),
    /** What each uploaded change was, in order: "table/id". */
    received: [] as string[],
    /** Answers for the next requests to a path, before its own ones. */
    next: { token: [] as Odd[], upload: [] as Odd[], signIn: [] as Odd[], signOut: [] as Odd[], push: [] as Odd[] },
    up: true,
    reject: new Map<string, string>(),

    paths: () => server.log.map((r) => r.path.replace("/api/", "").replace("auth/", "")),
    /** The sizes of the uploads sent. */
    uploads: () => server.log.filter((r) => r.path === "/api/upload").map((r) => r.body!.changes!.length),
  };

  const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

  const fetch: HttpFetch = async (url, init) => {
    const path = url.slice(API.length);
    const body = init.body === undefined ? null : (JSON.parse(init.body) as FakeRequest["body"]);
    const token = init.headers.Authorization?.replace("Bearer ", "") ?? null;
    server.times.push(Date.now());
    server.log.push({ path, token, body, credentials: init.credentials });

    const name = ({ "/api/auth/token": "token", "/api/upload": "upload", "/api/auth/sign-in/username": "signIn", "/api/auth/sign-out": "signOut", "/api/devices/push": "push" } as const)[path];
    if (!name) throw new Error(`Unknown path ${path}`);
    const odd = server.up ? server.next[name].shift() : "cut";
    // Like a real one, it says what it was doing: none of it may get out of the connector.
    if (odd === "cut") throw new TypeError(`Network request failed: ${url} ${JSON.stringify(init)}`);
    if (odd === "never") return new Promise((_, no) => init.signal.addEventListener("abort", () => no(new Error("Aborted"))));
    if (typeof odd === "number") return json({ error: "odd" }, odd);
    if (odd) return odd(body?.changes ?? []);

    if (name === "signIn") {
      const id = { neo: "u1", ana: "u2" }[body!.username!];
      if (!id) return json({ code: "INVALID" }, 401);
      const fresh = `secret-${id}-${++made}`;
      server.sessions.set(fresh, id);
      return json({ token: fresh, user: { id, username: body!.username } }, 200, { "set-auth-token": fresh, "set-cookie": "session=x" });
    }
    const user = token === null ? undefined : server.sessions.get(token);
    if (name === "signOut") {
      server.sessions.delete(token ?? "");
      return json({ success: true });
    }
    if (!user) return json({ error: "unauthorized" }, 401);
    if (name === "push") return new Response(null, { status: 204 });
    if (name === "token") return json({ token: `sync-secret-${user}` });
    if (body!.owner !== user) return json({ error: "other_owner" }, 409);
    server.received.push(...body!.changes!.map((c) => `${c.table}/${c.id}`));
    return json({
      results: body!.changes!.map((c) => (server.reject.has(c.id) ? { status: "rejected", message: server.reject.get(c.id) } : { status: "applied" })),
    });
  };

  return Object.assign(server, { fetch });
}
export type FakeServer = ReturnType<typeof fakeServer>;
