import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { WebSocket } from "ws";
import { CLOSE, type DeviceMessage } from "../src/devices";
import { listen } from "../src/listen";
import { sendDueReminders } from "../src/reminders";
import { type TestServer, bearer, startServer } from "./setup";

// Real sockets, through the same server main.ts starts.
const PASSWORD = "correct horse battery";
let server: TestServer;
let http: Awaited<ReturnType<typeof listen>>;
let token: string;
let owner: string;
const opened: WebSocket[] = [];

beforeAll(async () => {
  server = await startServer();
  owner = (await server.createAccount({ username: "neo", email: "neo@example.test", password: PASSWORD })).id;
});
afterAll(() => server.close());
beforeEach(async () => {
  http = await listen({ fetch: server.app.fetch, port: 0, heartbeatMs: 200 });
  token = (await server.signIn("neo", PASSWORD, server.newIp())).headers.get("set-auth-token")!;
});
afterEach(async () => {
  for (const socket of opened.splice(0)) {
    socket.on("error", () => {}); // one that was refused never opened
    socket.terminate();
  }
  await http.close().catch(() => {});
});

function open(query = "?timeZone=America/Bogota", headers: Record<string, string> = bearer(token), options = {}): WebSocket {
  const socket = new WebSocket(`ws://127.0.0.1:${http.port}/api/devices/connect${query}`, { headers, ...options });
  opened.push(socket);
  return socket;
}
const event = (socket: WebSocket, name: string) =>
  new Promise<unknown[]>((resolve, reject) => {
    socket.once(name, (...args: unknown[]) => resolve(args));
    if (name !== "error") socket.once("error", reject);
  });
/** The HTTP status that refused the upgrade. */
const refusal = (socket: WebSocket) =>
  new Promise<number>((resolve, reject) => {
    socket.once("unexpected-response", (_request, response) => resolve(response.statusCode!));
    socket.once("open", () => reject(new Error("opened")));
  });
const until = async (check: () => boolean) => {
  for (let i = 0; i < 100 && !check(); i++) await new Promise((r) => setTimeout(r, 20));
  expect(check()).toBe(true);
};

describe("connecting", () => {
  it("needs a session, a known time zone and a WebSocket", async () => {
    expect(await refusal(open(undefined, {}))).toBe(401);
    expect(await refusal(open(undefined, bearer("nonsense")))).toBe(401);
    expect(await refusal(open("?timeZone=Nowhere/Land"))).toBe(400);
    expect(await refusal(open(""))).toBe(400);
    expect((await server.request("/api/devices/connect", { headers: bearer(token) })).status).toBe(426);
    expect(server.hub.count()).toBe(0);
  });

  it("gets a due reminder, and is forgotten once closed", async () => {
    const socket = open();
    await event(socket, "open");
    await until(() => server.hub.count() === 1);
    await server.db.query("INSERT INTO tasks (owner_id, id, title, start_date, start_time) VALUES ($1, 'gym', 'Gym', '2026-12-16', '18:00')", [owner]);
    const message = event(socket, "message");
    await sendDueReminders({ db: server.db, hub: server.hub }, Date.parse("2026-12-16T17:50:00-05:00"));
    expect(JSON.parse(String((await message)[0])) as DeviceMessage).toMatchObject({ type: "reminder", taskId: "gym", title: "Gym", body: "Starts 18:00 · in 10m" });
    socket.close();
    await until(() => server.hub.count() === 0);
  });

  it("the same device again takes over", async () => {
    const first = open();
    await event(first, "open");
    const closed = event(first, "close");
    await event(open(), "open");
    expect((await closed)[0]).toBe(CLOSE.replaced);
    await new Promise((r) => setTimeout(r, 50));
    expect(server.hub.count()).toBe(1);
  });

  it("closes when the session ends", async () => {
    const socket = open();
    await event(socket, "open");
    await until(() => server.hub.count() === 1);
    const closed = event(socket, "close");
    await server.request("/api/auth/sign-out", { method: "POST", headers: { ...bearer(token), "content-type": "application/json" }, body: "{}" });
    await server.hub.closeEnded();
    expect((await closed)[0]).toBe(CLOSE.signedOut);
  });
});

describe("the heartbeat", () => {
  it("keeps a device that answers and drops one that doesn't", async () => {
    const alive = open();
    await event(alive, "open");
    const other = (await server.signIn("neo", PASSWORD, server.newIp())).headers.get("set-auth-token")!;
    const dead = open(undefined, bearer(other), { autoPong: false });
    await event(dead, "open");
    await until(() => server.hub.count() === 2);
    await until(() => server.hub.count() === 1);
    await new Promise((r) => setTimeout(r, 400));
    expect(alive.readyState).toBe(WebSocket.OPEN);
    expect(dead.readyState).not.toBe(WebSocket.OPEN);
  });
});

describe("stopping", () => {
  it("tells the devices, and doesn't wait for one that doesn't answer", async () => {
    const socket = open();
    await event(socket, "open");
    const closed = event(socket, "close");
    const silent = open(undefined, bearer((await server.signIn("neo", PASSWORD, server.newIp())).headers.get("set-auth-token")!));
    await event(silent, "open");
    silent.pause();
    const start = Date.now();
    await http.close();
    expect((await closed)[0]).toBe(CLOSE.restarting);
    expect(Date.now() - start).toBeLessThan(3000);
  });
});
