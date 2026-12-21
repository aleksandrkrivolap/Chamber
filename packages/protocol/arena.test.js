import {enablePickups} from './pickups.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Arena, CAP } from './arena.js';

const wasm = new WebAssembly.Module(readFileSync(new URL('./arena.wasm', import.meta.url)));
test('each tab controls a separate character while presence counts one human per account', () => {
  const arena = new Arena(wasm);
  assert.deepEqual(arena.presence(), { players: 0, humans: 0, agents: 0 });
  const a = peer(), b = peer();
  const id = arena.join(a, true, { identity: 'private-id' });
  const tab = arena.join(b, true, { identity: 'private-id' });
  assert.notEqual(tab, id);
  const agent = arena.join(peer(), true, { identity: 'private-agent', kind: 'agent' });
  assert.deepEqual(arena.preview().presence, { players: 3, humans: 1, agents: 1 });
  arena.input(id,'{"type":"move","x":12,"z":0,"seq":1}',100);
  arena.input(tab,'{"type":"move","x":3,"z":0,"seq":1}',100);
  assert.equal(arena.players.get(id).x,12);
  assert.equal(arena.players.get(tab).x,3);
  for (let i=0;i<3;i++) arena.step();
  assert.deepEqual(a.last.roster,b.last.roster);
  assert.equal(a.last.roster.length,3);
  assert.ok(!JSON.stringify(a.last).includes('private'));
  assert.ok(!JSON.stringify(arena.preview()).includes('private'));
  arena.leave(tab);
  arena.leave(agent);
  assert.deepEqual(arena.presence(), { players: 1, humans: 1, agents: 0 });
  arena.leave(id);
  assert.equal(arena.players.size,0);
});
test('spectators only see public scene data and never join or tick the world', () => {
  const arena = new Arena(wasm, null, 0);
  assert.equal(arena.preview(100).count, 0);
  arena.join(peer(), true);
  enablePickups(arena,true);
  arena.state.ready[0] = 200;
  const before = structuredClone(arena.state);
  const data = arena.preview(150);
  assert.equal(data.players[0].length, 3);
  assert.equal(data.gems.length, 23);
  assert.equal(arena.preview(210).gems.length, 24);
  assert.equal(arena.players.size, 1);
  assert.equal(arena.frame, 0);
  assert.deepEqual(arena.state, before);
});
function peer() {
  return { readyState:1, send(text) { this.last=JSON.parse(text); } };
}

test('only sequenced goals change motion, collisions and speed belong to the server',()=>{
  const a=new Arena(wasm,null,0), p=peer(), id=a.join(p);
  const x=a.sim.coord(id,0);
  a.input(id,'{"type":"position","x":38,"z":8}',100);
  a.input(id,'{"type":"move","seq":1,"x":48,"z":0}',200);
  a.step(200);
  assert.equal(a.sim.coord(id,0),x);
  a.input(id,'{"type":"move","seq":2,"x":20,"z":0}',300);
  a.input(id,'{"type":"move","seq":1,"x":-20,"z":0}',400);
  a.step(400);
  assert.ok(a.sim.coord(id,0)>x && a.sim.coord(id,0)-x<.301);
  let nearest=Infinity;
  for(let i=0;i<100;i++) {
    a.step(500+i*33);
    nearest=Math.min(nearest, Math.hypot(a.sim.coord(id,0)-14,a.sim.coord(id,1)));
  }
  // Combined radii: 1.55. Allow the solver a small contact tolerance.
  assert.ok(nearest>=1.50 && nearest<1.60, String(nearest));
  assert.equal(p.last.players[0][3],false);
});

test('capacity, consistent frames and disconnect cleanup',()=>{
  const a=new Arena(wasm), peers=Array.from({length:CAP},peer);
  peers.forEach(p=>a.join(p));
  assert.equal(a.join(peer()),false);
  for(let i=0;i<3;i++) a.step();
  assert.equal(peers[0].last.count,CAP);
  assert.deepEqual(peers[0].last.players,peers[1].last.players);
  a.leave(1);
  assert.ok(a.join(peer()));
});

test('persisted world advances exactly once offline and respects pause',()=>{
  const a=new Arena(wasm,null,0);
  const b=new Arena(wasm,structuredClone(a.state),121000);
  b.advance(121000);
  assert.equal(b.state.deliveries,2);
  b.setActive(false,125000);
  b.advance(305000);
  assert.equal(b.state.deliveries,2);
  b.setActive(true,310000);
  b.advance(370000);
  assert.equal(b.state.deliveries,3);
});

test('empty arena and restored clocks never imply pickups',()=>{
  const a=new Arena(wasm,null,0)
  assert.deepEqual(a.state.ready,[])
  const old=new Arena(wasm,{...a.state,ready:Array(24).fill(20)},100)
  assert.deepEqual(old.gemsAt(100),[])
  enablePickups(old,true)
  assert.equal(old.gemsAt(10).length,0)
  assert.equal(old.gemsAt(100).length,24)
  enablePickups(old,false)
  assert.deepEqual(old.gemsAt(100),[])
  assert.equal(old.state.ready.length,0)
})
