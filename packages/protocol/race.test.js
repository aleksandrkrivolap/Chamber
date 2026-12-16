import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Arena} from './arena.js';
import {Game,serverSpec} from './game.js';

const wasm=new WebAssembly.Module(readFileSync(new URL('./arena.wasm',import.meta.url)));
const race={gates:[[-7,5],[7,5]],countdownMs:1000};
const read=(changes={},files={})=>serverSpec({'server.json':JSON.stringify({sdk:3,actions:{},race,...changes}),...files});

test('server race is bounded and excludes alternative reward and physics rules',()=>{
  for(const gates of [[],[[0,0]],[[0,0],[1,1]],[[0,0],[0,10]],[[0,0],['5',0]]])
    assert.throws(()=>read({race:{...race,gates}}));
  assert.throws(()=>read({actions:{win:{give:{wins:1}}}}));
  assert.throws(()=>read({mode:'pulse'}));
  assert.throws(()=>read({}, {'world.json':'{}'}));
});

test('duel binds seats to accounts, ignores forged moves and commits one result on a tie',()=>{
  const commits=[];
  const arena=new Arena(wasm,null,0);
  arena.game=new Game(read(),{load(){},commit(...args){commits.push(args)}});
  arena.release={version:1,manifest:{}};
  const join=identity=>arena.join({send(){}},true,{identity,label:'Racer '+identity[0]});
  const a=join('alpha'),b=join('beta'),tab=join('alpha');
  const ready=(id,seq=1,version=1)=>arena.input(id,JSON.stringify({type:'action',name:'ready',seq,version}),seq*200);
  ready(a);ready(tab);ready(b,1,0);
  assert.equal(arena.race.racers.size,1);
  ready(b);
  assert.equal(arena.race.phase,'countdown');
  const move=JSON.stringify({type:'move',seq:2,x:7,z:5});
  arena.input(a,move,900);
  assert.notEqual(arena.players.get(a).x,7);
  arena.race.step(1200);
  arena.input(tab,move,1300);
  assert.notEqual(arena.players.get(tab).x,7);
  for(const x of [7,-7,7]){
    for(const id of [a,b])arena.race.place(id,x,5);
    arena.race.step(1400+commits.length);
    if(x===-7)assert.equal(arena.race.racers.get(a),1);
  }
  arena.race.step(1500);
  assert.equal(commits.length,1);
  assert.equal(commits[0][0],'player:alpha');
  assert.equal(commits[0][1].inventory.wins,1);
  assert.equal(commits[0][3].raceResult.label,'Racer a');
  assert.equal(arena.race.winnerId,a);
  assert.doesNotMatch(JSON.stringify(arena.race.snapshot(1500)),/alpha|beta/);
  ready(a,9);ready(b,9);
  arena.leave(b);
  assert.equal(arena.race.phase,'waiting');
  assert.equal(arena.race.racers.size,0);
  assert.equal(arena.state.raceResult.round,1);
});
