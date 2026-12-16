// Print a reviewable command. Never write to the user's global Codex config.
import {realpathSync,statSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const [origin,folder]=process.argv.slice(2);
if(!folder || new URL(origin).origin!==origin ||
   !(origin.startsWith('https://') || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)))
  throw Error('Usage: node connect.mjs HTTPS_PORTAL_ORIGIN GAME_DIRECTORY');
const root=realpathSync(folder);
if(!statSync(root).isDirectory())throw Error('Select a dedicated game folder');
const args=[process.execPath,fileURLToPath(new URL('server.js',import.meta.url)),origin,root,'import'];
const quote=s=>"'"+s.replaceAll("'","'\\''")+"'";
console.log('codex mcp add chamber -- '+args.map(quote).join(' '));
