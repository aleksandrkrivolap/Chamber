import { WebSocketServer, WebSocket } from 'ws';
import { parseRoom, playerEvent } from '@gnt/protocol';

export function attachRooms(server, world = 'default') {
  const live = new WebSocketServer({ noServer: true, maxPayload: 4096 });
  const rooms = new Map();

  server.on('upgrade', (request, socket, head) => {
    const scope = parseRoom(request.url);
    if (!scope || scope.world !== world) return socket.destroy();

    live.handleUpgrade(request, socket, head, client => {
      const members = rooms.get(scope.room) ?? new Set();
      rooms.set(scope.room, members);
      const id = crypto.randomUUID();
      function broadcast(event) {
        const data = JSON.stringify(event);
        for (const peer of members) {
          if (peer !== client && peer.readyState === WebSocket.OPEN) peer.send(data);
        }
      }

      client.on('error', () => client.terminate());
      client.on('close', () => {
        members.delete(client);
        broadcast({ type: 'leave', id });
        if (!members.size) rooms.delete(scope.room);
      });
      client.on('message', (data, binary) => {
        if (binary) return;
        const event = playerEvent(data.toString(), id);
        if (event) broadcast(event);
      });
      client.send(JSON.stringify({ type: 'welcome', id }));
      broadcast({ type: 'join', id });
      members.add(client);
    });
  });

  return () => {
    for (const client of live.clients) client.terminate();
    live.close();
  };
}
