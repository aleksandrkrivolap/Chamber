import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveProjectImport, runtimeRelease, validProject, validProjectPath} from './project.js';

const flat = {'scene.js':'export function render(){}','release.js':'export {}','old-growth.js':'// old-growth-v1'};
const player = {
  'scene.js':"export {render} from './client/ui/hud.js'",
  'release.js':'export {}',
  'client/ui/hud.js':"import '../../shared/data.js'; export function render(){}",
  'shared/data.js':'export const value=1',
  'world.json':JSON.stringify({sdk:2,assets:'none',rules:{},colliders:[]}),
};

test('project paths allow only canonical JS modules and known data files',()=>{
  for(const name of [...Object.keys(flat),...Object.keys(player),'assets.json','server.json','server/physics.json'])
    assert.equal(validProjectPath(name),true,name);
  for(const name of [null,['scene.js'],'','/scene.js','./scene.js','client//a.js','client/../a.js',
    'client/./a.js','client\\x.js','client/%2e%2e/a.js','client/.hidden.js','client/ui.js?x',
    'CLIENT/a.js','ui/hud.js','shared/data.json','client/scene.json','server/rules.js',
    'server/other.json','server/physics.json/extra.js','x'.repeat(49)+'.js','client/'+'a/'.repeat(128)+'a.js'])
    assert.equal(validProjectPath(name),false,String(name));
});

test('legacy flat, SDK 5 and redacted player projects validate without exposing private sources',()=>{
  const legacy = '{"sdk":3,"actions":{}}';
  const physics = {'server/physics.json':'{"airAcceleration":12}'};
  const project = {...player,...physics,'server.json':'{"sdk":5,"actions":{}}'};
  assert.ok(validProject({...flat,'server.json':legacy}));
  assert.ok(validProject(project));
  assert.ok(validProject(player));
  assert.equal(validProject({...player,...physics}),false);
  assert.equal(validProject({...flat,...physics,'server.json':project['server.json']}),false);
  assert.equal(validProject({...project,'server.json':legacy}),false);
  assert.equal(validProject({...player,'server/private.js':'export {}'}),false);
  assert.deepEqual(runtimeRelease({version:1,manifest:{project}}),{version:1,manifest:{},environment:'sdk2'});
});

test('relative imports resolve from the importer and cannot enter private or external paths',()=>{
  const hud='client/ui/hud.js';
  assert.equal(resolveProjectImport('scene.js','./'+hud),hud);
  assert.equal(resolveProjectImport(hud,'./text.js'),'client/ui/text.js');
  assert.equal(resolveProjectImport(hud,'../common.js'),'client/common.js');
  assert.equal(resolveProjectImport(hud,'../../shared/data.js'),'shared/data.js');
  assert.equal(resolveProjectImport('shared/data.js','../release.js'),'release.js');
  for(const path of ['../../../scene.js','../../server/physics.json','../../server/private.js',
    '../../server/../scene.js','../../server.json','../../world.json','./a.js#x','./a.js?raw',
    './%2e%2e/scene.js','./../\\scene.js','/scene.js','shared/data.js','https://example.org/a.js'])
    assert.equal(resolveProjectImport(hud,path),null,path);
  assert.equal(resolveProjectImport('server/a.js','../scene.js'),null);
});
