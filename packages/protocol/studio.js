import { playerEvent } from './index.js';

// A body belongs to a connection. Only its persistence key is shared across tabs.
export function joinStudio(players, room, key, label, socket, load) {
  const siblings = [...players.values()].filter(p => p.key === key);
  if (players.size >= 64 || siblings.length >= 8) return;
  const start = siblings[0] ?? load(key);
  const lane = players.size % 3;
  const x = start?.x ?? (lane - 1) * 4.8;
  const limit = room === 'runner' ? 11.2 : 92;
  const offset = siblings.length * 2 * (x > 0 ? -1 : 1);
  const p = { key, label, id: crypto.randomUUID(), socket, kind: 'human',
    x: Math.max(-limit, Math.min(limit, x + offset)), z: room === 'runner' ? 78 : start?.z ?? 6,
    started: null, target: null, lastMove: 0 };
  players.set(p.id, p);
  socket.send(JSON.stringify({type: 'welcome', id: p.id}));
  return p;
}

export function studioInput(p, room, data, now) {
  const event = playerEvent(data, p.id);
  if (event?.type !== 'position' || now - p.lastMove < 25) return;
  p.lastMove = now;
  const race = room === 'runner';
  const clamp = (value, limit) => Math.max(-limit, Math.min(limit, value));
  p.target = { x: clamp(event.x, race ? 11.2 : 92), z: clamp(event.z, race ? 86 : 92) };
  p.started ??= now;
}

export function studioTick(bodies, room, elapsed, dt, release, finish, checkpoint, core) {
  const players = [];
  for (const p of bodies.values()) {
    const moving = !!p.target;
    const delta=dt * (release?.manifest.speed ?? 100) / 100;
    let result;
    if(core){
      const motion=core({op:'motion',x:p.x,z:p.z,target:p.target?[p.target.x,p.target.z]:null,
        runner:room==='runner',elapsed,dt:delta});
      p.x=motion.x;p.z=motion.z;
      if(!motion.target)p.target=null;
      result=motion.result;
    }else result=stepPlayer(p,room,elapsed,delta);
    if (result || (moving && !p.target && p.agent)) finish(p, result);
    if (result) {
      if (p.socket?.readyState === 1) p.socket.send(JSON.stringify({type: result}));
      Object.assign(p, {x: 0, z: 78, target: null, started: null});
    }
    checkpoint?.(p);
    players.push({id:p.id, kind:p.kind, label:p.label, x:+p.x.toFixed(3), z:+p.z.toFixed(3)});
  }
  const frame = JSON.stringify({type:'frame', elapsed, players, release});
  for (const {socket} of bodies.values()) {
    if (socket?.readyState === 1 && !(socket.bufferedAmount > 65536)) socket.send(frame);
  }
}

// The server and renderer derive the same course from the persistent world clock.
export function obstacle(index, seconds) {
  const lane = Math.floor(index / 3);
  const offset = (index % 3) * 26 + lane * 9;
  const speed = 12 + (index % 3) * 1.8 + lane * 0.7;
  return {
    x: (lane - 1) * 4.8 + Math.sin(seconds * 0.82 + index) * 0.18,
    z: (seconds * speed) % (184 + offset) - 92 - offset,
  };
}

export function stepPlayer(player, room, elapsed, dt) {
  const { target } = player;
  const race = room === 'runner';
  if (target) {
    const dx = target.x - player.x, dz = target.z - player.z;
    const duration = race ? Math.max(Math.abs(dx) / 17, Math.abs(dz) / 23) : Math.hypot(dx, dz) / 9;
    const amount = duration > dt ? dt / duration : 1;
    player.x += dx * amount;
    player.z += dz * amount;
    if (amount === 1) player.target = null;
  }
  if (!race) return;
  for (let i = 0; i < 9; i++) {
    const obj = obstacle(i, elapsed);
    if (Math.hypot(player.x - obj.x, player.z - obj.z) < 2.07) return 'reset';
  }
  if (player.z <= -82) return 'finish';
}
