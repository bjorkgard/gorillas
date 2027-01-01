import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Box3, type BufferGeometry, Texture, Vector3 } from 'three';
import { HALF_WIDTH, LANDMARKS_HEIGHT, LANDMARKS_WIDTH, TOWERS_HEIGHT } from '../skyline.ts';
import { FurryGorilla } from './gorilla.ts';
import { addHouses, addTrees } from './houses.ts';
import { addLandmarks } from './landmarks.ts';
import { Masonry } from './masonry.ts';
import { HarbourSkyline } from './skyline.ts';
import { Water } from './water.ts';

function build(add: (stones: Masonry) => void): BufferGeometry {
  const stones = new Masonry();
  add(stones);
  return stones.build();
}

// The space that everything between two places takes.
function sizeOf({ attributes: { position } }: BufferGeometry, from = -Infinity, to = Infinity): Box3 {
  const box = new Box3();
  const point = new Vector3();
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i);
    if (point.x > from && point.x < to) box.expandByPoint(point);
  }
  return box;
}

// Camera, path of sun and moon and menu were laid out for these sizes, which are those of Old school.
const OLD_SIZES = {
  'One World Trade Center': { x: -78, width: 30, height: 152.5 },
  'Empire State Building': { x: 0, width: 46, height: 152 },
  'Chrysler Building': { x: 76, width: 36, height: 152 },
};

test('modern skyline: each landmark is as large and stands where it does in Old school', () => {
  const landmarks = build(addLandmarks);
  for (const [name, { x, width, height }] of Object.entries(OLD_SIZES)) {
    const { min, max } = sizeOf(landmarks, x - 38, x + 38);
    assert.ok(Math.abs((min.x + max.x) / 2 - x) < 0.1, `${name} is in its place`);
    assert.ok(Math.abs(max.x - min.x - width) < 0.1, `${name} is ${max.x - min.x} m wide`);
    assert.equal(min.y, 0);
    assert.ok(Math.abs(max.y - height) < 0.1, `${name} is ${max.y} m high`);
  }
});

test('modern skyline: landmarks fit into their space, and houses are as wide and no higher than they may be', () => {
  const landmarks = sizeOf(build(addLandmarks));
  assert.ok(Math.max(-landmarks.min.x, landmarks.max.x) <= LANDMARKS_WIDTH / 2);
  assert.ok(landmarks.max.y <= LANDMARKS_HEIGHT);
  const houses = sizeOf(build(addHouses));
  assert.ok(houses.max.y <= TOWERS_HEIGHT, `${houses.max.y} m`);
  assert.ok(houses.min.x <= -HALF_WIDTH && houses.max.x >= HALF_WIDTH, `from ${houses.min.x} to ${houses.max.x} m`);
});

test('modern skyline: always the same city, without broken numbers', () => {
  for (const add of [addHouses, addLandmarks, addTrees]) {
    const [first, second] = [build(add), build(add)];
    for (const [name, { array }] of Object.entries(first.attributes)) {
      assert.deepEqual(array, second.attributes[name].array, name);
      assert.ok(array.every(Number.isFinite), name);
    }
  }
});

test('modern skyline: the water moves, and stands still with reduced motion', () => {
  const photo = () => ({ value: new Texture() });
  const skyline = new HarbourSkyline(new FurryGorilla(0), {
    brick: photo(), brickRelief: photo(), brickFinish: photo(), concrete: photo(), concreteRelief: photo(), concreteFinish: photo(),
    plaster: photo(), plasterRelief: photo(), plasterFinish: photo(),
  });
  const water = skyline.children.find((part) => part instanceof Water)!;
  skyline.update(0.5, false);
  skyline.update(0.5, false);
  assert.equal(water.time, 1);
  skyline.update(0.5, true);
  assert.equal(water.time, 1);
});
