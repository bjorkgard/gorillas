import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Matrix4, Texture, Vector3 } from 'three';
import { createRound, WIDTH } from '../../sim.ts';
import { DEPTH } from '../city.ts';
import { City } from './city.ts';

const photo = () => ({ value: new Texture() });
const photos = { brick: photo(), brickRelief: photo(), brickFinish: photo(), concrete: photo(), concreteRelief: photo(), concreteFinish: photo(), plaster: photo(), plasterRelief: photo(), plasterFinish: photo() };
const ROUNDS = [1, 2, 3, 4, 5].map(createRound);

// The cells drawn, each with the middle and the size of its box.
function drawn(city: City): Map<number, { middle: Vector3; size: Vector3 }> {
  const cells = new Map<number, { middle: Vector3; size: Vector3 }>();
  const matrix = new Matrix4();
  for (let i = 0; i < city.cells.count; i++) {
    city.cells.getMatrixAt(i, matrix);
    const middle = new Vector3().setFromMatrixPosition(matrix);
    const size = new Vector3().setFromMatrixScale(matrix);
    if (size.x === 0) continue;
    const cell = Math.floor(middle.y) * WIDTH + Math.floor(middle.x);
    assert.ok(!cells.has(cell), `cell ${cell} is drawn once`);
    cells.set(cell, { middle, size });
  }
  return cells;
}

test('modern city: draws exactly the solid cells, each in its own place with its front at z = 0', () => {
  for (const round of ROUNDS) {
    const cells = drawn(new City(round, photos));
    assert.equal(cells.size, round.solid.reduce((sum, cell) => sum + cell, 0));
    for (const [cell, { middle, size }] of cells) {
      assert.equal(round.solid[cell], 1);
      assert.deepEqual(middle.toArray(), [(cell % WIDTH) + 0.5, Math.floor(cell / WIDTH) + 0.5, -DEPTH / 2]);
      assert.deepEqual(size.toArray(), [1, 1, 1]);
    }
  }
});

test('modern city: a removed cell disappears, the others stay', () => {
  const [round] = ROUNDS;
  const city = new City(round, photos);
  const before = drawn(city);
  const { x, height } = round.buildings[2];
  const removed = [0, 1, 2].map((i) => (height - 1 - i) * WIDTH + x + 4);
  city.remove(removed);
  const after = drawn(city);
  assert.equal(after.size, before.size - removed.length);
  for (const cell of removed) {
    assert.ok(!after.has(cell));
    assert.equal(city.solid[cell], 0);
  }
  assert.equal(round.solid[removed[0]], 1, 'the round is not changed');
});

test('modern city: pieces have dull colours', () => {
  for (const round of ROUNDS) {
    const city = new City(round, photos);
    for (let cell = 0; cell < round.solid.length; cell++) {
      if (!round.solid[cell]) continue;
      const { r, g, b } = city.colorOf(cell);
      for (const part of [r, g, b]) assert.ok(part > 0 && part < 0.7, 'neither black nor white');
    }
  }
});

test('modern city: a piece of window has another colour than a piece of the wall beside it', () => {
  const [round] = ROUNDS;
  const city = new City(round, photos);
  const { x, height } = round.buildings[1];
  // In its last storey: two windows and the wall between them.
  const [first, wall, second] = [3, 5, 7].map((column) => city.colorOf((height - 4) * WIDTH + x + column).getHexString());
  assert.equal(first, second);
  assert.notEqual(first, wall);
});
