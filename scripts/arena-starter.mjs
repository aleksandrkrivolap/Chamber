import {readFileSync} from 'node:fs';
import {serverSpec} from '../packages/protocol/game.js';
import {core} from '../packages/protocol/node-core.js';
import {serverSDKs} from '../packages/protocol/sdk-discovery.js';

const source=path=>readFileSync(new URL(path,import.meta.url),'utf8');

// Reuse the reviewed +10 personal / +1 shared program; no runtime compilation.
export function arenaStarter(){
  const {programs}=JSON.parse(source('../examples/gate-rush/server.json'));
  const sdk=5;
  const files={
    'scene.js':source('../apps/client/live/scene.js').replace('../src/release.js','./release.js'),
    'release.js':source('../apps/client/src/release.js'),
    'server.json':JSON.stringify({sdk,actions:{checkpoint:{once:true,near:[0,0,3]}},
      programs:{checkpoint:programs.finish}},null,2)
  };
  if(serverSpec(files).sdk!==serverSDKs.at(-1)||!core({op:'check',program:programs.finish}))
    throw Error('Update the starter to match the latest server SDK before building.');
  return files;
}
