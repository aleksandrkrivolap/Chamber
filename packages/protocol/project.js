// Flat module names keep the workspace and browser import map unambiguous.
export const maxProjectBytes = 160 * 1024;
export const moduleName = /^[a-z][a-z0-9_-]{0,47}\.js$/;
export function validProject(files) {
  if (!files || typeof files !== 'object' || Array.isArray(files) ||
      !Object.hasOwn(files,'scene.js') || !Object.hasOwn(files,'release.js')) return false;
  const entries = Object.entries(files);
  return entries.length <= 32 && entries.every(([name,source]) =>
    moduleName.test(name) && typeof source === 'string' && source.trim().length > 0) &&
    new TextEncoder().encode(JSON.stringify(files)).length <= maxProjectBytes;
}

// Source is transferred once per version, never serialized in the tick loop.
export function runtimeRelease({version,manifest}) {
  const {project,...settings} = manifest;
  return {version,manifest:settings,...(project ? {environment:true} : {})};
}
