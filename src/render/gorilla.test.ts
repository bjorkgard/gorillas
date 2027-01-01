import assert from 'node:assert/strict';
import { test } from 'node:test';
import { InstancedMesh, Mesh, Vector3 } from 'three';
import { GORILLA_HEIGHT, GORILLA_WIDTH } from '../sim.ts';
import { edge, Gorilla } from './gorilla.ts';
import { furAt, FurryGorilla } from './modern/gorilla.ts';

for (const [name, create] of [['old', () => new Gorilla(0)], ['modern', () => new FurryGorilla(0)]] as const) {
  test(`gorilla, ${name}: a new round starts with arms down`, () => {
    const gorilla = create();
    const arms = () => gorilla.children[0].children.filter(({ type }) => type === 'Group').map(({ rotation }) => rotation.z);
    assert.equal(arms().length, 2);
    gorilla.winning = true;
    gorilla.update(1, true);
    assert.ok(arms().every((angle) => Math.abs(angle) > 1), 'raised');
    gorilla.reset();
    assert.deepEqual(arms(), [0, 0]);
    gorilla.update(0.01);
    assert.deepEqual(arms(), [0, 0]);
  });
}

// What a gorilla with its arms down covers from the front, in squares of 5 cm. Fur counts as far as most of it reaches.
function outline(gorilla: Gorilla) {
  const size = 0.05;
  const columns = (GORILLA_WIDTH + 2) / size;
  const covered = new Uint8Array(columns * ((GORILLA_HEIGHT + 2) / size));
  const [low, high] = [new Vector3(Infinity, Infinity, Infinity), new Vector3(-Infinity, -Infinity, -Infinity)];
  gorilla.updateMatrixWorld();
  gorilla.traverse((part) => {
    if (!(part instanceof Mesh) || part.material === edge) return;
    const { position } = part.geometry.attributes;
    const index = part.geometry.index!;
    const points = Array.from({ length: position.count }, (_, i) => (
      part instanceof InstancedMesh ? furAt(part.geometry, i, 0.75) : new Vector3().fromBufferAttribute(position, i)
    ).applyMatrix4(part.matrixWorld));
    for (const point of points) {
      low.min(point);
      high.max(point);
    }
    for (let i = 0; i < index.count; i += 3) {
      const [a, b, c] = [0, 1, 2].map((corner) => points[index.getX(i + corner)]);
      const area = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y);
      if (area === 0) continue;
      const cells = (from: number, to: number, start: number) => [Math.ceil((from - start) / size - 0.5), Math.floor((to - start) / size - 0.5)];
      const [left, right] = cells(Math.min(a.x, b.x, c.x), Math.max(a.x, b.x, c.x), -GORILLA_WIDTH / 2 - 1);
      const [bottom, top] = cells(Math.min(a.y, b.y, c.y), Math.max(a.y, b.y, c.y), -1);
      for (let row = bottom; row <= top; row++) {
        for (let column = left; column <= right; column++) {
          const [x, y] = [(column + 0.5) * size - GORILLA_WIDTH / 2 - 1, (row + 0.5) * size - 1];
          const u = ((b.x - x) * (c.y - y) - (c.x - x) * (b.y - y)) / area;
          const v = ((c.x - x) * (a.y - y) - (a.x - x) * (c.y - y)) / area;
          if (u >= 0 && v >= 0 && u + v <= 1) covered[row * columns + column] = 1;
        }
      }
    }
  });
  // The share of the box that stones hit, which begins 1 m from the left and from the bottom.
  const margin = 1 / size;
  let inBox = 0;
  for (let row = margin; row < margin + GORILLA_HEIGHT / size; row++) {
    for (let column = margin; column < margin + GORILLA_WIDTH / size; column++) inBox += covered[row * columns + column];
  }
  const share = (inBox * size ** 2) / GORILLA_WIDTH / GORILLA_HEIGHT;
  return { low, high, share };
}

test('gorilla, modern: fills the box that stones hit as well as the one of boxes does', () => {
  const { low, high, share } = outline(new FurryGorilla(0));
  for (const [side, place, wanted] of [
    ['left', low.x, -GORILLA_WIDTH / 2], ['right', high.x, GORILLA_WIDTH / 2], ['feet', low.y, 0], ['head', high.y, GORILLA_HEIGHT],
  ] as const) assert.ok(Math.abs(place - wanted) <= 0.3, `${side}: ${place.toFixed(2)} m, not ${wanted}`);
  // The plane in which stones fly, so that none is seen to pass before it. The face of the one of boxes is at 0.4.
  assert.ok(Math.abs(high.z) < 0.8, `front at ${high.z.toFixed(2)} m`);
  const old = outline(new Gorilla(0)).share;
  assert.ok(share >= old, `covers ${(share * 100).toFixed(1)} %, the one of boxes ${(old * 100).toFixed(1)} %`);
});
