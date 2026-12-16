import {mkdtempSync,copyFileSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {convert} from '../world-mcp/convert.mjs';
import {match} from './solo-match.mjs';

const source=fileURLToPath(new URL('../../examples/switchlight/',import.meta.url));
const root=mkdtempSync(join(tmpdir(),'chamber-solo-'));
console.log('Isolated game:',root);
const originals=['index.html','solo.js'];
for(const file of originals)copyFileSync(join(source,file),join(root,file));
const request='Turn this solo game into a two-player multiplayer duel. Keep its name, neon circuit, five relay positions and order. Replace the timer with first to finish, with shared countdown, both riders, rematch and persistent wins. Give the winner the original point reward and count completed circuits for the room on the server. Support touch and mouse.';
const inspected=await convert(root,request);
for(const file of originals)assert.deepEqual(readFileSync(join(source,file)),readFileSync(join(root,file)));
console.log('Verified Codex fingerprint:',inspected);
await match(root,inspected);
