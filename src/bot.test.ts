import assert from 'node:assert/strict';
import { test } from 'node:test';
import { botThrow, hittingShots, playableRound } from './bot.ts';
import { createRound, damage, fly, GORILLA_HEIGHT, GORILLA_WIDTH, launch, type Player, random, type Round, WIDTH } from './sim.ts';

const PLAYERS = [0, 1] as const;

test('solver: returns exactly the shots on its grid that hit the opponent', () => {
  for (const seed of [1, 2, 3]) {
    const round = createRound(seed);
    for (const player of PLAYERS) {
      const expected = [];
      for (let angle = 0; angle <= 90; angle += 2) {
        for (let speed = 1; speed <= 100; speed++) {
          if (fly(round, player, launch(player, angle, speed)).hit === 1 - player) expected.push({ angle, speed });
        }
      }
      const found = [...hittingShots(round, player)].toSorted((a, b) => a.angle - b.angle || a.speed - b.speed);
      assert.deepEqual(found, expected);
    }
  }
});

test('playable round: 1,000 accepted seeds are playable and only unplayable ones are skipped', (t) => {
  // Its own loop instead of hittingShots, so a mistake there cannot hide itself.
  const canHit = (round: Round, player: Player) => {
    for (let i = 0; i < 46; i++) {
      for (let speed = 1; speed <= 100; speed++) {
        if (fly(round, player, launch(player, (44 + i * 2) % 92, speed)).hit === 1 - player) return true;
      }
    }
    return false;
  };
  let rejected = 0;
  let seed = 0;
  for (let accepted = 0; accepted < 1000; accepted++) {
    const found = playableRound(seed);
    assert.deepEqual(found.round, createRound(found.seed));
    assert.ok(canHit(found.round, 0) && canHit(found.round, 1), `seed ${found.seed} is not playable`);
    for (; seed < found.seed; seed++) {
      const round = createRound(seed);
      assert.ok(!canHit(round, 0) || !canHit(round, 1), `seed ${seed} was skipped but is playable`);
      rejected++;
    }
    seed++;
  }
  assert.ok(rejected > 0);
  t.diagnostic(`${rejected} of ${seed} seeds rejected`);
});

const city = (seed: number) => playableRound(seed).round;
// A source of random numbers in the middle of its range gives no error.
const middle = () => 0.5;

test('bot: aims at a shot that hits, for both sides', () => {
  for (let seed = 0; seed < 20; seed++) {
    const round = city(seed * 50);
    const before = structuredClone(round);
    for (const player of PLAYERS) {
      const { angle, speed } = botThrow(round, player, 0, middle);
      assert.equal(fly(round, player, launch(player, angle, speed)).hit, 1 - player, `seed ${seed * 50}`);
    }
    assert.deepEqual(round, before);
  }
});

test('bot: its error in angle and velocity shrinks with every miss', () => {
  const round = city(5);
  const aim = botThrow(round, 1, 0, middle);
  for (const side of [0.3, 0.7]) {
    let last = { angle: Infinity, speed: Infinity };
    for (let misses = 0; misses < 10; misses++) {
      const shot = botThrow(round, 1, misses, () => side);
      const error = { angle: Math.abs(shot.angle - aim.angle), speed: Math.abs(shot.speed - aim.speed) };
      assert.ok(error.angle > 0 && error.angle < last.angle, `angle after ${misses} misses`);
      assert.ok(error.speed > 0 && error.speed < last.speed, `velocity after ${misses} misses`);
      last = error;
    }
  }
});

test('bot: stays within 0 to 90 degrees and 1 to 100 m/s', () => {
  // An empty city with the opponent this far away and lower. A ceiling just above allows only flat throws.
  const open = (away: number, lower: number, ceiling: boolean): Round => {
    const round = city(1);
    round.solid.fill(0);
    if (ceiling) round.solid.fill(1, 62 * WIDTH, 63 * WIDTH);
    round.gorillas = [{ x: 100, y: 50 }, { x: 100 + away, y: 50 - lower }];
    round.wind = 0;
    return round;
  };
  const shots = [city(13500), city(14750), open(9, 0, false), open(80, 5, true)].flatMap((round) =>
    PLAYERS.flatMap((player) => [[0, 0], [0, 0.999], [0.999, 0], [0.999, 0.999]].map((numbers) =>
      botThrow(round, player, 0, () => numbers.shift()!))));
  const angles = shots.map(({ angle }) => angle);
  const speeds = shots.map(({ speed }) => speed);
  // Each limit is reached, so each one was needed.
  assert.deepEqual([Math.min(...angles), Math.max(...angles)], [0, 90]);
  assert.deepEqual([Math.min(...speeds), Math.max(...speeds)], [1, 100]);
});

test('bot: the same random numbers give the same throw, others another one', () => {
  const round = city(9);
  assert.deepEqual(botThrow(round, 1, 1, random(4)), botThrow(round, 1, 1, random(4)));
  assert.notDeepEqual(botThrow(round, 1, 1, random(4)), botThrow(round, 1, 1, random(5)));
});

test('bot: without a hitting shot it throws the one that lands closest to the opponent', () => {
  for (const player of PLAYERS) {
    const round = city(3);
    const target = round.gorillas[1 - player];
    // Walls up to the top of the grid on both sides, and a lid.
    for (let column = Math.floor(target.x) - 12; column <= target.x + 12; column++) {
      for (let y = 0; y < 110; y++) round.solid[y * WIDTH + column] = 1;
    }
    assert.ok(hittingShots(round, player).next().done);
    const distance = (angle: number, speed: number) => {
      const { hit, x, y } = fly(round, player, launch(player, angle, speed));
      if (hit === player) return Infinity;
      const aside = Math.max(0, Math.abs(x - target.x) - GORILLA_WIDTH / 2);
      const above = Math.max(0, target.y - y, y - target.y - GORILLA_HEIGHT);
      return Math.sqrt(aside * aside + above * above);
    };
    let closest = Infinity;
    for (let angle = 0; angle <= 90; angle += 2) {
      for (let speed = 1; speed <= 100; speed++) closest = Math.min(closest, distance(angle, speed));
    }
    // Also with a large error drawn: this throw has none.
    const shot = botThrow(round, player, 0, () => 0);
    assert.equal(distance(shot.angle, shot.speed), closest);
  }
});

test('bot: without a hitting shot every throw still removes cells of the city', () => {
  const round = city(3);
  round.wind = 0;
  // Beyond the field: the stones that end closest leave it and change nothing.
  round.gorillas[0] = { x: -500, y: 50 };
  for (let misses = 0; misses < 5; misses++) {
    assert.ok(hittingShots(round, 1).next().done);
    const { angle, speed } = botThrow(round, 1, misses, middle);
    assert.ok(damage(round, fly(round, 1, launch(1, angle, speed))).blasted.length > 0, `throw ${misses + 1}`);
  }
});

test('bot: without a hitting shot it never counts hitting itself as closest', () => {
  const round = city(3);
  round.solid.fill(0);
  round.wind = 0;
  // Far beyond the field and no city: a stone that falls back onto the thrower ends closest.
  round.gorillas[0] = { x: 600, y: round.gorillas[1].y };
  const { angle, speed } = botThrow(round, 1, 0, middle);
  assert.notEqual(fly(round, 1, launch(1, angle, speed)).hit, 1);
});

test('bot: needs about five throws against an opponent who does nothing', (t) => {
  // Fewer cities than the real measurement, so the limits are wider.
  const needed: number[] = [];
  for (let seed = 0; seed < 60; seed++) {
    const round = city(seed * 50);
    const next = random(seed);
    for (let misses = 0; ; misses++) {
      const { angle, speed } = botThrow(round, 1, misses, next);
      const flight = fly(round, 1, launch(1, angle, speed));
      damage(round, flight);
      if (typeof flight.hit === 'number') {
        needed.push(misses + 1);
        break;
      }
      assert.ok(misses < 30, `seed ${seed * 50} never ends`);
    }
  }
  const median = needed.toSorted((a, b) => a - b)[30];
  t.diagnostic(`median ${median}, at once ${needed.filter((count) => count === 1).length} of 60`);
  assert.ok(median >= 4 && median <= 6);
  assert.ok(needed.filter((count) => count === 1).length <= 12);
});
