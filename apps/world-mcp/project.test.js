import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync,symlinkSync} from 'node:fs';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';
import {defaults} from '../../packages/protocol/manifest.js';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {analyze,project,fingerprint} from './project.js';

const include=['server.json','world.json','server/physics.json'];
function nestedProject(t){
  const root=mkdtempSync(join(tmpdir(),'world-nested-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  for(const dir of ['client/ui','shared','server'])mkdirSync(join(root,dir),{recursive:true});
  const files={
    'scene.js':"import './client/ui/main.js'; export function render(){}",
    'client/ui/main.js':"import '../../shared/new.js';",
    'shared/new.js':'throw Error("not executed");',
    'release.js':'export const version=1;',
    'server.json':'{"sdk":5,"actions":{},"mode":"pulse"}',
    'world.json':'{"sdk":2,"assets":"none","rules":{},"colliders":[]}',
    'server/physics.json':'{"airAcceleration":12,"jetpack":{"thrust":20,"maxRiseSpeed":7,"fuelSeconds":15,"rechargeSeconds":30,"maxHeight":24}}'
  };
  for(const [path,text] of Object.entries(files))writeFileSync(join(root,path),text);
  return {root,files};
}

test('nested MCP graph resolves relative imports and rejects traversal and directory links',async t=>{
  const {root,files}=nestedProject(t);
  assert.deepEqual({...await project(root,{include})},files);
  const withoutPack=await project(root,{include:include.slice(0,2),remove:['server/physics.json']});
  assert.ok(!Object.hasOwn(withoutPack,'server/physics.json'));
  await assert.rejects(project(root,{include,remove:['shared/new.js']}),/imported file/);
  await assert.rejects(project(root,{include,files:{'shared/new.js':'export const = ;'}}),/Syntax error/);
  await assert.rejects(project(root,{include:include.slice(0,2)}),/include server\/physics/);
  await assert.rejects(project(root,{include:[...include,'client/../scene.js']}),/Unsupported filename/);
  writeFileSync(join(root,'client/ui/main.js'),"import '../../../scene.js';");
  await assert.rejects(project(root,{include}),/unsupported import/);
  symlinkSync(join(root,'shared'),join(root,'client/link'));
  writeFileSync(join(root,'client/ui/main.js'),"import '../link/new.js';");
  await assert.rejects(project(root,{include}),/regular project file/);
});

test('stdio MCP stages only the reviewed rename and explicit deletions, keeping release separate',async t=>{
  const {root,files}=nestedProject(t);
  const previous={...files,'shared/old.js':files['shared/new.js'],'client/ui/main.js':"import '../../shared/old.js';"};
  delete previous['shared/new.js'];
  const state={live:{version:7,manifest:{...defaults,project:previous}}};
  let sdk=[3,4,5];
  const writes=[];
  const host=createServer(async(req,res)=>{
    let raw='';
    for await(const chunk of req)raw+=chunk;
    const send=data=>res.end(JSON.stringify(data));
    if(req.url==='/health')return send({ok:true,protocol:'gnt/1',sdk});
    if(req.url.endsWith('/status'))return send(state);
    writes.push(req.url);
    const data=JSON.parse(raw);
    if(req.url.endsWith('/start')){
      state.draft={base:data.base,job:crypto.randomUUID()};
      return send(state.draft);
    }
    if(req.url.endsWith('/submit'))state.draft.manifest={...data.manifest,project:data.project};
    send({ok:true});
  });
  await new Promise(resolve=>host.listen(0,'127.0.0.1',resolve));
  t.after(()=>host.close());
  const client=new Client({name:'nested-test',version:'1'});
  await client.connect(new StdioClientTransport({command:process.execPath,args:[
    fileURLToPath(new URL('./server.js',import.meta.url)),'http://127.0.0.1:'+host.address().port,root,'import'
  ]}));
  t.after(()=>client.close());
  async function call(name,args={}){
    const result=await client.callTool({name,arguments:args});
    if(result.isError)throw Error(result.content[0].text);
    return JSON.parse(result.content[0].text);
  }
  await call('login');
  const world='demo';
  assert.equal((await call('guide',{world})).sdk.project.jetpackConfigured,true);
  const review=await call('review',{world,file:'server/physics.json'});
  assert.equal(review.source,files['server/physics.json']);
  assert.equal(review.base,7);
  const report=await call('inspect',{include});
  const args={world,base:7,include,note:'Rename',fingerprint:report.fingerprint};
  await assert.rejects(call('stage',args),/Refusing to remove/);
  await assert.rejects(call('stage',{...args,remove:['shared/missing.js']}),/No such project file/);
  const rename={...args,remove:['shared/old.js'],files:{
    'shared/new.js':'export const value=1;',
    'client/ui/main.js':"import {value} from '../../shared/new.js';"
  }};
  const inspected=await call('inspect',{include,files:rename.files,remove:rename.remove});
  assert.notEqual(inspected.fingerprint,report.fingerprint);
  await assert.rejects(call('stage',rename),/Inspect again/);
  rename.fingerprint=inspected.fingerprint;
  sdk=[3,4];
  await assert.rejects(call('stage',rename),/SDK 5/);
  sdk.push(5);
  writeFileSync(join(root,'scene.js'),'export function render(){}');
  await assert.rejects(call('stage',rename),/Inspect again/);
  assert.deepEqual(writes,[]);
  writeFileSync(join(root,'scene.js'),files['scene.js']);
  const {job}=await call('stage',rename);
  assert.deepEqual(state.draft.manifest.project,{...files,...rename.files});
  assert.equal(readFileSync(join(root,'shared/new.js'),'utf8'),files['shared/new.js']);
  const draft=await call('review',{world,draft:true,file:'shared/new.js'});
  assert.equal(draft.source,rename.files['shared/new.js']);
  assert.deepEqual(draft.removed,rename.remove);
  assert.equal((await call('review',{world,file:'shared/old.js'})).source,files['shared/new.js']);
  await assert.rejects(call('stage',rename),/pending draft/);
  await assert.rejects(call('release',{world,job,base:7}));
  assert.deepEqual(writes,['/v1/creator/start','/v1/creator/submit']);
});

test('analysis separates browser positions from declared rules, not a playtest',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'world-analysis-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  writeFileSync(join(dir,'main.js'),'export function mount(){}');
  const report=await analyze(dir,{entry:'main.js'});
  assert.equal(report.adapter,'browser-positions');
  assert.equal(report.playtested,false);
  assert.equal(report.serverRules,null);
  assert.equal((await analyze(dir,{entry:'../main.js'})).compatible,false);
  writeFileSync(join(dir,'scene.js'),'export function render(){}');
  writeFileSync(join(dir,'release.js'),'export const v=1;');
  writeFileSync(join(dir,'server.json'),'{"sdk":3,"actions":{"award":{"give":{"coin":1}}}}');
  assert.match((await analyze(dir)).reason,/include server.json/);
  const native=await analyze(dir,{include:['server.json']});
  assert.deepEqual(native.serverRules.actions,['award']);
  assert.equal(native.adapter,'sdk');
});

test('adapter includes only reachable files and rejects unsafe imports',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'world-import-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const file=(n,src)=>writeFileSync(join(dir,n),src);
  file('game.js',"import './other.js';export function mount(){}");
  file('other.js','throw Error("must not execute")');
  file('private.js','not for export');
  const options={entry:'game.js',width:20,length:404};
  const files=await project(dir,options);
  assert.ok(files['scene.js']&&files['other.js']&&!files['private.js']);
  assert.equal(fingerprint(files),fingerprint(await project(dir,options)));
  symlinkSync(join(dir,'private.js'),join(dir,'linked.js'));
  for(const target of ['linked.js','../private.js','missing.js']){
    file('game.js',"import './"+target+"';export function mount(){}");
    await assert.rejects(project(dir,options));
  }
  file('game.js',"export function mount(){import('https://example.com')}");
  await assert.rejects(project(dir,options),/Unsupported|unsupported/);
});
