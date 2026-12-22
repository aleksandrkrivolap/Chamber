import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { analyze } from '../../apps/world-mcp/project.js';
import { render as puzzle, switches } from './twin-switch/scene.js';
import { render as duel, owners } from './beacon-duel/scene.js';

for (const [name, render] of [['twin-switch', puzzle], ['beacon-duel', duel]]) {
  test(name + ' imports as an SDK project without preview or test files', async () => {
    const root = fileURLToPath(new URL('./' + name, import.meta.url));
    const result = await analyze(root, { include: ['world.json'] });
    assert.equal(result.compatible, true, result.reason);
    assert.equal(result.adapter, 'sdk');
    assert.deepEqual(result.files.sort(), ['release.js', 'scene.js', 'world.json']);
  });

  test(name + ' maps pointer input in a wide canvas and ignores spectators', () => {
    const moves = [];
    let pointer;
    const canvas = {
      style: {},
      getContext: () => ({}),
      getBoundingClientRect: () => ({ left: 20, top: 10, width: 600, height: 360 }),
      addEventListener(type, handler) {
        assert.equal(type, 'pointerdown');
        pointer = handler;
      },
    };
    for (const watching of [false, true]) {
      render((x, z) => moves.push([x, z]), { canvas, watching });
      pointer({ clientX: 240, clientY: 140 });
      pointer({ clientX: 30, clientY: 140 });
    }
    assert.deepEqual(moves, [[-8, -5]]);
  });
}

test('Twin Switch requires simultaneous occupancy, not visits', () => {
  const left = [1, -8, -5], right = [2, 8, 5];
  assert.deepEqual(switches([left]), [true, false]);
  assert.deepEqual(switches([left, right]), [true, true]);
  assert.deepEqual(switches([right]), [false, true]);
});

test('Beacon Duel resolves ties and recomputes control after movement', () => {
  const left = [1, -5, 0], right = [2, 5, 0];
  assert.deepEqual(owners([left, right]), [1, 2, null, 1, 2]);
  assert.deepEqual(owners([right, left]), owners([left, right]));
  assert.deepEqual(owners([[1, 0, 0], right]), [1, 2, 1, 1, 2]);
});
