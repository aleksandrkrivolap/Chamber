import { studioSocket } from './studio';
import { roomPath, type RoomEvent } from '@gnt/protocol';

export type StudioFrame = {
  release?: { version: number; manifest: {sky:string} };
  type: 'frame'; elapsed: number;
  players: {id: string; x: number; z: number; kind?: 'human'|'agent'; label?: string}[];
};

export function connectRoom(base: string, world: string, room: string, receive: (event: RoomEvent) => void, clear: () => void,
  hosted?: { onFrame: (frame: StudioFrame, self: string) => void; onRace: (result: string) => void }) {
  const url = new URL(hosted ? '/v1/live/' + encodeURIComponent(world) : base + roomPath(world, room), window.location.href);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  let socket: WebSocket;
  let timer = 0;
  let stopped = false;
  let delay = 1000;
  let last = '';
  let next = 0;
  let self = '';

  function open() {
    socket = hosted ? new WebSocket(url) : studioSocket(url);
    socket.onmessage = ({ data }) => {
      if (stopped) return;
      const event = JSON.parse(data);
      if (hosted && event.type === 'room-chat') {
        window.dispatchEvent(new CustomEvent('room-chat',{detail:event}));
        return;
      }
      if (event.type === 'welcome') self = event.id;
      if (event.type === 'frame') return hosted?.onFrame(event, self);
      if (event.type === 'finish' || event.type === 'reset') return hosted?.onRace(event.type);
      if (event.type === 'join' || event.type === 'welcome') last = '';
      delay = 1000;
      receive(event);
    };
    socket.onclose = ({ code }) => {
      if (stopped) return;
      clear();
      if (code === 4001) return;
      timer = window.setTimeout(open, delay);
      delay = Math.min(delay * 2, 30000);
    };
  }
  open();

  return {
    update(x: number, z: number) {
      const now = performance.now();
      if ((!hosted && now < next) || socket.readyState !== WebSocket.OPEN) return;
      next = now + 100;
      const data = JSON.stringify({ type: 'position', x: +x.toFixed(2), z: +z.toFixed(2) });
      if (hosted || last !== data) socket.send(data);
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
