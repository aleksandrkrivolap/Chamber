export {worldLimits} from './limits.js';
export {uploadAsset,mediaMap,maxMediaBytes,maxMediaTotal} from './media.js';
export const mutationRoutes = new Map([
  ['/api/agents/upsert', 200], ['/api/agents/delete', 200],
  ['/api/events', 201], ['/api/chats', 201], ['/api/calls', 201],
  ['/api/cards', 201], ['/api/snapshots', 201],
]);

export const rooms = ['meadow', 'moon', 'greece', 'runner', 'microworld', 'cosmos', 'waves', 'decay', 'pendulum', 'field'];

export function roomPath(world, room) {
  return '/api/worlds/' + encodeURIComponent(world) + '/rooms/' + encodeURIComponent(room) + '/live';
}

export function parseRoom(pathname) {
  const match = /^\/api\/worlds\/([\w-]{1,64})\/rooms\/([\w-]+)\/live$/.exec(pathname);
  return match && rooms.includes(match[2]) ? { world: match[1], room: match[2] } : null;
}

// Only the server assigns identities. Never relay client-supplied labels or events.
export function playerEvent(raw, id) {
  if (typeof raw !== 'string' || raw.length > 2048) return null;
  let input;
  try { input = JSON.parse(raw); } catch { return null; }
  if (input?.type === 'chat' && typeof input.text === 'string') {
    const text = input.text.trim();
    if (text && text.length <= 400) return { type: 'chat', id, text };
  }
  if (input?.type === 'position' && [input.x, input.z].every(n => Number.isFinite(n) && Math.abs(n) <= 1000)) {
    return { type: 'position', id, x: input.x, z: input.z };
  }
  return null;
}
