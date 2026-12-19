import { test } from 'node:test';
import assert from 'node:assert/strict';
import { acceptMessage, authenticate, can, canCloneWorld, visibleState } from './access.js';

test('unknown roles and actions fail closed, only owners edit and publish', () => {
  for (const role of [null, 'constructor','host','viewer','admin','agent','player','owner']) {
    for (const op of ['edit','publish','set_cloning']) assert.equal(can(role,op),role==='owner');
    assert.equal(can(role,'invite'),['owner','admin'].includes(role));
    assert.equal(can(role,'play'),['owner','admin','player','agent'].includes(role));
    assert.equal(can(role,'view'),['owner','admin','player','viewer'].includes(role));
    assert.equal(can(role,'terminal'),false);
  }
});

test('cloning an admitted world requires owner permission, except for owner copies', () => {
  for (const role of [undefined, 'host', 'viewer', 'agent', 'player', 'admin', 'owner']) {
    assert.equal(canCloneWorld(role, true), ['owner', 'admin', 'player'].includes(role));
    for (const policy of [false, undefined, null, 'true', 'false', 1])
      assert.equal(canCloneWorld(role, policy), role === 'owner');
  }
});

test('missing or malformed grant lists never grant authority', async () => {
  for (const raw of ['',undefined,'{','{}','[null,42,{}]'])
    assert.equal(await authenticate(raw,'default','Bearer '+'a'.repeat(64)),null);
});

test('only public roster fields leave the editor', () => {
  const state = {agents:[{id:'1',name:'A',position_x:1,position_y:2,position_z:3,
    profile:{},memory:'private'}],files:[{}],calls:[{}],messages:[{}]};
  for (const role of ['viewer','admin','player'])
    assert.deepEqual(visibleState(role,state),{ok:true,agents:[{id:'1',name:'A',position_x:1,position_y:2,position_z:3}]});
  assert.equal(visibleState('owner',state),state);
});

test('socket budget resets but the grant expires',()=>{
  const peer={expires:5000};
  for(let i=0;i<30;i++) assert.ok(acceptMessage(peer,100));
  assert.equal(acceptMessage(peer,101),false);
  assert.ok(acceptMessage(peer,1100));
  assert.equal(acceptMessage(peer,5000),false);
});
