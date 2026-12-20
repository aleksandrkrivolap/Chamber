import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {createInterface} from 'node:readline';
import {DatabaseSync} from 'node:sqlite';
import {Coast} from '../coast/runtime.js';
import {Arena,HZ} from '../../packages/protocol/arena.js';
import {serverSpec,Game} from '../../packages/protocol/game.js';
import {worldSpec} from '../../packages/protocol/world.js';
import {core} from '../../packages/protocol/node-core.js';
import {runtimeRelease} from '../../packages/protocol/project.js';
import {motor} from './motor.mjs';
import {owners} from './owner.mjs';
import {rooms as scenes} from '../../packages/protocol/index.js';
import {joinStudio,studioInput,studioTick} from '../../packages/protocol/studio.js';

const [data,origin]=process.argv.slice(2);
const wasm=new WebAssembly.Module(readFileSync(new URL('../../packages/protocol/arena.wasm',import.meta.url)));
const rooms=new Map(),sessions=new Map();
function shutdown(){
 for(const room of rooms.values())room.close();
 process.exit(0);
}
process.stdout.on('error',error=>{
 if(error.code==='EPIPE')shutdown();
 else throw error;
});
const send=(id,text='')=>process.stdout.write(id+' '+text+'\n');
const catalog=owners(data,origin,(id,live)=>{
 const room=rooms.get(id);
 if(room)room.activate(live);
 else{const probe=open(id,live);probe.close()}
});

function open(id,live){
 const db=new DatabaseSync(join(data,id+'.sqlite'));
 db.exec('PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS state(k TEXT PRIMARY KEY,v TEXT NOT NULL)');
 const get=db.prepare('SELECT v FROM state WHERE k=?');
 const set=db.prepare('INSERT OR REPLACE INTO state VALUES(?,?)');
 const load=k=>JSON.parse(get.get(k)?.v??'null');
 const put=(k,v)=>set.run(k,JSON.stringify(v));
 if(scenes.includes(id)){
   const epoch=load('epoch')??Date.now();
   put('epoch',epoch);
   const players=new Map();
   let last=Date.now(),saved=last,next=last+50;
   const save=p=>{if(id!=='runner')put(p.key,{x:p.x,z:p.z})};
   const arena={players,
     join(socket,_,{identity,label}){
       return joinStudio(players,id,identity,label,socket,load)?.id;
     },
     leave(body){
       const p=players.get(body);
       players.delete(body);
       if(![...players.values()].some(other=>other.key===p.key))save(p);
     },
     input(body,raw){studioInput(players.get(body),id,raw,Date.now())}
   };
   return {arena,step(){
     const now=Date.now();
     if(now<next)return;
     next=Math.max(next+50,now+1);
     const checkpoint=now-saved>=15000;
     studioTick(players,id,(now-epoch)/1000,Math.min(.08,(now-last)/1000),null,(_,result)=>{
       if(result==='finish')put('finishes',(load('finishes')??0)+1);
     },checkpoint?save:undefined,core);
     if(checkpoint)saved=now;
     last=now;
   },close(){for(const p of players.values())save(p);db.close()}};
 }
 const store={load,commit(k,p,shared,state){
   db.exec('BEGIN');
   try{
     put(k,p);
     if(shared)put('shared',shared);
     if(state)put('world',state);
     db.exec('COMMIT');
   }catch(e){db.exec('ROLLBACK');throw e}
 }};
 const arena=id==='coast'?new Coast(load('world')??undefined):new Arena(wasm,load('world'));
 function activate(release){
   const files=release.manifest.project??{},spec=serverSpec(files),physics=worldSpec(files);
   if(spec?.mode==='relay'&&arena.players.size>6||spec?.mode==='orbit'&&arena.players.size>24)throw Error('Room too full');
   const sim=physics?motor({...physics,movement:spec?.movement}):new Arena(wasm).sim;
   const game=spec?new Game(spec,store,core):null;
   try{
     if(physics){sim.spawn(9999,0,0);sim.remove(9999)}
     arena.switchSimulation(sim);
   }catch(e){sim.dispose?.();throw e}
   arena.game=game;
   arena.release=runtimeRelease(release);
   if(spec?.mode&&!arena.match)throw Error('Mode unavailable');
 }
 if(live)activate(live);
 let last=performance.now();
 return {arena,activate,step(){
   const t=performance.now();
   for(let n=0;n<4&&t-last>=1000/HZ;n++){
     arena.step(Date.now());last+=1000/HZ;
     if(arena.frame%(HZ*10)===0)put('world',arena.state);
   }
   if(t-last>200)last=t;
 },close(){
   put('world',arena.state);
   arena.match?.dispose?.();arena.sim?.dispose?.();
   db.close();
 }};
}
function leave(conn){
 const s=sessions.get(conn);
 if(!s)return;
 sessions.delete(conn);
 const room=rooms.get(s.world);
 room.arena.leave(s.id);
 if(!room.arena.players.size){rooms.delete(s.world);room.close()}
}
let blocked=false;
process.stdout.on('drain',()=>{blocked=false});
function drop(world){
 for(const [conn,s] of sessions)if(s.world===world){send(conn);leave(conn)}
}
setInterval(()=>{
 for(const [world,room] of rooms){
   try{room.step()}catch(e){console.error('Simulation stopped',world,e.message);drop(world)}
 }
},1000/HZ);

console.log('ready');
for await(const line of createInterface({input:process.stdin})){
 const m=JSON.parse(line);
 try{
   if(m.rpc){send('r'+m.rpc,JSON.stringify(await catalog.handle(m.req)));continue}
   if(m.leave){leave(m.leave);continue}
   if(m.input){
     const s=sessions.get(m.input);
     if(s)rooms.get(s.world).arena.input(s.id,m.data);
     continue;
   }
   const {world,session}=JSON.parse(m.meta);
   const builtin=world==='coast'||scenes.includes(world);
   if(!builtin&&!catalog.admit(world,session)){send(m.join);continue}
   if(!rooms.has(world))rooms.set(world,open(world,builtin?null:catalog.read(world)));
   const room=rooms.get(world);
   const socket={readyState:1,send(text){if(!blocked||!sessions.has(m.join))blocked=!send(m.join,text)}};
   const id=room.arena.join(socket,world!=='coast',{identity:session||undefined,label:'Guest'+m.join});
   if(!id){send(m.join);continue}
   sessions.set(m.join,{world,id});
 }catch(e){
   console.error('SDK request failed:',e.message);
   if(m.rpc)send('r'+m.rpc,JSON.stringify({status:409,body:{error:'Could not apply request'}}));
   if(m.join)send(m.join);
 }
}
shutdown();
