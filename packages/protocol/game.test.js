import {enablePickups} from './pickups.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Arena} from './arena.js';
import {Game,serverSpec} from './game.js';

const spec={sdk:3,harvest:{give:{ore:1},xp:2},actions:{
  craft:{cost:{ore:2},give:{cell:1},xp:5,shared:{power:1},near:[0,0,5]},
  unlock:{requiresXp:9,requiresShared:{power:1},once:true,give:{key:1}},
}};
function memory(){
  const db=new Map();
  return {load:k=>db.get(k),commit(k,v,s){db.set(k,v);if(s)db.set('shared',s)}};
}
test('only bounded JSON rules, no code or prototype names',()=>{
  const read=s=>serverSpec({'server.json':JSON.stringify(s)});
  assert.deepEqual(read(spec),spec);
  for(const r of [{cost:{ore:-2}},{give:{constructor:1}},{near:[1,2,-1]},
      {xp:1.5},{cooldownMs:1},{sql:'query'},{cost:null}]){
    assert.throws(()=>read({...spec,actions:{craft:r}}));
  }
  assert.throws(()=>read({...spec,actions:{['__proto__']:{}}}));
});
test('shared goals, distance, debits, cooldown, once and restart',()=>{
  const store=memory(),game=new Game(spec,store);
  assert.equal(game.action('a','craft',0,0,0),false);
  for(let i=0;i<4;i++)game.harvest('a',i);
  assert.equal(game.action('a','craft',20,0,10),false);
  assert.equal(game.action('a','craft',0,0,20),true);
  assert.equal(game.action('a','unlock',0,0,50),true);
  const restart=new Game(spec,store);
  assert.equal(restart.action('a','craft',0,0,100),false);
  assert.equal(restart.action('a','unlock',0,0,5000),false);
  assert.equal(restart.action('b','unlock',0,0,5000),false);
  assert.deepEqual(restart.snapshot('a'),{inventory:{ore:2,cell:1,key:1},xp:13,shared:{power:1},completed:{unlock:true}});
  assert.deepEqual(restart.snapshot('b'),{inventory:{},xp:0,shared:{power:1},completed:{}});
  assert.equal(restart.action('a','craft',0,0,6000),true);
  assert.deepEqual(new Game(spec,memory()).snapshot('a').inventory,{});
});
test('failed transaction never commits to the in-memory view',()=>{
  const game=new Game(spec,{load(){},commit(){throw Error('full')}});
  assert.throws(()=>game.harvest('a',1));
  assert.equal(game.snapshot('a').xp,0);
});

test('automatic exchanges need a physical cost and cannot be requested by name',()=>{
  const read=actions=>serverSpec({'server.json':JSON.stringify({sdk:3,actions,automatic:['sale']})});
  for(const actions of [{},{sale:{near:[0,0,2],cost:{}}},{sale:{cost:{ore:1}}}]){
    assert.throws(()=>read(actions));
  }
  const game=new Game(read({sale:{cost:{ore:1},give:{coins:5},near:[0,0,2]}}),memory());
  game.player('a').inventory.ore=2;
  assert.equal(game.action('a','sale',0,0,500),false);
  assert.equal(game.visit('a',2.1,0,500),undefined);
  assert.equal(game.visit('a',0,0,500),'sale');
  assert.equal(game.visit('a',0,0,600),undefined);
  assert.equal(game.snapshot('a').inventory.coins,5);
});

test('pickup sites are validated, selected by slot and stable across reloads',()=>{
  const sites=Array.from({length:48},(_,i)=>[i,1]);
  const read=points=>serverSpec({'server.json':JSON.stringify({sdk:3,actions:{},sites:points,pickupSeconds:8})});
  assert.throws(()=>read(sites.slice(1)));
  assert.throws(()=>read([[48,0],...sites.slice(1)]));
  const game=new Game(read(sites),memory());
  assert.deepEqual(game.site(3,0),[3,1]);
  assert.deepEqual(game.site(3,9),[27,1]);
  assert.deepEqual(new Game(read(sites),memory()).site(3,9),[27,1]);
});

test('an authorized agent can collect and redeem without crediting a human',()=>{
  const arena=new Arena(new WebAssembly.Module(readFileSync(new URL('./arena.wasm',import.meta.url))),null,0);
  arena.state.ready.fill(100000);
  const rules=serverSpec({'server.json':JSON.stringify({sdk:3,harvest:spec.harvest,
    actions:{sell:{near:[0,0,12],cost:{ore:1},give:{coins:5}}},automatic:['sell'],agents:true})});
  enablePickups(arena,true);
  arena.game=new Game(rules,memory());
  const id=arena.join({readyState:0,send(){}},false,{kind:'agent',identity:'agent:a'});
  arena.gemsAt=()=>[[1,arena.sim.coord(id,0),arena.sim.coord(id,1)]];
  arena.state.ready[1]=0;
  for(let i=0;i<6;i++)arena.step(2000);
  assert.deepEqual(arena.game.snapshot('agent:a').inventory,{coins:5});
  assert.deepEqual(arena.game.snapshot('a').inventory,{});
});
test('pickup slots select server rewards; wrong colors and distant deposits do not pay',()=>{
  const read=harvest=>serverSpec({'server.json':JSON.stringify({sdk:3,harvest,
    actions:{bank:{near:[7,-4,2],cost:{ruby:1},give:{coins:5}}}})});
  for(const bad of [[],Array(25).fill({xp:1}),[{cost:{gold:1}}],[{give:{coins:-3}}]])assert.throws(()=>read(bad));
  const rules=read([{give:{ruby:1}},{give:{sapphire:1}},{give:{amethyst:1}}]);
  const store=memory(),game=new Game(rules,store);
  game.harvest('one',100,null,4);
  assert.equal(game.action('one','bank',7,-4,120),false);
  game.harvest('one',150,null,21);
  assert.equal(game.action('one','bank',0,0,200),false);
  assert.equal(game.action('one','bank',7,-4,230),true);
  assert.equal(game.action('one','bank',7,-4,3333),false);
  assert.deepEqual(new Game(rules,store).snapshot('one').inventory,{coins:5,sapphire:1});
  assert.deepEqual(game.snapshot('two').inventory,{});
});
test('concurrent final contributions and reset cannot double-spend',()=>{
  const store=memory();
  const rules=serverSpec({'server.json':JSON.stringify({sdk:3,harvest:spec.harvest,actions:{
    deposit:{cost:{ore:1},shared:{well:1},limitShared:{well:1},xp:5},
    drain:{spendShared:{well:1}},
  }})});
  const game=new Game(rules,store);
  for(const id of ['a','b'])game.harvest(id,0);
  assert.ok(game.action('a','deposit',0,0,100));
  assert.ok(!game.action('b','deposit',0,0,100));
  assert.deepEqual(game.snapshot('b'),{inventory:{ore:1},xp:2,completed:{},shared:{well:1}});
  assert.ok(game.action('a','drain',0,0,200));
  const recovered=new Game(rules,store);
  assert.ok(!recovered.action('b','drain',0,0,200));
  assert.ok(recovered.action('b','deposit',0,0,201));
  assert.equal(recovered.snapshot('b').xp,7);
});
test('arena rejects old releases and replays, never shares private inventory',()=>{
  const wasm=new WebAssembly.Module(readFileSync(new URL('./arena.wasm',import.meta.url)));
  const arena=new Arena(wasm,null,0);
  arena.state.ready.fill(100000);
  arena.release={version:3,manifest:{}};
  arena.game=new Game(spec,memory());
  const peer=()=>({readyState:1,send(json){this.last=JSON.parse(json)}});
  const a=peer(),b=peer(),tab=peer();
  const id=arena.join(a,true,{identity:'a'});
  arena.join(b,true,{identity:'b'});
  arena.join(tab,true,{identity:'a'});
  for(let i=0;i<4;i++)arena.game.harvest('a',i);
  const send=(version,seq,t)=>arena.input(id,JSON.stringify({type:'action',name:'craft',version,seq,identity:'b',give:{ore:100}}),t);
  send(2,1,1000);
  assert.equal(arena.game.snapshot('a').xp,8);
  send(3,2,2000);
  send(3,2,4000);
  for(let i=0;i<3;i++)arena.step(5000);
  assert.deepEqual(a.last.progress.inventory,{ore:2,cell:1});
  assert.deepEqual(a.last.progress,tab.last.progress);
  assert.deepEqual(b.last.progress.inventory,{});
  assert.equal(b.last.progress.shared.power,1);
  assert.equal(arena.preview().progress,undefined);
});
test('only directional Pulse accepts bounded doors and healing zones',()=>{
  const read=options=>serverSpec({'server.json':JSON.stringify({
    sdk:3,mode:'pulse',actions:{manual_aim:{}},doors:[[1,2,0,1]],medkits:[[1,2,.5]],...options
  })});
  assert.equal(read({}).doors.length,1);
  for(const value of [{mode:'relay'},{actions:{}},{doors:Array(33).fill([0,0,0,1])},
    {doors:[[0,0,0,-1]]},{medkits:[[48,1,1]]},{medkits:[[0,0,9]]},{medkits:[[0,null,1]]}])
    assert.throws(()=>read(value));
});
