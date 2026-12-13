import { roomPath, type RoomEvent } from '@gnt/protocol';

export function connectRoom(base: string, world: string, room: string, receive: (event: RoomEvent) => void, clear: () => void) {
  const url = new URL(base + roomPath(world, room), window.location.href);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  let socket: WebSocket;
  let timer = 0;
  let stopped = false;
  let delay = 1000;
  let last = '';
  let next = 0;

  function open() {
    socket = new WebSocket(url);
    socket.onmessage = ({ data }) => {
      if (stopped) return;
      const event: RoomEvent = JSON.parse(data);
      if (event.type === 'join' || event.type === 'welcome') last = '';
      delay = 1000;
      receive(event);
    };
    socket.onclose = () => {
      if (stopped) return;
      clear();
      timer = window.setTimeout(open, delay);
      delay = Math.min(delay * 2, 30000);
    };
  }
  open();

  return {
    update(x: number, z: number) {
      const now = performance.now();
      if (now < next || socket.readyState !== WebSocket.OPEN) return;
      next = now + 100;
      const data = JSON.stringify({ type: 'position', x: +x.toFixed(2), z: +z.toFixed(2) });
      if (last !== data) socket.send(data);
      last = data;
    },
    chat(text: string) {
      if (socket.readyState !== WebSocket.OPEN) return false;
      socket.send(JSON.stringify({ type: 'chat', text }));
      return true;
    },
    close() {
      stopped = true;
      clearTimeout(timer);
      socket.close();
      clear();
    },
  };
}
