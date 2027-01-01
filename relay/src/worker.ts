// Passes text between the two players who share a code. Stores nothing.
import { DurableObject } from 'cloudflare:workers';

type Role = 'host' | 'guest';
interface Env { ROOMS: DurableObjectNamespace; CONNECTIONS: RateLimit }

const ROOM = /^\/room\/([ABCDEFGHJKMNPQRSTUVWXYZ23456789]{5})$/;
const MAX_LENGTH = 16_384;

function fakesRelay(text: string) {
  try {
    const v: unknown = JSON.parse(text);
    return typeof v === 'object' && v !== null && Object.hasOwn(v, 'relay');
  } catch {
    return false;
  }
}

function refuse(server: WebSocket, client: WebSocket, code: number) {
  // Accepted first: a browser cannot read why an upgrade was refused.
  server.accept();
  server.close(code);
  return new Response(null, { status: 101, webSocket: client });
}

// One IPv6 visitor holds a whole /64, so only those 64 bits count.
function addressKey(ip: string) {
  if (!ip.includes(':')) return ip;
  // URL writes the address in its one short lowercase spelling, with an embedded IPv4 as two hex groups.
  const [head, tail] = new URL(`http://[${ip}]`).hostname.slice(1, -1).split('::').map((part) => (part ? part.split(':') : []));
  const groups = tail ? [...head, ...Array(8 - head.length - tail.length).fill('0'), ...tail] : [...head];
  while (groups.length < 8) groups.push('0');
  if (groups.slice(0, 6).join() !== '0,0,0,0,0,ffff') return groups.slice(0, 4).join(':');
  return groups.slice(6).flatMap((g) => [parseInt(g, 16) >> 8, parseInt(g, 16) & 255]).join('.');
}

export class Room extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  async fetch(request: Request) {
    const role = new URL(request.url).searchParams.get('role') as Role;
    const { 0: client, 1: server } = new WebSocketPair();
    const hasHost = this.players('host').length > 0;
    const refusal =
      role === 'host' ? (hasHost ? 4001 : 0) : !hasHost ? 4004 : this.players('guest').length ? 4003 : 0;
    if (refusal) return refuse(server, client, refusal);
    this.ctx.acceptWebSocket(server, [role]);
    if (role === 'guest') for (const ws of this.players()) ws.send('{"relay":"ready"}');
    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage(ws: WebSocket, message: string | ArrayBuffer) {
    if (ws.deserializeAttachment()?.gone) return;
    if (typeof message !== 'string' || message.length > MAX_LENGTH || fakesRelay(message)) {
      this.leave(ws);
      ws.close(1008);
      return;
    }
    for (const other of this.players()) if (other !== ws) other.send(message);
  }

  webSocketClose(ws: WebSocket) {
    this.leave(ws);
    // Finish the handshake ourselves: locally the runtime did not, whatever the compatibility date.
    ws.close(1000);
  }

  webSocketError(ws: WebSocket) {
    this.leave(ws);
  }

  // A socket stays listed while it closes, so departures are marked on the socket (survives hibernation).
  private players(role?: Role) {
    return this.ctx.getWebSockets(role).filter((ws) => !ws.deserializeAttachment()?.gone);
  }

  private leave(ws: WebSocket) {
    if (ws.deserializeAttachment()?.gone) return;
    const wasHost = this.ctx.getTags(ws).includes('host');
    ws.serializeAttachment({ gone: true });
    for (const other of this.players()) {
      other.send('{"relay":"left"}');
      if (wasHost) {
        other.serializeAttachment({ gone: true });
        other.close(1000);
      }
    }
  }
}

export default {
  async fetch(request: Request, env: Env) {
    const url = new URL(request.url);
    const code = ROOM.exec(url.pathname)?.[1];
    if (!code) return new Response('Not found', { status: 404 });
    const role = url.searchParams.get('role');
    if (role !== 'host' && role !== 'guest') return new Response('Bad role', { status: 400 });
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('WebSocket upgrade required', { status: 426 });
    }
    const { success } = await env.CONNECTIONS.limit({ key: addressKey(request.headers.get('CF-Connecting-IP') ?? '') });
    if (!success) {
      const { 0: client, 1: server } = new WebSocketPair();
      return refuse(server, client, 4029);
    }
    return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(request);
  },
};
