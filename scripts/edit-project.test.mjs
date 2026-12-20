import test from 'node:test';
import assert from 'node:assert/strict';
import {linkSync,mkdtempSync,readFileSync,readdirSync,rmSync,symlinkSync,unlinkSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {defaults} from '../packages/protocol/manifest.js';
import {collect,prepareProject} from './edit-project.mjs';

const project={
  'scene.js':"import './client/ui/hud.js';",
  'release.js':'export const version=1;',
  'client/ui/hud.js':"import '../../shared/math.js';",
  'shared/math.js':'throw Error("must never execute");',
  'server.json':'{"sdk":5,"actions":{}}',
  'world.json':'{"sdk":2,"assets":"none","rules":{},"colliders":[]}',
  'server/physics.json':'{"airAcceleration":12}',
  'assets.json':'{}',
};
function workspace(t){
  const folder=mkdtempSync(join(tmpdir(),'edit-project-test-'));
  t.after(()=>rmSync(folder,{recursive:true,force:true}));
  return folder;
}

test('local drafts round-trip SDK 5 paths without executing modules and reflect file changes',t=>{
  const folder=workspace(t);
  prepareProject(folder,defaults,project);
  assert.match(readFileSync(join(folder,'SDK.md'),'utf8'),/server\/physics\.json/);
  assert.deepEqual(collect(folder),{manifest:defaults,project});
  const next={...project,'client/ui/hud.js':'export const fuel=1;','shared/new.js':'export const speed=2;'};
  for(const name of ['client/ui/hud.js','shared/new.js'])writeFileSync(join(folder,name),next[name]);
  for(const name of ['shared/math.js','server/physics.json']){
    unlinkSync(join(folder,name));
    delete next[name];
  }
  assert.deepEqual(collect(folder,project).project,next);
});

test('flat legacy drafts preserve the fixed physics layout',t=>{
  const folder=workspace(t);
  const original={'scene.js':'// scene','release.js':'// release','old-growth.js':'// old-growth-v1','layout.js':'// fixed'};
  prepareProject(folder,defaults,original);
  assert.deepEqual(collect(folder,original).project,original);
  unlinkSync(join(folder,'layout.js'));
  assert.throws(()=>collect(folder,original),/fixed/);
  unlinkSync(join(folder,'old-growth.js'));
  assert.throws(()=>collect(folder,original),/fixed/);
});

test('invalid paths are rejected before writing, and nested links are never followed',t=>{
  const folder=workspace(t);
  assert.throws(()=>prepareProject(folder,defaults,{...project,'client/../x.js':'// invalid'}),/Invalid arena/);
  assert.deepEqual(readdirSync(folder),[]);
  prepareProject(folder,defaults,project);
  const file=join(folder,'shared/math.js');
  for(const [name,make] of [
    ['client/link',path=>symlinkSync('../shared',path,'dir')],
    ['shared/link.js',path=>symlinkSync('math.js',path)],
    ['client/alias.js',path=>linkSync(file,path)],
    ['server/logic.js',path=>writeFileSync(path,'// invalid')],
    ['shared/settings.json',path=>writeFileSync(path,'{}')],
  ]){
    const path=join(folder,name);
    make(path);
    assert.throws(()=>collect(folder),/Unsupported project file|Invalid file/);
    unlinkSync(path);
  }
});

test('local collection checks nested syntax and rejects orphaned or invalid private physics',t=>{
  const folder=workspace(t);
  prepareProject(folder,defaults,project);
  const hud=join(folder,'client/ui/hud.js');
  writeFileSync(hud,'export const = ;');
  assert.throws(()=>collect(folder),/SyntaxError/);
  writeFileSync(hud,project['client/ui/hud.js']);
  writeFileSync(join(folder,'server/physics.json'),'{"airAcceleration":-1}');
  assert.throws(()=>collect(folder),/Invalid project/);
  writeFileSync(join(folder,'server/physics.json'),project['server/physics.json']);
  unlinkSync(join(folder,'world.json'));
  assert.throws(()=>collect(folder),/Invalid project/);
});
