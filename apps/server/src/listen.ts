/** The Node server around the app: HTTP plus the devices' WebSockets, and a clean stop. */
import type { AddressInfo } from "node:net";
import { serve } from "@hono/node-server";
import { type WebSocket, WebSocketServer } from "ws";
import { CLOSE } from "./devices";

/**
 * A ping this often. It keeps proxies from dropping a quiet socket, and tells both ends when
 * the other is gone: the server drops a device that didn't answer the last ping, and a
 * device that hears nothing for a few of these should reconnect.
 */
const HEARTBEAT_MS = 30_000;

export interface ListenOptions {
  fetch: Parameters<typeof serve>[0]["fetch"];
  port: number;
  heartbeatMs?: number;
}

export async function listen({ fetch, port, heartbeatMs = HEARTBEAT_MS }: ListenOptions): Promise<{ port: number; close: () => Promise<void> }> {
  // Devices only listen, so anything big they send is wrong.
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 1024 });
  const answered = new WeakSet<WebSocket>();
  sockets.on("connection", (socket) => {
    answered.add(socket);
    socket.on("pong", () => answered.add(socket));
    socket.on("error", () => socket.terminate());
  });
  const heartbeat = setInterval(() => {
    for (const socket of sockets.clients) {
      if (!answered.delete(socket)) socket.terminate();
      else socket.ping();
    }
  }, heartbeatMs);

  const server = await new Promise<ReturnType<typeof serve>>((resolve, reject) => {
    const starting = serve({ fetch, port, websocket: { server: sockets } }, () => resolve(starting));
    starting.once("error", reject);
  });

  return {
    port: (server.address() as AddressInfo).port,
    /** Finishes the open requests. Open sockets would keep the server alive, so they go first. */
    async close() {
      clearInterval(heartbeat);
      for (const socket of sockets.clients) socket.close(CLOSE.restarting, "restarting");
      const cut = setTimeout(() => sockets.clients.forEach((socket) => socket.terminate()), 2000);
      await new Promise<void>((resolve) => server.close(() => resolve()));
      clearTimeout(cut);
    },
  };
}
