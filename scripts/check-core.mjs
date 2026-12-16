// Same ordered inputs for the release binary and the exact Worker module.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {core} from '../packages/protocol/node-core.js';
import {Game,serverSpec} from '../packages/protocol/game.js';

const source=readFileSync('examples/gate-rush/server.json','utf8');
const {race,programs:{finish}}=serverSpec({'server.json':source});
assert.equal(execFileSync('target/release/compile-rule',{input:readFileSync('examples/gate-rush/finish.wat'),encoding:'utf8'}).trim(),finish);
const apply={op:'apply',player:{inventory:{key:1}},shared:{},name:'gate',now:1200,
  rule:{cost:{key:1},give:{gem:1},shared:{opens:1},xp:1,limitShared:{opens:1}}};
const finishTest={...apply,program:finish,position:[0,8]};
const motion={op:'motion',runner:true,x:-4.8,z:-92,elapsed:0,dt:.05};
const fixtures=[
  apply,finishTest,{...apply,player:{}},{...apply,shared:{opens:1}},
  {...finishTest,shared:{score:1000000000}},{...finishTest,program:'00'},
  {op:'race',race,rows:[[2,5,0,8],[1,5,0,8]]},
  {op:'race',race,rows:[[2,0,0,8],[1,0,-7,5]]},
  motion,{...motion,x:0,z:-84},
  ...Array.from({length:300},(_,i)=>({...motion,x:0,z:6,elapsed:i/20,target:[4,-21],runner:i%2===0}))
];
const native=execFileSync('target/release/replay',{input:fixtures.map(f=>JSON.stringify(f)).join('\n'),encoding:'utf8'}).trim().split('\n').map(row=>JSON.parse(row));
const wasm=fixtures.map(core);
const rounded=rows=>JSON.parse(JSON.stringify(rows,(_,v)=>typeof v==='number'?Math.round(v*1e9)/1e9:v));
assert.deepEqual(rounded(native),rounded(wasm));
assert.equal(wasm[0].player.inventory.gem,1);
assert.equal(wasm[1].player.inventory.score,10);
assert.equal(wasm[1].shared.score,1);
assert.deepEqual(wasm.slice(2,6),[null,null,null,null]);
assert.equal(wasm[6].winner,2);
assert.deepEqual(wasm[7].rows.map(r=>r[1]),[0,1]);
assert.equal(wasm[8].result,'reset');
assert.equal(wasm[9].result,'finish');

const spec={sdk:4,actions:{gate:apply.rule},programs:{gate:finish}};
serverSpec({'server.json':JSON.stringify(spec)});
let fail=true,commits=0;
const game=new Game(spec,{load:key=>key==='player:a'?structuredClone(apply.player):null,
  commit(){if(fail)throw Error('full disk');commits++}},core);
assert.throws(()=>game.action('a','gate',0,8,1200),/full disk/);
assert.deepEqual(game.snapshot('a').inventory,{key:1});
assert.deepEqual(game.shared,{});
fail=false;
assert.ok(game.action('a','gate',0,8,1200));
assert.equal(game.action('a','gate',0,8,2400),false);
assert.equal(game.snapshot('b').inventory.score,undefined);
assert.equal(game.snapshot('b').shared.score,1);
assert.equal(commits,1);
console.log(wasm.length,'native/Wasm replay cases passed; rollback, single spend and score isolation passed');
