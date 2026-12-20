import {worldSpec} from './world.js';
import {serverSpec} from './game.js';
import {mediaMap} from './media.js';
import {worldLimits} from './limits.js';
export const maxProjectBytes = worldLimits.sourceBytes;
export const maxModules = worldLimits.sourceFiles;
export const projectBytes = files => new TextEncoder().encode(JSON.stringify(files)).byteLength;
export const moduleName = /^(?=.{1,255}$)(?:(?:client|shared)\/(?:[a-z][a-z0-9_-]{0,47}\/)*)?[a-z][a-z0-9_-]{0,47}\.js$/;
const dataFiles = new Set(['world.json','server.json','assets.json','server/physics.json']);
export function validProjectPath(path) {
  return typeof path === 'string' && (moduleName.test(path) || dataFiles.has(path));
}

// Resolve in the project's virtual filesystem, not against a browser or host URL.
export function resolveProjectImport(from, specifier) {
  if (typeof from !== 'string' || !moduleName.test(from) || typeof specifier !== 'string' ||
      !(specifier.startsWith('./') || specifier.startsWith('../'))) return null;
  const dirs = from.split('/').slice(0,-1);
  const parts = specifier.split('/');
  const file = parts.pop();
  for (const part of parts) {
    if (part === '.') continue;
    if (part === '..') {
      if (!dirs.length) return null;
      dirs.pop();
    } else {
      if (!/^[a-z][a-z0-9_-]{0,47}$/.test(part) ||
          (!dirs.length && part !== 'client' && part !== 'shared')) return null;
      dirs.push(part);
    }
  }
  const path = [...dirs,file].join('/');
  return moduleName.test(path) ? path : null;
}

export function validProject(files) {
  if (!files || typeof files !== 'object' || Array.isArray(files) ||
      !Object.hasOwn(files,'scene.js') || !Object.hasOwn(files,'release.js')) return false;
  const entries = Object.entries(files);
  if (entries.length > maxModules || !entries.every(([name,source]) =>
    validProjectPath(name) && typeof source === 'string' && source.trim().length > 0)) return false;
  try {
    const world = worldSpec(files), server = serverSpec(files);
    if (Object.hasOwn(files,'server/physics.json') && (!world || server?.sdk !== 5)) return false;
    // Player builds omit server.json, so their module tree has no SDK marker.
    if (server && server.sdk !== 5 && entries.some(([name])=>name.includes('/'))) return false;
    mediaMap(files);
  } catch {return false}
  return projectBytes(files) <= maxProjectBytes;
}

// Source is transferred once per version, never serialized in the tick loop.
export function runtimeRelease({version,manifest}) {
  const {project,...settings} = manifest;
  const environment=project?.['world.json']?'sdk2':project?.['old-growth.js']==='// old-growth-v1' ? 'old-growth-v1' : true;
  return {version,manifest:settings,...(project ? {environment} : {})};
}
