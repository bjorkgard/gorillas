import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color, Matrix4, Vector3 } from 'three';
import { HEIGHT, WIDTH } from '../sim.ts';
import { Debris } from './debris.ts';

test('debris: a piece does not pass through a wall in a long frame', () => {
  const solid = new Uint8Array(WIDTH * HEIGHT);
  for (let y = 0; y < HEIGHT; y++) solid.fill(1, y * WIDTH + 103, y * WIDTH + 106);
  const debris = new Debris();
  const position = new Vector3(100, 50, -2);
  debris.add([{ position, velocity: new Vector3(20, 0, 0), color: new Color(), size: 1 }], false);
  debris.update(0.25, 2, solid);
  const matrix = new Matrix4();
  debris.mesh.getMatrixAt(0, matrix);
  assert.ok(new Vector3().setFromMatrixPosition(matrix).x < 103);
});
