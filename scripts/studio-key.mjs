import { createHash, randomBytes } from 'node:crypto';
import { can } from '../packages/protocol/access.js';

const [world, role] = process.argv.slice(2);
if (!world || !/^[\w-]{1,64}$/.test(world) || !(can(role,'view') || can(role,'play')))
  throw Error('Usage: node scripts/studio-key.mjs WORLD owner|admin|player|viewer|agent');
const key = randomBytes(32).toString('hex');
const hash = createHash('sha256').update(key).digest('hex');
console.log("CHAMBER_STUDIO_GRANTS='" + JSON.stringify([{world, role, hash, expires: Date.now()+86400000}]) + "'");
console.log('Private Studio key (24 hours, do not commit):', key);
