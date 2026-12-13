import { test } from 'node:test';
import assert from 'node:assert/strict';
import { playerEvent, parseRoom, rooms, roomPath } from './index.js';

test('room keys include world and reject unknown locations', () => {
  for (const room of rooms) assert.deepEqual(parseRoom(roomPath('my-world', room)), { world: 'my-world', room });
  assert.equal(parseRoom(roomPath('a/b', 'moon')), null);
  assert.equal(parseRoom(roomPath('default', 'other')), null);
});

test('server assigns identity and whitelists room events', () => {
  const chat = JSON.stringify({ type: 'chat', id: 'admin', text: '  hello  ' });
  assert.deepEqual(playerEvent(chat, 'user'), { type: 'chat', id: 'user', text: 'hello' });
  for (const bad of ['[', 'null', '{"type":"leave"}', '{"type":"position","x":0,"z":1e999}']) {
    assert.equal(playerEvent(bad, 'user'), null);
  }
});
