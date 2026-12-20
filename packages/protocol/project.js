// Flat module names keep the workspace and browser import map unambiguous.
import {worldSpec} from './world.js';
import {serverSpec} from './game.js';
import {mediaMap} from './media.js';
import {worldLimits} from './limits.js';
export const maxProjectBytes = worldLimits.sourceBytes;
export const maxModules = worldLimits.sourceFiles;
export const projectBytes = files => new TextEncoder().encode(JSON.stringify(files)).byteLength;
export const moduleName = /^[a-z][a-z0-9_-]{0,47}\.js$/;
export function validProject(files) {
  if (!files || typeof files !== 'object' || Array.isArray(files) ||
      !Object.hasOwn(files,'scene.js') || !Object.hasOwn(files,'release.js')) return false;
  const entries = Object.entries(files);
  try {worldSpec(files);serverSpec(files);mediaMap(files)} catch {return false}
  return entries.length <= maxModules && entries.every(([name,source]) =>
    (moduleName.test(name)||name==='world.json'||name==='server.json'||name==='assets.json') && typeof source === 'string' && source.trim().length > 0) &&
    projectBytes(files) <= maxProjectBytes;
}

// Source is transferred once per version, never serialized in the tick loop.
export function runtimeRelease({version,manifest}) {
  const {project,...settings} = manifest;
  const environment=project?.['world.json']?'sdk2':project?.['old-growth.js']==='// old-growth-v1' ? 'old-growth-v1' : true;
  return {version,manifest:settings,...(project ? {environment} : {})};
}
