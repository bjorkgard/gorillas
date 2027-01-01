import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import { type BufferAttribute, type InstancedMesh, Matrix4, type Mesh, Texture, Vector3 } from 'three';
import { createRound, damage, fly, GORILLA_HEIGHT, GORILLA_WIDTH, HEIGHT, launch, WIDTH } from '../../sim.ts';
import { Debris, type Piece } from '../debris.ts';
import type { Space } from '../fireworks.ts';
import { Weather } from '../weather.ts';
import { Air } from './air.ts';
import { DustBlast } from './blast.ts';
import { City } from './city.ts';
import { GlowingFireworks } from './fireworks.ts';
import { MatterColor, Rubble } from './rubble.ts';
import type { Heavens } from './sky.ts';
import { Flare } from './sparks.ts';
import { Breeze } from './wind.ts';

const photo = () => ({ value: new Texture() });
const photos = { brick: photo(), brickRelief: photo(), brickFinish: photo(), concrete: photo(), concreteRelief: photo(), concreteFinish: photo(), plaster: photo(), plasterRelief: photo(), plasterFinish: photo() };

// Of all puffs or sparks that were added and not cleared: seconds from the last clear until each ends.
function ends(mesh: { geometry: Mesh['geometry'] }): number[] {
  const { start, motion } = mesh.geometry.attributes as Record<string, BufferAttribute>;
  return Array.from({ length: start.count }, (_, i) => start.getW(i) + motion.getW(i)).filter((end) => end > 0);
}

function places(debris: Debris, pieces: () => Piece[], solid: Uint8Array): Vector3[] {
  debris.add(pieces(), false);
  const matrix = new Matrix4();
  return Array.from({ length: 120 }, () => {
    debris.update(1 / 60, 2, solid);
    debris.mesh.getMatrixAt(0, matrix);
    return new Vector3().setFromMatrixPosition(matrix);
  });
}

test('modern pieces: fly and bounce as those of Old school', () => {
  const solid = new Uint8Array(WIDTH * HEIGHT);
  solid.fill(1, 20 * WIDTH, 20 * WIDTH + WIDTH);
  const pieces = () => [{ position: new Vector3(100, 50, -2), velocity: new Vector3(20, 8, 0), color: new MatterColor('#884422', 'brick'), size: 1 }];
  mock.method(Math, 'random', () => 0.5);
  try {
    assert.deepEqual(places(new Rubble(new Air()), pieces, solid), places(new Debris(), pieces, solid));
  } finally {
    mock.restoreAll();
  }
});

// As many pieces as a hit gorilla gives, high up.
const burst = (matter: 'fur' | 'brick') => Array.from({ length: 160 }, () => (
  { position: new Vector3(50, 90, 0), velocity: new Vector3(5, 5, 0), color: new MatterColor('#222222', matter), size: 1 }));

test('modern pieces: those of a gorilla float as fur and are not solid', () => {
  const air = new Air();
  const rubble = new Rubble(air);
  rubble.add(burst('fur'), false);
  rubble.update(1 / 60, 2, new Uint8Array(WIDTH * HEIGHT));
  assert.equal(ends(air.mesh).length, 160);
  const size = new Matrix4();
  for (let i = 0; i < rubble.mesh.count; i++) {
    rubble.mesh.getMatrixAt(i, size);
    assert.equal(size.getMaxScaleOnAxis(), 0);
  }
});

test('modern pieces: with reduced motion the first hit has a third of the tufts, slower ones, and no trails', () => {
  // Nothing else has been told of reduced motion: the pieces come first in scene.ts.
  const after = (matter: 'fur' | 'brick', reducedMotion: boolean) => {
    const air = new Air();
    const rubble = new Rubble(air);
    rubble.add(burst(matter), reducedMotion);
    for (let frame = 0; frame < 20; frame++) rubble.update(1 / 60, 2, new Uint8Array(WIDTH * HEIGHT));
    const { motion } = (air.mesh as Mesh).geometry.attributes as Record<string, BufferAttribute>;
    const count = ends(air.mesh).length;
    return { count, fastest: Math.max(...Array.from({ length: count }, (_, i) => new Vector3().fromBufferAttribute(motion, i).length())) };
  };
  const [full, reduced] = [after('fur', false), after('fur', true)];
  assert.deepEqual([full.count, reduced.count], [160, 54]);
  assert.ok(reduced.fastest < full.fastest / 2, `${reduced.fastest} and ${full.fastest} m/s`);
  assert.ok(after('brick', false).count > 50);
  assert.equal(after('brick', true).count, 0);
});

function strike(reducedMotion: boolean) {
  const round = createRound(4);
  const flight = fly(round, 0, launch(0, 5, 40));
  const city = new City(round, photos);
  const { blasted, fallen } = damage(round, flight);
  city.remove([...blasted, ...fallen]);
  const [air, flare] = [new Air(), new Flare()];
  const blast = new DustBlast(air, flare);
  assert.equal(flight.hit, 'building');
  blast.hit(flight, 6, blasted, city, reducedMotion);
  const sparks = blast.mesh.children.find((mesh) => mesh !== air.mesh) as Mesh;
  return { blast, flare, air, sparks };
}

test('modern blast: has cleared after 3 seconds, and at once when something else is shown', () => {
  const { blast, flare, air, sparks } = strike(false);
  assert.ok(ends(air.mesh).length > 50 && ends(sparks).length > 10 && flare.intensity > 0);
  assert.ok(Math.max(...ends(air.mesh), ...ends(sparks)) <= 3);
  blast.clear();
  assert.deepEqual([ends(air.mesh), ends(sparks), flare.intensity], [[], [], 0]);
});

test('modern blast: with reduced motion there is less dust, and neither flash nor sparks', () => {
  const { flare, air, sparks } = strike(true);
  assert.deepEqual([ends(sparks), flare.intensity], [[], 0]);
  assert.ok(ends(air.mesh).length > 0 && ends(air.mesh).length < ends(strike(false).air.mesh).length / 2);
  const { traits } = (air.mesh as Mesh).geometry.attributes as Record<string, BufferAttribute>;
  for (let i = 0; i < traits.count; i++) assert.equal(traits.getZ(i), 0, 'no fire');
});

const SPACE: Space = { left: 100, right: 160, low: 60, top: 110, size: 1, feet: { x: 130, y: 56 } };

// The moments in `seconds` at which a flash lights up the scene.
function flashes(reducedMotion: boolean, seconds: number): number[] {
  const flare = new Flare();
  const fireworks = new GlowingFireworks(new Air(), flare);
  fireworks.start(SPACE);
  const times: number[] = [];
  for (let frame = 0; frame < seconds * 60; frame++) {
    const before = flare.intensity;
    fireworks.update(1 / 60, SPACE, reducedMotion);
    if (flare.intensity > before) times.push(frame / 60);
    flare.update(1 / 60);
  }
  return times;
}

test('modern fireworks: never more than three flashes in a second, none with reduced motion', () => {
  const times = flashes(false, 12);
  assert.ok(times.length > 12);
  for (const time of times) assert.ok(times.filter((other) => other >= time && other < time + 1).length <= 3, `from ${time} s`);
  assert.deepEqual(flashes(true, 5), []);
});

test('modern fireworks: open beside the panel and not in front of the winner', () => {
  const fireworks = new GlowingFireworks(new Air(), new Flare());
  fireworks.start(SPACE);
  for (let frame = 0; frame < 1200; frame++) {
    fireworks.update(1 / 60, SPACE, false);
    const { start, motion, traits } = (fireworks.mesh as Mesh).geometry.attributes as Record<string, BufferAttribute>;
    for (let i = 0; i < start.count; i++) {
      if (start.getW(i) < 0) continue;
      assert.ok(start.getX(i) > SPACE.left && start.getX(i) < SPACE.right);
      // Where the sparks of a burst fly, as sparks.ts moves them. Every burst is there for more than 100 frames.
      const [drag, fall] = [traits.getY(i), traits.getZ(i)];
      if (frame % 100 > 0 || fall === 0) continue;
      for (let age = 0; age < motion.getW(i); age += 0.2) {
        const way = (1 - Math.exp(-drag * age)) / drag;
        const [x, y] = [start.getX(i) + motion.getX(i) * way - SPACE.feet.x, start.getY(i) + motion.getY(i) * way - (fall / drag) * (age - way) - SPACE.feet.y];
        assert.ok(Math.abs(x) > GORILLA_WIDTH / 2 || y < 0 || y > GORILLA_HEIGHT, `${x}, ${y} m from the feet of the winner`);
      }
    }
  }
});

test('modern wind: the flag shows direction and strength as that of Old school does', () => {
  const view = { width: 324, bottom: -5, top: 160, middle: 80, distance: 250 };
  const heavens = { drift() {}, inCity: false } as unknown as Heavens;
  // Where the free end of the upper edge is, from the pole.
  const tip = (weather: Weather | Breeze, wind: number) => {
    weather.wind = wind;
    for (let i = 0; i < 90; i++) weather.update(1 / 60, view, false);
    const { geometry } = weather.flag.children[1] as Mesh;
    const { widthSegments } = (geometry as InstancedMesh['geometry'] & { parameters: { widthSegments: number } }).parameters;
    return new Vector3().fromBufferAttribute(geometry.attributes.position, widthSegments);
  };
  for (const wind of [-15, -8, -3, 0, 3, 8, 15]) {
    const [old, modern] = [tip(new Weather(), wind), tip(new Breeze(heavens, new Air()), wind)];
    assert.ok(Math.hypot(old.x - modern.x, old.y - modern.y) < 0.6, `${wind} m/s: ${modern.toArray()}, not ${old.toArray()}`);
  }
});
