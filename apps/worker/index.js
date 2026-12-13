import { DurableObject } from 'cloudflare:workers';
import { mutationRoutes, parseRoom, playerEvent, rooms } from '@gnt/protocol';
import { d1 } from '@gnt/storage/d1';

export class Room extends DurableObject {
  fetch() {
    const [client, server] = Object.values(new WebSocketPair());
    const id = crypto.randomUUID();
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment(id);
    server.send(JSON.stringify({ type: 'welcome', id }));
    this.broadcast(server, { type: 'join', id });
    return new Response(null, { status: 101, webSocket: client });
  }

  broadcast(sender, event) {
    const data = JSON.stringify(event);
    for (const socket of this.ctx.getWebSockets()) {
      if (socket !== sender && socket.readyState === WebSocket.OPEN) socket.send(data);
    }
  }

  webSocketMessage(socket, raw) {
    const event = playerEvent(raw, socket.deserializeAttachment());
    if (event) this.broadcast(socket, event);
  }

  webSocketClose(socket) {
    this.broadcast(socket, { type: 'leave', id: socket.deserializeAttachment() });
  }

  webSocketError(socket) {
    this.webSocketClose(socket);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    const scope = parseRoom(path);
    if (scope && scope.world === env.WORLD_ID && request.headers.get('Upgrade')?.toLowerCase() === 'websocket') {
      return env.ROOMS.getByName(scope.world + '/' + scope.room).fetch(request);
    }
    const room = url.searchParams.get('room') ?? 'meadow';
    if (!rooms.includes(room)) return new Response('Invalid room', { status: 400 });
    const store = d1(env.DB, env.WORLD_ID, room);
    if (request.method === 'GET') {
      if (path === '/health') {
        await store.ping();
        return Response.json({ ok: true });
      }
      if (path === '/api/state') return Response.json(await store.readState());
      const fs = /^\/api\/agents\/([^/]+)\/fs$/.exec(path);
      if (fs) return Response.json(await store.readAgentFilesystem(decodeURIComponent(fs[1])));
      if (path === '/api/dev-terminal/status') return Response.json({ enabled: false });
    }
    if (request.method === 'POST') {
      if (path === '/api/fs/upsert') {
        await store.upsertFilesystemNode(await request.json());
      } else if (path === '/api/sync/batch') {
        await store.applyMutationBatch((await request.json()).mutations);
      } else if (mutationRoutes.has(path)) {
        await store.applyMutationBatch([{ path, body: await request.json() }]);
      } else {
        return new Response('Unknown route', { status: 404 });
      }
      return Response.json({ ok: true }, { status: mutationRoutes.get(path) ?? 200 });
    }
    return new Response('Unknown route', { status: 404 });
  },
};
