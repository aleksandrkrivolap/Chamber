import test from 'node:test';
import assert from 'node:assert/strict';
import {serverSpec} from './game.js';
import {motionStep} from './motion.js';

const files=(movement,server={})=>({
  'server.json':JSON.stringify({sdk:5,actions:{},...server}),
  'world.json':'{"sdk":2}',
  'server/physics.json':JSON.stringify(movement)
});
const jetpack={thrust:20,maxRiseSpeed:7,maxHeight:24,fuelSeconds:15,rechargeSeconds:30};

test('movement requires a compatible character host and cannot change old projects implicitly',()=>{
  assert.deepEqual(serverSpec(files({jetpack},{mode:'pulse'})).movement,{jetpack});
  for(const server of [{sdk:3},{mode:'orbit'}])assert.throws(()=>serverSpec(files({jetpack},server)));
  const f=files({jetpack});
  delete f['world.json'];
  assert.throws(()=>serverSpec(f));
  delete f['server/physics.json'];
  assert.deepEqual(serverSpec(f),{sdk:5,actions:{}});
  assert.throws(()=>serverSpec({'server/physics.json':'{}'}));
});

test('invalid physics, opcodes, depth, aggregate evaluation budget fail at validation',()=>{
  const tree=n=>n?['add',tree(n-1),tree(n-1)]:1;
  for(const m of [{},{jetpack:{...jetpack,fuelSeconds:0}},{jetpack:{...jetpack,unknown:1}},
    {airAcceleration:81},{program:{r8:1}},{program:{ay:['add',1]}},{program:{ay:['constructor',2]}},
    {program:{ax:tree(5),az:tree(5)}},{program:{ay:Array.from({length:11}).reduce(x=>['abs',x],0)}}])
    assert.throws(()=>serverSpec(files(m)));
});

test('per-player state updates simultaneously and acceleration is bounded',()=>{
  const {movement}=serverSpec(files({program:{
    r0:['add','r0','dt'],r1:'r0',ax:['mul',100,100],ay:['if','thrust','r0',-99]
  }}));
  const state={};
  assert.deepEqual(motionStep(movement,{},state),{ax:80,ay:-80,az:0});
  assert.deepEqual(state,{r0:1/60,r1:0});
  assert.equal(motionStep(movement,{thrust:true},state).ay,1/60);
  assert.equal(motionStep(movement,{thrust:true},{}).ay,0);
});
