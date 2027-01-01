import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  type Building, type Flight, type Player, type Round,
  createRound, damage, fly, HEIGHT, launch, random, release, step, WIDTH,
} from './sim.ts';

const PLAYERS = [0, 1] as const;

// Gorillas on buildings 1 and 6, flag on 4. Widths are even and odd on purpose.
function testRound(wind = 0, height = 60): Round {
  const buildings: Building[] = [];
  let x = 0;
  for (const width of [36, 30, 35, 36, 36, 36, 31, 36, 24, 20]) {
    buildings.push({ x, width, height });
    x += width;
  }
  const solid = new Uint8Array(WIDTH * HEIGHT).fill(1, 0, WIDTH * height);
  const on = (i: number) => ({ x: buildings[i].x + buildings[i].width / 2, y: height });
  return { solid, buildings, gorillas: [on(1), on(6)], flag: on(4), wind };
}

function clear(round: Round, x0: number, x1: number, y0: number, y1: number): void {
  for (let y = y0; y < y1; y++) round.solid.fill(0, y * WIDTH + x0, y * WIDTH + x1);
}

function impact(x: number, y: number, speed = 0): Flight {
  return { hit: 'building', x, y, vx: speed * 0.6, vy: speed * -0.8, steps: 1 };
}

const shoot = (round: Round, player: Player, angle: number, speed: number) =>
  fly(round, player, launch(player, angle, speed));

// Written differently from the flood fill in sim.ts: sweeps until nothing changes.
function loose(round: Round): number[] {
  const held = new Set<number>();
  for (const b of round.buildings) {
    for (let before = -1; before !== held.size;) {
      before = held.size;
      for (let y = 0; y < HEIGHT; y++) {
        for (let x = b.x; x < b.x + b.width; x++) {
          const c = y * WIDTH + x;
          if (!round.solid[c] || held.has(c)) continue;
          if (y === 0 || held.has(c - WIDTH) || held.has(c + WIDTH) ||
            (x > b.x && held.has(c - 1)) || (x < b.x + b.width - 1 && held.has(c + 1))) held.add(c);
        }
      }
    }
  }
  return [...round.solid.keys()].filter((c) => round.solid[c] && !held.has(c));
}

test('city: widths, heights and grid follow the rules', () => {
  const widths = new Set<number>();
  const heights = new Set<number>();
  for (let seed = 0; seed < 1000; seed++) {
    const { buildings, solid } = createRound(seed);
    let x = 0;
    for (const b of buildings) {
      assert.equal(b.x, x);
      assert.ok(Number.isInteger(b.width) && b.width >= 20 && b.width <= 36, `seed ${seed}: width ${b.width}`);
      assert.ok(Number.isInteger(b.height) && b.height >= 30 && b.height <= 110, `seed ${seed}: height ${b.height}`);
      widths.add(b.width);
      heights.add(b.height);
      for (let c = b.x; c < b.x + b.width; c++) {
        for (let y = 0; y < HEIGHT; y++) assert.equal(solid[y * WIDTH + c], y < b.height ? 1 : 0);
      }
      x += b.width;
    }
    assert.equal(x, 320);
  }
  assert.equal(widths.size, 17);
  assert.equal(heights.size, 81);
});

test('city: gorillas stand nearest their random points, the flag nearest the middle', () => {
  for (let seed = 0; seed < 1000; seed++) {
    const round = createRound(seed);
    const next = random(seed);
    const left = 320 * (0.14 + 0.12 * next());
    const right = 320 - 320 * (0.14 + 0.12 * next());
    const spots: [{ x: number; y: number }, number][] =
      [[round.gorillas[0], left], [round.gorillas[1], right], [round.flag, 160]];
    for (const [item, point] of spots) {
      const own = round.buildings.find((b) => b.x + b.width / 2 === item.x);
      assert.ok(own, `seed ${seed}: not centred on a roof`);
      assert.equal(item.y, own.height);
      for (const b of round.buildings) {
        assert.ok(Math.abs(item.x - point) <= Math.abs(b.x + b.width / 2 - point), `seed ${seed}: a nearer roof exists`);
      }
    }
  }
});

test('city: wind is uniform from -15 to 15', () => {
  const winds = Array.from({ length: 1000 }, (_, seed) => createRound(seed).wind);
  assert.ok(winds.every((w) => w >= -15 && w < 15));
  for (let from = -15; from < 15; from += 5) {
    const share = winds.filter((w) => w >= from && w < from + 5).length;
    assert.ok(share > 120 && share < 215, `${share} of 1000 in ${from} to ${from + 5}`);
  }
});

test('city: same seed, same round; next seed, another round; a copy is independent', () => {
  for (let seed = 0; seed < 100; seed++) {
    assert.deepEqual(createRound(seed), createRound(seed));
    assert.notDeepEqual(createRound(seed).buildings, createRound(seed + 1).buildings);
  }
  const round = createRound(1);
  const copy = structuredClone(round);
  damage(copy, impact(copy.gorillas[0].x, copy.gorillas[0].y - 1, 100));
  assert.deepEqual(round, createRound(1));
  assert.notDeepEqual(copy, round);
});

test('throw: starts 1 m above the thrower, moves velocity first in steps of 1/240 s', () => {
  const round = testRound(-12);
  for (const player of PLAYERS) {
    const stone = release(round, player, { vx: 20, vy: 30 });
    const { x, y } = round.gorillas[player];
    assert.deepEqual(stone, { x, y: y + 11, vx: 20, vy: 30 });
    const n = 480;
    for (let i = 0; i < n; i++) step(stone, round.wind);
    const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);
    near(stone.vx, 20 - 0.15 * 12 * 2);
    near(stone.vy, 30 - 9.81 * 2);
    near(stone.x, x + 40 - (0.15 * 12 * n * (n + 1)) / 2 / 240 / 240);
    near(stone.y, y + 11 + 60 - (9.81 * n * (n + 1)) / 2 / 240 / 240);
  }
});

test('throw: replaying the steps ends at the reported impact', () => {
  const round = createRound(3);
  const velocity = launch(0, 60, 45);
  const { hit, steps, ...end } = fly(round, 0, velocity);
  const stone = release(round, 0, velocity);
  for (let i = 0; i < steps; i++) step(stone, round.wind);
  assert.deepEqual(stone, end);
});

test('throw: without wind the landing point matches the textbook range', () => {
  const round = testRound();
  round.solid.fill(0);
  for (const player of PLAYERS) {
    for (const [angle, speed] of [[0, 30], [20, 30], [45, 30], [60, 35], [80, 60]]) {
      const a = (angle * Math.PI) / 180;
      const up = speed * Math.sin(a);
      const range = ((speed * Math.cos(a)) / 9.81) * (up + Math.sqrt(up * up + 2 * 9.81 * 71));
      const end = shoot(round, player, angle, speed);
      assert.equal(end.hit, 'ground');
      const travelled = (end.x - round.gorillas[player].x) * (player === 0 ? 1 : -1);
      assert.ok(Math.abs(travelled - range) < 0.5, `${angle} at ${speed}: ${travelled}, expected ${range}`);
    }
  }
});

test('throw: wind moves the landing point its own way for both players', () => {
  for (const player of PLAYERS) {
    const [west, calm, east] = [-10, 0, 10].map((wind) => {
      const round = testRound(wind);
      round.solid.fill(0);
      return shoot(round, player, 60, 40);
    });
    assert.ok(west.x < calm.x - 10 && east.x > calm.x + 10, `player ${player}: ${west.x}, ${calm.x}, ${east.x}`);
  }
});

test('throw: a weak throw straight up is a self-hit', () => {
  for (const wind of [-15, 0, 15]) {
    for (const player of PLAYERS) {
      for (const speed of [1, 5]) assert.equal(shoot(testRound(wind), player, 90, speed).hit, player);
    }
  }
});

test('throw: a hit on the opponent is reported, buildings in the way stop it', () => {
  const round = testRound();
  for (const player of PLAYERS) {
    const other = round.gorillas[1 - player];
    const aimed = Array.from({ length: 100 }, (_, i) => shoot(round, player, 45, i + 1));
    const hit = aimed.find((end) => end.hit === 1 - player);
    assert.ok(hit);
    assert.ok(Math.abs(hit.x - other.x) <= 4 && hit.y >= other.y && hit.y <= other.y + 10);
    const short = shoot(round, player, 45, 20);
    assert.equal(short.hit, 'building');
    assert.equal(round.solid[Math.floor(short.y) * WIDTH + Math.floor(short.x)], 1);
  }
});

test('throw: the fastest stone does not pass through a one-cell wall from the side', () => {
  for (let wall = 120; wall < 230; wall++) {
    const round = testRound(15);
    round.solid.fill(0);
    for (let y = 0; y < HEIGHT; y++) round.solid[y * WIDTH + wall] = 1;
    const end = shoot(round, 0, 0, 100);
    assert.equal(end.hit, 'building', `wall at ${wall}`);
    assert.equal(Math.floor(end.x), wall);
  }
});

test('throw: the fastest stone does not pass through a one-cell floor from above', () => {
  for (let floor = 0; floor < 55; floor++) {
    const round = testRound(5);
    round.solid.fill(0);
    round.solid.fill(1, floor * WIDTH, (floor + 1) * WIDTH);
    const end = shoot(round, 0, 90, 100);
    assert.ok(end.vy < -100);
    assert.equal(end.hit, 'building', `floor at ${floor}`);
    assert.equal(Math.floor(end.y), floor);
  }
});

test('throw: a stone going up does not pass through the top row', () => {
  const round = testRound();
  round.solid.fill(0);
  round.solid.fill(1, (HEIGHT - 1) * WIDTH);
  const end = shoot(round, 0, 90, 100);
  assert.equal(end.hit, 'building');
  assert.equal(Math.floor(end.y), HEIGHT - 1);
});

test('throw: a gorilla is hit from its feet to 10 m above them, not beyond', () => {
  for (const player of PLAYERS) {
    const round = testRound();
    round.solid.fill(0);
    const velocity = launch(player, Math.atan2(10, 40) * (180 / Math.PI), Math.hypot(10, 40));
    // The highest point of the throw: the stone passes there almost level.
    const apex = release(round, player, velocity);
    while (apex.vy > 0) step(apex, round.wind);
    const target = round.gorillas[1 - player];
    target.x = apex.x;
    for (const [above, hit] of [[9.5, true], [10.5, false], [0.5, true], [-0.5, false]] as const) {
      target.y = apex.y - above;
      assert.equal(fly(round, player, velocity).hit === 1 - player, hit, `${above} m above the feet`);
    }
  }
});

test('throw: both sides and the ground end a throw', () => {
  const right = shoot(testRound(), 0, 45, 100);
  assert.equal(right.hit, 'outside');
  assert.ok(right.x > 370 && right.x < 371, `${right.x}`);
  const left = shoot(testRound(), 1, 45, 100);
  assert.equal(left.hit, 'outside');
  assert.ok(left.x < -50 && left.x > -51, `${left.x}`);
  const round = testRound();
  round.solid.fill(0);
  const ground = shoot(round, 0, 45, 30);
  assert.equal(ground.hit, 'ground');
  assert.ok(ground.y < 0 && ground.y > -1, `${ground.y}`);
});

test('throw: mirrored throws in a mirrored city give mirrored results', () => {
  const seen = new Set<unknown>();
  for (let seed = 0; seed < 20; seed++) {
    const round = createRound(seed);
    const [left, right] = round.gorillas;
    const mirrored: Round = {
      ...structuredClone(round),
      solid: round.solid.map((_, c) => round.solid[c - (c % WIDTH) + WIDTH - 1 - (c % WIDTH)]),
      gorillas: [{ x: 320 - right.x, y: right.y }, { x: 320 - left.x, y: left.y }],
      wind: -round.wind,
    };
    for (let angle = 1; angle < 90; angle += 8) {
      for (let speed = 5; speed <= 100; speed += 5) {
        const a = shoot(round, 0, angle, speed);
        const b = shoot(mirrored, 1, angle, speed);
        seen.add(a.hit);
        assert.equal(b.hit, typeof a.hit === 'number' ? 1 - a.hit : a.hit);
        assert.equal(b.steps, a.steps);
        assert.ok(Math.abs(320 - b.x - a.x) < 1e-6 && Math.abs(b.y - a.y) < 1e-6);
      }
    }
  }
  assert.ok(seen.has(0) && seen.has(1) && seen.has('building') && seen.has('outside'));
});

test('hit: exactly the cells inside the radius go, and no others except fallen ones', () => {
  const next = random(7);
  for (let i = 0; i < 300; i++) {
    const round = createRound(i);
    const before = round.solid.slice();
    // Every fourth impact is beyond the fastest throw, every fifth at the very edge of the world.
    const speed = i % 4 ? next() * 100 : 130;
    const x = i % 5 ? next() * 320 : i % 2 ? 0.2 : 319.8;
    const y = next() * 110;
    const radius = speed > 100 ? 7 : 4 + 0.03 * speed;
    const { blasted, fallen } = damage(round, impact(x, y, speed));
    const inside: number[] = [];
    before.forEach((v, c) => {
      const dx = (c % WIDTH) + 0.5 - x;
      const dy = Math.floor(c / WIDTH) + 0.5 - y;
      if (v && dx * dx + dy * dy <= radius * radius) inside.push(c);
    });
    assert.deepEqual(blasted.toSorted((a, b) => a - b), inside);
    for (const c of [...blasted, ...fallen]) {
      assert.equal(before[c], 1);
      before[c] = 0; // also proves that no cell is reported twice
    }
    assert.deepEqual(round.solid, before);
  }
});

test('hit: a tower cut clean through falls although its neighbours stand', () => {
  const round = testRound();
  const tower = round.buildings[3];
  clear(round, tower.x, tower.x + tower.width, 30, 31);
  round.solid.fill(1, 30 * WIDTH + tower.x + 16, 30 * WIDTH + tower.x + 20);
  assert.deepEqual(loose(round), []);
  const { fallen } = damage(round, impact(tower.x + 18, 30.5));
  assert.ok(fallen.length > 900);
  for (let y = 31; y < 60; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const inTower = x >= tower.x && x < tower.x + tower.width;
      assert.equal(round.solid[y * WIDTH + x], inTower ? 0 : 1, `cell ${x},${y}`);
    }
  }
});

test('hit: cells that touch only at a corner do not hold each other', () => {
  const round = testRound();
  const { x } = round.buildings[3];
  clear(round, x, x + 36, 20, 60);
  round.solid[20 * WIDTH + x + 10] = 1;
  const corner = 21 * WIDTH + x + 11;
  round.solid[corner] = 1;
  assert.deepEqual(damage(round, impact(10, 50)).fallen, [corner]);
});

test('hit: after 200 random throws no cell hangs and nobody floats', () => {
  const round = createRound(19); // a city in which both gorillas lose their footing
  const roofs = round.gorillas.map(({ y }) => y);
  const next = random(99);
  let falls = 0;
  for (let i = 0; i < 200; i++) {
    const end = shoot(round, i % 2 ? 1 : 0, next() * 90, 1 + next() * 99);
    if (damage(round, end).fallen.length) falls++;
    assert.deepEqual(loose(round), [], `after throw ${i}`);
    for (const { x, y } of round.gorillas) {
      const under = round.solid.subarray((y - 1) * WIDTH + Math.floor(x - 4), (y - 1) * WIDTH + Math.ceil(x + 4));
      assert.ok(y === 0 || under.includes(1), `floating after throw ${i}`);
    }
  }
  assert.ok(falls > 0);
  assert.ok(round.gorillas.every(({ y }, i) => y < roofs[i]));
});

test('hit: exactly the cells without support fall, in real cities', () => {
  const next = random(11);
  let falls = 0;
  for (let seed = 0; seed < 10; seed++) {
    const round = createRound(seed);
    for (let i = 0; i < 60; i++) {
      const solid = [...round.solid.keys()].filter((c) => round.solid[c]);
      const cell = solid[Math.floor(next() * solid.length)];
      const expected = structuredClone(round);
      const { blasted, fallen } = damage(round, impact(cell % WIDTH, Math.floor(cell / WIDTH), next() * 100));
      for (const c of blasted) expected.solid[c] = 0;
      assert.deepEqual(fallen.toSorted((a, b) => a - b), loose(expected), `seed ${seed}, hit ${i}`);
      falls += fallen.length;
    }
  }
  assert.ok(falls > 0);
});

test('hit: only a building hit damages buildings', () => {
  const round = testRound();
  const before = structuredClone(round);
  for (const hit of [0, 1, 'ground', 'outside'] as const) {
    assert.deepEqual(damage(round, { ...impact(51, 58, 50), hit }), { blasted: [], fallen: [] });
  }
  assert.deepEqual(round, before);
});

test('hit: one solid cell under the feet keeps a gorilla', () => {
  for (const player of PLAYERS) {
    const { x } = testRound().gorillas[player];
    const first = Math.floor(x - 4);
    const end = Math.ceil(x + 4);
    for (let cell = first; cell < end; cell++) {
      const round = testRound();
      clear(round, first, end, 59, 60);
      round.solid[59 * WIDTH + cell] = 1;
      damage(round, impact(150, 30));
      assert.equal(round.gorillas[player].y, 60, `cell ${cell}`);
    }
  }
});

test('hit: without support a gorilla drops to the highest solid cell, or to the ground', () => {
  for (const player of PLAYERS) {
    const round = testRound();
    const { x } = round.gorillas[player];
    const first = Math.floor(x - 4);
    const end = Math.ceil(x + 4);
    clear(round, first, end, 40, 60);
    round.solid.fill(1, 40 * WIDTH + end - 1, 40 * WIDTH + end);
    damage(round, impact(150, 30));
    assert.equal(round.gorillas[player].y, 41);
    assert.equal(round.gorillas[1 - player].y, 60);
    clear(round, first, end, 0, 60);
    damage(round, impact(150, 30));
    assert.equal(round.gorillas[player].y, 0);
  }
});

test('hit: the flag follows the single column under its pole', () => {
  const round = testRound();
  const column = Math.floor(round.flag.x);
  clear(round, column - 3, column, 20, 60);
  clear(round, column + 1, column + 4, 20, 60);
  damage(round, impact(10, 30));
  assert.equal(round.flag.y, 60);
  clear(round, column, column + 1, 45, 60);
  damage(round, impact(10, 30));
  assert.equal(round.flag.y, 45);
  clear(round, column, column + 1, 0, 60);
  damage(round, impact(10, 30));
  assert.equal(round.flag.y, 0);
});

test('hit: a hole at the ground', () => {
  const round = testRound();
  // A shaft that stops 5 m above the ground.
  clear(round, 180, 200, 5, 60);
  const reachesGround = () => Array.from({ length: 200 }, (_, i) => fly(round, 0, { vx: 5 + i / 20, vy: 60 }))
    .filter((end) => end.hit === 'ground');
  assert.equal(reachesGround().length, 0);
  const { blasted, fallen } = damage(round, impact(190, 4.9, 50));
  assert.ok(blasted.includes(190) && blasted.every((c) => c < 5 * WIDTH));
  assert.deepEqual(fallen, []);
  const ends = reachesGround();
  assert.ok(ends.length > 0);
  for (const { x, y } of ends) assert.ok(x > 184 && x < 196 && y < 0 && y > -1, `${x}, ${y}`);
});

test('source: sim.ts uses only calculations that every browser does identically', () => {
  const source = readFileSync(new URL('./sim.ts', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '');
  const rest = source.replace(/^export function launch\([\s\S]*?^}$/m, '');
  assert.ok(rest.length < source.length);
  const banned = /Math(?!\.(sqrt|floor|imul|min|max|abs)\().{0,10}|\*\*|\bDate\b|performance|crypto|%/g;
  assert.deepEqual(rest.match(banned), null);
});
