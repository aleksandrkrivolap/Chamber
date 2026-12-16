export const studioBase = (import.meta.env.VITE_API_BASE_URL ?? (import.meta.env.DEV ? 'http://localhost:8787' : '')).replace(/\/+$/, '');
let key = '';
export let studioRole = '';
export let studioWorld = '';

export function studioFetch(url: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  headers.set('Authorization', 'Bearer ' + key);
  return fetch(url, { ...init, redirect: 'error', headers });
}

export function studioSocket(url: URL) {
  return new WebSocket(url, ['gnt.studio.v1', 'key.' + key]);
}

export async function signIn(value: string) {
  key = value;
  const response = await studioFetch(studioBase + '/api/session');
  if (!response.ok) {
    key = '';
    return false;
  }
  const session = await response.json();
  studioRole = session.role;
  studioWorld = session.world;
  return true;
}
