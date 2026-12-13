import {test} from 'node:test';
import assert from 'node:assert/strict';
import {obstacle, stepPlayer} from './studio.js';

test('studio movement honors travel time, not client coordinates', () => {
  const player = { x:0, z:0, target:{x:3,z:4} };
  stepPlayer(player,'moon',1,0.05);
  assert.equal(Math.hypot(player.x,player.z).toFixed(2),'0.45');
  for (let i=0;i<16;i++) stepPlayer(player,'moon',1,0.05);
  assert.deepEqual(player,{x:3,z:4,target:null});
});

test('Runner uses server time for obstacle collisions and finish', () => {
  assert.equal(stepPlayer(obstacle(2,10),'runner',10,0.05),'reset');
  const player = {x:9,z:-81,target:{x:9,z:-86}};
  assert.equal(stepPlayer(player,'runner',10,0.05),'finish');
});
