import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Gorilla } from './gorilla.ts';

test('gorilla: a new round starts with arms down', () => {
  const gorilla = new Gorilla(0);
  const arms = () => gorilla.children[0].children.filter(({ type }) => type === 'Group').map(({ rotation }) => rotation.z);
  gorilla.winning = true;
  gorilla.update(1, true);
  assert.ok(arms().every((angle) => Math.abs(angle) > 1), 'raised');
  gorilla.reset();
  assert.deepEqual(arms(), [0, 0]);
  gorilla.update(0.01);
  assert.deepEqual(arms(), [0, 0]);
});
