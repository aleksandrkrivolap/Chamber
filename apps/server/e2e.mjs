// Runs against an isolated data directory and a real stdio MCP transport.
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {setTimeout as sleep} from 'node:timers/promises';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import {rooms} from '../../packages/protocol/index.js';

const root=fileURLToPath(new URL('.',import.meta.url));
const folder=mkdtempSync(join(tmpdir(),'chamber-e2e-'));
const clients=[],sockets=[];
const native=process.argv.includes('--native');
let child,origin;
async function boot(){
 child=spawn(join(root,'../../target/release/chamber-host'),[],{cwd:folder,env:{CHAMBER_COMPAT:native?'0':'1',PATH:native?'':process.env.PATH,CHAMBER_SERVER_DIR:native?folder:root,CHAMBER_BIND:origin?new URL(origin).host:'127.0.0.1:0',CHAMBER_DATA:folder},stdio:['ignore','pipe','inherit']});
 const [data]=await once(child.stdout,'data',{signal:AbortSignal.timeout(10000)});
 origin=data.toString().trim().split(' ').at(-1);
}
async function stop(){
 for(const socket of sockets)socket.terminate();
 if(child?.exitCode===null){child.kill();await once(child,'exit')}
}
async function connect(scope,project=folder){
 const client=new Client({name:'local-test',version:'1'});
 await client.connect(new StdioClientTransport({command:process.execPath,args:[join(root,'../world-mcp/server.js'),origin,project,scope],env:{CHAMBER_OWNER_FILE:join(folder,'owner.json')}}));
 clients.push(client);
 return async (name,args={})=>{
   const result=await client.callTool({name,arguments:args});
   if(result.isError)throw Error(result.content[0].text);
   return JSON.parse(result.content[0].text);
 };
}
const post=(route,body,cookie='')=>fetch(origin+'/v1/'+route,{method:'POST',headers:{origin,'content-type':'application/json',cookie},body:JSON.stringify(body)});
async function visit(){
 const r=await fetch(origin+'/v1/session');
 return r.headers.get('set-cookie').split(';')[0];
}
async function play(world,cookie='',site=origin){
 const socket=new WebSocket(origin.replace('http','ws')+'/v1/live/'+world,{origin:site,headers:{cookie}});
 sockets.push(socket);
 const frames=[];
 socket.on('message',data=>{frames.push(JSON.parse(data));if(frames.length>120)frames.shift()});
 await once(socket,'open');
 let seq=0;
 return {send:m=>socket.send(JSON.stringify({...m,seq:++seq})),async until(f){
   for(let i=0;i<150;i++){const frame=frames.findLast(f);if(frame)return frame;await sleep(40)}
   throw Error('No matching frame: '+f+'; keys: '+Object.keys(frames.at(-1)??{}));
 }};
}
try{
 await boot();
 assert.equal((await (await fetch(origin+'/health')).json()).runtime,native?'rust':'rust+node');
 for(const path of ['/','/environment-three.js','/models/AgentPrefab01.glb'])assert.equal((await fetch(origin+path)).status,200);
 const a=await play('lobby'),b=await play('lobby');
 await assert.rejects(play('lobby','','https://example.org'),/403/);
 const {id}=await a.until(f=>f.type==='welcome');
 const row=f=>f.players?.find(p=>p[0]===id);
 const start=await b.until(f=>f.count===2&&row(f));
 a.send({type:'move',x:7,z:2});
 await b.until(f=>row(f)&&row(f)[1]>row(start)[1]+.3);
 if(!native){
 const coast=await play('coast');
 await coast.until(f=>f.coast&&f.count===1);
 coast.send({type:'run',x:0,z:0,yaw:0,buttons:4});
 await coast.until(f=>f.coast?.cars.some(c=>c[11]?.[0]==='enter'));
 console.log('Native lobby movement, origin isolation and Coast OK');
 }
 const guest=await visit();
 const discovery=await fetch(origin+'/.well-known/gnt');
 assert.equal(discovery.headers.get('access-control-allow-origin'),'*');
 assert.equal((await fetch(origin+'/v1/session')).headers.get('access-control-allow-origin'),null);
 assert.deepEqual((await discovery.json()).worlds,['lobby',...(native?[]:['coast']),...rooms]);
 for(const scene of rooms){
   const first=await play(scene,guest), second=await play(scene,guest);
   const {id}=await first.until(f=>f.type==='welcome');
   const {id:other}=await second.until(f=>f.type==='welcome');
   assert.notEqual(id,other);
   const body=f=>f.players?.find(p=>p.id===id);
   const initial=await second.until(f=>f.players?.length===2);
   assert.ok(!JSON.stringify(initial).includes('"key"'));
   first.send({type:'position',x:8,z:scene==='runner'?78:6});
   await second.until(f=>body(f)?.x>body(initial).x+.1);
 }
 console.log('All Studio scenes: separate bodies for same session, remote movement OK');
 const m=await connect('new');
 assert.equal((await m('login')).authenticated,true);
 const {id:world}=await m('create',{name:'Test'});
 const draft=await m('request_edit',{world,base:0,prompt:'Test local workspace'});
 const {key}=JSON.parse(readFileSync(join(folder,'owner.json')));
 const task=await fetch(origin+'/v1/creator/read',{method:'POST',headers:{origin,authorization:'Bearer '+key,'content-type':'application/json'},body:JSON.stringify({world,job:draft.job})}).then(r=>r.json());
 assert.match(task.live.manifest.project['scene.js'],/export function render/);
 await m('discard',{world,job:draft.job,confirm:true});
 await assert.rejects(m('create',{name:'Duplicate'}));
 const other=await connect('new');await other('login');
 await assert.rejects(other('review',{world}));
 await assert.rejects(play(world));
 const cookies=[await visit(),await visit()];
 for(const cookie of cookies){
   const {url}=await m('invite',{world});
   const ticket=new URLSearchParams(new URL(url).hash.slice(1)).get('invite');
   assert.equal((await post('join',{ticket},cookie)).status,200);
   assert.equal((await post('join',{ticket},cookie)).status,403);
 }
 writeFileSync(join(folder,'scene.js'),'export function render(){return ()=>{}}');
 writeFileSync(join(folder,'release.js'),'export const value=0');
 writeFileSync(join(folder,'world.json'),JSON.stringify({sdk:2,assets:'none',colliders:[],rules:{}}));
 async function publish(base,mode){
   writeFileSync(join(folder,'server.json'),JSON.stringify({sdk:3,mode,actions:{award:{give:{coin:5},shared:{points:2},once:true}}}));
   const include=native?['server.json']:['server.json','world.json'];
   const {fingerprint}=await m('inspect',{include});
   const {job}=await m('stage',{world,base,include,fingerprint,note:'mode '+mode});
   assert.equal((await m('review',{world,draft:true})).fingerprint,fingerprint);
   await assert.rejects(m('stage',{world,base,include,fingerprint,note:'conflict'}));
   const result=await m('release',{world,base,job,confirm:true});
   assert.equal(result.version,base+1);
   assert.equal(result.synced,true);
 }
 await publish(0);
 assert.equal((await fetch(origin+'/v1/resolve/'+world)).status,404);
 const p=await play(world,cookies[0]), q=await play(world,cookies[1]);
 await p.until(f=>f.count===2);
 p.send({type:'action',name:'award',version:1});
 await p.until(f=>f.progress?.inventory.coin===5);
 await q.until(f=>f.progress?.shared.points===2&&!f.progress.inventory.coin);
 const build=await (await post('environment',{world,version:1},cookies[0])).json();
 assert.ok(build.files['scene.js']&&!Object.hasOwn(build.files,'server.json'));
 assert.equal((await post('environment',{world,version:1},await visit())).status,403);
 if(native){
   writeFileSync(join(folder,'release.js'),'export const value=2');
   await publish(1);
   await q.until(f=>f.release?.version===2&&f.count===2);
 }else for(const [i,mode] of ['pulse','relay','orbit'].entries()){
   await publish(i+1,mode);
   for(const actor of [p,q])await actor.until(f=>f.release?.version===i+2&&f[mode]&&f.count===2);
 }
 console.log('MCP stages, version conflicts, invitation, private progress, live activation OK',native?'native':'compat');
 await m('directory',{world,listed:true});
 assert.equal((await fetch(origin+'/v1/resolve/'+world)).status,200);
 await m('logout');await assert.rejects(m('worlds'));
 await stop();await boot();
 const again=await play(world,cookies[0]);
 await again.until(f=>(native||f.orbit)&&f.progress?.inventory.coin===5);
 const owned=await connect('owned');await owned('login');
 const base=native?2:4;
 const {job}=await owned('restore',{world,base,version:1});
 await owned('release',{world,base,job,confirm:true});
 await again.until(f=>f.release?.version===base+1&&f.progress.inventory.coin===5&&!f.orbit);
 console.log('Restart, rollback and owner scope OK');
 const duel=await connect('new',join(root,'../../examples/gate-rush'));
 await duel('login');
 const {id:track}=await duel('create',{name:'Gate Rush'});
 const include=['server.json'];
 const {fingerprint}=await duel('inspect',{include});
 const staged=await duel('stage',{world:track,base:0,include,fingerprint,note:'Gate Rush'});
 assert.equal((await duel('review',{world:track,draft:true})).fingerprint,fingerprint);
 await duel('release',{world:track,base:0,job:staged.job,confirm:true});
 const runners=[];
 for(const cookie of cookies){
   const {url}=await duel('invite',{world:track});
   const ticket=new URLSearchParams(new URL(url).hash.slice(1)).get('invite');
   assert.equal((await post('join',{ticket},cookie)).status,200);
   const runner=await play(track,cookie);
   runners.push(runner);
   runner.send({type:'action',name:'ready',version:1});
 }
 const [one,two]=runners;
 const runnerId=(await one.until(f=>f.type==='welcome')).id;
 const {race}=await one.until(f=>f.race?.phase==='racing');
 two.send({type:'action',name:'win',version:1});
 two.send({type:'move',x:0,z:8});
 for(const [i,[x,z]] of race.gates.entries()){
   one.send({type:'move',x,z});
   await two.until(f=>f.race?.racers.some(([id,n])=>id===runnerId&&n===i+1));
 }
 const won=await one.until(f=>f.race?.winnerId===runnerId);
 const lost=await two.until(f=>f.race?.winnerId===runnerId);
 assert.deepEqual(won.race.last,lost.race.last);
 assert.equal(lost.progress.xp,0);
 assert.equal(won.progress.inventory.wins,1);
 assert.equal(won.progress.inventory.score,10);
 assert.equal(lost.progress.shared.score,1);
 assert.equal(lost.progress.inventory.score,undefined);
 assert.ok(!JSON.stringify(won).includes('0061736d'));
 await stop();await boot();
 const resumed=await play(track,cookies[0]);
 const saved=await resumed.until(f=>f.race?.phase==='finished');
 assert.deepEqual(saved.race.last,won.race.last);
 assert.equal(saved.race.winnerId,null);
 assert.equal(saved.progress.xp,100);
 assert.equal(saved.progress.inventory.wins,1);
 assert.equal(saved.progress.inventory.score,10);
 assert.equal(saved.progress.shared.score,1);
 console.log('Gate Rush: MCP release, two players, one winner, SQLite restart OK');
}finally{
 for(const client of clients)await client.close();
 await stop();
 rmSync(folder,{recursive:true,force:true});
}
