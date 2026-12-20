import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Arena} from './arena.js';
import {Game} from './game.js';

const wasm = new WebAssembly.Module(readFileSync(new URL('./arena.wasm',import.meta.url)));
function room(){
  const arena = new Arena(wasm,null,0);
  arena.state.ready.fill(100000);
  arena.switchSimulation({
    grove:true,spawn(){},tick(){},coord:()=>1,pose:()=>[0,0,0,0,true],
    courier:()=>null,courierPose:()=>null,
  });
  return arena;
}
const peer = ()=>({readyState:1,send(json){this.last=JSON.parse(json)}});

test('run accepts held thrust, rejects invalid flags before advancing seq and defaults legacy input off',()=>{
  const arena=room(), id=arena.join(peer()), inputs=[];
  arena.sim.run=(who,input)=>inputs.push([who,input.thrust]);
  const send=(seq,thrust)=>arena.input(id,JSON.stringify({type:'run',seq,x:0,z:0,fast:false,jump:false,thrust}));
  for(const value of [null,1,'true',{}])send(1,value);
  assert.equal(inputs.length,0);
  send(1,true);
  send(1,false);
  send(2,true);
  send(3,false);
  send(4);
  assert.deepEqual(inputs,[[id,true],[id,true],[id,false],[id,false]]);
});

test('jetpack snapshots are per socket, separate from account progress and absent without a pack',()=>{
  const arena=room(), a=peer(), b=peer(), c=peer();
  arena.game=new Game({sdk:5,actions:{}},{load(){},commit(){}});
  const one=arena.join(a,true,{identity:'same'}), two=arena.join(b,true,{identity:'same'});
  arena.join(c);
  arena.step(100);
  assert.equal(a.last.player,undefined);
  const packs=new Map([[one,{fuel:.6,active:true,private:123}],[two,{fuel:0,active:false}]]);
  arena.sim.jetpack=id=>packs.get(id);
  arena.step(200);
  assert.deepEqual(a.last.player,{jetpack:{fuel:.6,active:true}});
  assert.deepEqual(b.last.player,{jetpack:{fuel:0,active:false}});
  assert.deepEqual(a.last.progress,b.last.progress);
  assert.equal(a.last.progress.xp,0);
  assert.equal(c.last.player,undefined);
  assert.equal(c.last.progress,undefined);
  assert.equal(arena.preview(200).player,undefined);
  packs.delete(one);
  arena.step(300);
  assert.equal(a.last.player,undefined);
});
