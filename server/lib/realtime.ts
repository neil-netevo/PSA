// Minimal Socket.IO (v4/v5 protocol, websocket transport only) for the Base44 SDK's
// entity.subscribe() and agent conversation updates.

import { config, log } from "./config.ts";
import { getCaller } from "./auth.ts";
import { onChange } from "./events.ts";
import { canRead, entities } from "./entities.ts";
import { randomToken } from "./util.ts";
import type { Principal } from "./rls.ts";

type Client = { ws: WebSocket; user: Principal; rooms: Set<string>; alive: boolean };
const clients = new Set<Client>();

function send(c: Client, event: string, payload: unknown) {
  if (c.ws.readyState === WebSocket.OPEN) c.ws.send("42" + JSON.stringify([event, payload]));
}

export async function handleSocket(req: Request): Promise<Response> {
  if (req.headers.get("upgrade")?.toLowerCase() !== "websocket") {
    return new Response("websocket transport only", { status: 400 });
  }
  const url = new URL(req.url);
  const token = url.searchParams.get("token");
  const fake = new Request(req.url, { headers: token ? { authorization: `Bearer ${token}` } : {} });
  const caller = await getCaller(fake);
  const { socket, response } = Deno.upgradeWebSocket(req);
  const client: Client = { ws: socket, user: caller.user, rooms: new Set(), alive: true };
  let ping: ReturnType<typeof setInterval> | undefined;

  socket.onopen = () => {
    clients.add(client);
    socket.send("0" + JSON.stringify({ sid: randomToken(10), upgrades: [], pingInterval: 25000, pingTimeout: 20000, maxPayload: 1000000 }));
    ping = setInterval(() => {
      if (!client.alive) { socket.close(); return; }
      client.alive = false;
      try { socket.send("2"); } catch { /* closed */ }
    }, 25000);
  };
  socket.onmessage = (ev) => {
    const msg = String(ev.data);
    if (msg === "3") { client.alive = true; return; }
    if (msg === "2") { socket.send("3"); return; }
    if (msg.startsWith("40")) { socket.send("40" + JSON.stringify({ sid: randomToken(10) })); return; }
    if (msg.startsWith("41")) { socket.close(); return; }
    if (msg.startsWith("42")) {
      const body = msg.slice(2).replace(/^\d+/, "");
      try {
        const [event, room] = JSON.parse(body);
        if (typeof room !== "string") return;
        if (event === "join" && allowedRoom(room, client)) client.rooms.add(room);
        if (event === "leave") client.rooms.delete(room);
      } catch { /* ignore malformed */ }
    }
  };
  const done = () => { clients.delete(client); clearInterval(ping); };
  socket.onclose = done;
  socket.onerror = done;
  return response;
}

function allowedRoom(room: string, c: Client): boolean {
  if (room.startsWith(`entities:${config.appId}:`)) return true; // records are filtered per user on send
  if (room.startsWith("/agent-conversations/")) return !!c.user;
  return false;
}

/** Push an event to everyone in a room (optionally filtered per client). */
export function broadcast(room: string, data: unknown, filter?: (u: Principal) => boolean) {
  const payload = { room, data: JSON.stringify(data) };
  for (const c of clients) {
    if (!c.rooms.has(room)) continue;
    if (filter && !filter(c.user)) continue;
    send(c, "update_model", payload);
  }
}

onChange((e) => {
  const room = `entities:${config.appId}:${e.entity}`;
  const def = entities.get(e.entity);
  const msg = { type: e.type, data: e.data, id: e.id, timestamp: new Date().toISOString() };
  broadcast(room, msg, (u) => {
    if (e.entity === "User") return !!u && (u.role === "admin" || u.id === e.id);
    return canRead(def, u, e.data);
  });
});

log.debug("realtime ready");
