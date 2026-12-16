import { DurableObject } from 'cloudflare:workers';
import { mutationRoutes, parseRoom, playerEvent, rooms } from '@gnt/protocol';
import { d1 } from '@gnt/storage/d1';
import { acceptMessage, authenticate, can, studioAccess, studioBytes, studioProtocol, visibleState } from '@gnt/protocol/access';

export class Room extends DurableObject {
  fetch(request) {
    const [client, server] = Object.values(new WebSocketPair());
    const id = crypto.randomUUID();
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ id, expires: Number(request.headers.get('X-Studio-Expiry')) });
    server.send(JSON.stringify({ type: 'welcome', id }));
    this.broadcast(server, { type: 'join', id });
    return new Response(null, { status: 101, webSocket: client, headers: { "Sec-WebSocket-Protocol": studioProtocol } });
  }

  broadcast(sender, event) {
    const data = JSON.stringify(event);
    for (const socket of this.ctx.getWebSockets()) {
      if (socket.deserializeAttachment()?.expires > Date.now() && socket !== sender && socket.readyState === WebSocket.OPEN) socket.send(data);
    }
  }

  webSocketMessage(socket, raw) {
    const peer = socket.deserializeAttachment();
    if (!acceptMessage(peer)) return socket.close(4001);
    socket.serializeAttachment(peer);
    const event = playerEvent(raw, peer.id);
    if (event) this.broadcast(socket, event);
  }

  webSocketClose(socket) {
    this.broadcast(socket, { type: 'leave', id: socket.deserializeAttachment()?.id });
  }

  webSocketError(socket) {
    this.webSocketClose(socket);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    if (path === '/health' && request.method === 'GET') {
      await env.DB.prepare('SELECT 1').first();
      return Response.json({ ok: true });
    }
    const deny = status => new Response(null, { status });
    const origin = request.headers.get('Origin');
    if (origin && origin !== url.origin) return deny(403);
    const key = request.headers.get('CF-Connecting-IP') || 'local';
    if (!(await env.STUDIO_LIMIT.limit({ key })).success) return deny(429);
    const ws = request.headers.get('Upgrade')?.toLowerCase() === 'websocket';
    const grant = await authenticate(env.CHAMBER_STUDIO_GRANTS, env.WORLD_ID,
      request.headers.get('Authorization'), ws ? request.headers.get('Sec-WebSocket-Protocol') : null);
    if (!grant) return deny(401);
    if (ws) {
      const scope = parseRoom(path);
      if (!scope || scope.world !== env.WORLD_ID || !can(grant.role, 'play')
          || !request.headers.has('Sec-WebSocket-Protocol')) return deny(403);
      const headers = new Headers({ Upgrade: 'websocket', 'X-Studio-Expiry': String(grant.expires) });
      return env.ROOMS.getByName(scope.world + '/' + scope.room).fetch(request.url, { headers });
    }
    const status = studioAccess(grant, url, request.method, env.WORLD_ID);
    if (status !== 200) return deny(status);
    const json = value => Response.json(value, { headers: { 'Cache-Control': 'no-store' } });
    const room = url.searchParams.get('room') ?? 'meadow';
    if (!rooms.includes(room)) return new Response('Invalid room', { status: 400 });
    const store = d1(env.DB, env.WORLD_ID, room);
    if (request.method === 'GET') {
      if (path === '/api/session') return json({ role: grant.role, world: env.WORLD_ID });
      if (path === '/api/state') return json(visibleState(grant.role, await store.readState()));
      const fs = /^\/api\/agents\/([^/]+)\/fs$/.exec(path);
      if (fs) return json(await store.readAgentFilesystem(decodeURIComponent(fs[1])));
    }
    if (request.method === 'POST') {
      const length = Number(request.headers.get('Content-Length') ?? Infinity);
      if (!Number.isSafeInteger(length) || length > studioBytes) return deny(413);
      const body = await request.json().catch(() => null);
      if (!body || typeof body !== 'object') return deny(400);
      if (path === '/api/fs/upsert') {
        await store.upsertFilesystemNode(body);
      } else if (path === '/api/sync/batch') {
        await store.applyMutationBatch(body.mutations);
      } else if (mutationRoutes.has(path)) {
        await store.applyMutationBatch([{ path, body }]);
      } else {
        return new Response('Unknown route', { status: 404 });
      }
      return Response.json({ ok: true }, { status: mutationRoutes.get(path) ?? 200 });
    }
    return new Response('Unknown route', { status: 404 });
  },
};
