// Capabilities are selected by the server. A role is never read from a client payload.
const rights = new Map([
  ['owner', ['view', 'play', 'invite', 'edit', 'publish', 'set_cloning']],
  ['admin', ['view', 'play', 'invite']],
  ['player', ['view', 'play']],
  ['viewer', ['view']],
  ['agent', ['play']],
]);

export const can = (role, operation) => rights.get(role)?.includes(operation) === true;

// The host must also check admission and support for the source runtime.
export function canCloneWorld(role, cloneable) {
  return role === 'owner' || (cloneable === true && (role === 'player' || role === 'admin'));
}
export const studioBytes = 1024 * 1024;
export const studioProtocol = 'gnt.studio.v1';

export async function authenticate(raw, world, authorization, protocols) {
  if (!raw || !/^[\w-]{1,64}$/.test(world)) return null;
  const pair = protocols?.split(/,\s*/);
  const key = pair
    ? pair.length === 2 && pair[0] === studioProtocol && /^key\.([a-f0-9]{64})$/.exec(pair[1])?.[1]
    : /^Bearer ([a-f0-9]{64})$/.exec(authorization)?.[1];
  if (!key) return null;
  let grants;
  try { grants = JSON.parse(raw); } catch { return null; }
  if (!Array.isArray(grants)) return null;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key));
  const hash = Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, '0')).join('');
  return grants.find(g => g?.hash === hash && g.world === world && rights.has(g.role)
    && Number.isSafeInteger(g.expires) && g.expires > Date.now()) ?? null;
}

export function studioAccess(grant, url, method, world) {
  if (!grant) return 401;
  if (url.searchParams.getAll('world').some(id => id !== world)) return 403;
  if (method === 'GET' && url.pathname === '/api/session') return 200;
  const read = method === 'GET' && url.pathname === '/api/state';
  return can(grant.role, read ? 'view' : 'edit') ? 200 : 403;
}

export function visibleState(role, state) {
  if (can(role, 'edit')) return state;
  return { ok: true, agents: state.agents.map(({id, name, position_x, position_y, position_z}) =>
    ({id, name, position_x, position_y, position_z})) };
}

export function acceptMessage(peer, now = Date.now()) {
  if (!peer || !(peer.expires > now)) return false;
  if (!peer.until || peer.until <= now) {
    peer.until = now + 1000;
    peer.count = 0;
  }
  return ++peer.count <= 30;
}
