import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { WebSocket } from 'ws';
import { attachRooms } from './rooms.mjs';
import { roomPath } from '@gnt/protocol';

test('room membership, presence, scoped chat and disconnect', {timeout: 8000}, async t => {
  const key = process.env.STUDIO_TEST_KEY || '0'.repeat(64);
  let url = process.env.TEST_SERVER;
  if (!url) {
    const server = createServer();
    const close = attachRooms(server, 'default', async () => ({grant:{role:'player',expires:Date.now()+10000}}));
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(() => { close(); server.close(); });
    url = 'ws://127.0.0.1:' + server.address().port;
  }
  const read = async socket => JSON.parse((await once(socket, 'message'))[0]);
  async function join(room) {
    const ws = new WebSocket(url + roomPath('default', room), ['gnt.studio.v1', 'key.'+key]);
    t.after(() => ws.terminate());
    const welcome = await read(ws);
    assert.equal(welcome.type, 'welcome');
    return { ws, id: welcome.id };
  }
  const a = await join('meadow');
  const other = await join('moon');
  const leaked = [];
  other.ws.on('message', raw => leaked.push(raw.toString()));
  const joined = read(a.ws);
  const b = await join('meadow');
  assert.deepEqual(await joined, { type: 'join', id: b.id });
  for (const event of [{type:'position', x:1, z:4}, {type:'chat', text:'hi'}]) {
    const received = read(a.ws);
    b.ws.send(JSON.stringify(event));
    assert.deepEqual(await received, { ...event, id:b.id });
  }
  const left = read(a.ws);
  b.ws.close();
  assert.deepEqual(await left, { type:'leave', id:b.id });
  assert.deepEqual(leaked, []);
});
