import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hittingShots, playableRound } from './bot.ts';
import { type Match, nextRound, rematch, startMatch, takeThrow } from './match.ts';
import { damage, fly, launch, type Player, release, type Velocity } from './sim.ts';

const PLAYERS = [0, 1] as const;
const city = (seed: number) => playableRound(seed).round;
const start = (target = 3, seed = 5) => startMatch(['Anna', 'Björn'], target, city(seed));

function hitOther(match: Match): Velocity {
  const shot = hittingShots(match.round, match.turn).next().value!;
  return launch(match.turn, shot.angle, shot.speed);
}
const hitSelf = (match: Match) => launch(match.turn, 90, 1);

function hitNobody(match: Match, where: 'building' | 'outside'): Velocity {
  for (let angle = 0; angle <= 90; angle += 5) {
    for (let speed = 10; speed <= 100; speed += 5) {
      const velocity = launch(match.turn, angle, speed);
      if (fly(match.round, match.turn, velocity).hit === where) return velocity;
    }
  }
  throw new Error(`no throw ends at: ${where}`);
}

// Lets this player win the current round, whoever's turn it is.
const score = (match: Match, player: Player) =>
  takeThrow(match, match.turn === player ? hitOther(match) : hitSelf(match));

test('match: starts with player 1, no points, in a playable city', () => {
  const match = start(4, 77);
  assert.deepEqual(match.names, ['Anna', 'Björn']);
  assert.equal(match.target, 4);
  assert.deepEqual(match.score, [0, 0]);
  assert.equal(match.turn, 0);
  assert.equal(match.winner, null);
  assert.deepEqual(match.round, city(77));
});

test('match: a hit gives the thrower the point, a self-hit the opponent', () => {
  for (const player of PLAYERS) {
    for (const own of [false, true]) {
      const match = start();
      if (player === 1) takeThrow(match, hitNobody(match, 'outside'));
      assert.equal(match.turn, player);
      const thrown = takeThrow(match, own ? hitSelf(match) : hitOther(match));
      const scorer = own ? 1 - player : player;
      assert.equal(thrown.flight.hit, own ? player : 1 - player);
      assert.equal(thrown.point, scorer);
      assert.deepEqual(match.score, scorer === 0 ? [1, 0] : [0, 1]);
      assert.equal(match.winner, null);
    }
  }
});

test('match: a throw that hits a building or nothing changes the turn and keeps score and round', () => {
  for (const where of ['building', 'outside'] as const) {
    const match = start();
    const { wind, buildings } = match.round;
    for (const turn of [0, 1, 0, 1]) {
      assert.equal(match.turn, turn);
      assert.equal(takeThrow(match, hitNobody(match, where)).point, null);
      assert.deepEqual(match.score, [0, 0]);
    }
    assert.equal(match.round.wind, wind);
    assert.deepEqual(match.round.buildings, buildings);
  }
});

test('match: a throw returns everything needed to draw it later', () => {
  const match = start();
  const velocity = hitNobody(match, 'building');
  const before = structuredClone(match.round);
  const thrown = takeThrow(match, velocity);
  assert.equal(thrown.player, 0);
  assert.equal(thrown.wind, before.wind);
  assert.deepEqual(thrown.stone, release(before, 0, velocity));
  assert.deepEqual(thrown.flight, fly(before, 0, velocity));
  const removed = damage(before, thrown.flight);
  assert.ok(removed.blasted.length > 0);
  assert.deepEqual({ blasted: thrown.blasted, fallen: thrown.fallen }, removed);
  assert.deepEqual(match.round, before);
  assert.deepEqual([thrown.gorillas, thrown.flag], [before.gorillas, before.flag]);
  // Later throws must not change what an earlier one returned.
  match.round.gorillas[0].y = -1;
  match.round.flag.y = -1;
  assert.deepEqual([thrown.gorillas, thrown.flag], [before.gorillas, before.flag]);
});

test('match: the starting player alternates each round, whoever scored or threw last', () => {
  for (const scorer of PLAYERS) {
    const match = start(5);
    for (const starter of [0, 1, 0, 1]) {
      assert.equal(match.turn, starter);
      if (scorer === 1) takeThrow(match, hitNobody(match, 'outside'));
      score(match, scorer);
      nextRound(match, city(9));
      assert.deepEqual(match.round, city(9));
    }
  }
});

test('match: first to N wins, also for N = 1', () => {
  for (const target of [1, 2, 3]) {
    for (const winner of PLAYERS) {
      const match = start(target);
      const other = winner === 0 ? 1 : 0;
      for (let i = 1; i < target; i++) {
        for (const player of [other, winner] as const) {
          score(match, player);
          assert.equal(match.winner, null);
          nextRound(match, city(i));
        }
      }
      score(match, winner);
      assert.equal(match.winner, winner);
      assert.equal(match.score[winner], target);
      assert.equal(match.score[other], target - 1);
    }
  }
});

test('match: in a rematch the player who did not start the previous match starts', () => {
  let match = start(1);
  for (const starter of [0, 1, 0]) {
    assert.equal(match.turn, starter);
    score(match, 0);
    match = rematch(match, city(12));
    assert.deepEqual(match.names, ['Anna', 'Björn']);
    assert.equal(match.target, 1);
    assert.deepEqual(match.score, [0, 0]);
    assert.equal(match.winner, null);
    assert.deepEqual(match.round, city(12));
  }
  // Also when the previous match ended in a round the other player started.
  match = start(2);
  score(match, 0);
  nextRound(match, city(3));
  assert.equal(match.turn, 1);
  score(match, 0);
  assert.equal(rematch(match, city(4)).turn, 1);
});

// Without the check these would keep fly busy for ever, so a mistake shows as a test that never ends.
test('match: values that are not numbers, or too fast, never reach fly and change nothing', { timeout: 10_000 }, () => {
  const match = start();
  const before = structuredClone(match);
  for (const wrong of [NaN, Infinity, -Infinity, 1e300, undefined, 'x']) {
    for (const velocity of [{ vx: wrong, vy: 10 }, { vx: 10, vy: wrong }] as Velocity[]) {
      assert.throws(() => takeThrow(match, velocity), RangeError);
    }
  }
  assert.deepEqual(match, before);
});

test('match: a throw at full speed is accepted at every angle', () => {
  const match = start();
  for (let angle = 0; angle <= 90; angle += 0.1) takeThrow(structuredClone(match), launch(0, angle, 100));
});

test('match: no throw between rounds or after the match, no new round while one is going', () => {
  const match = start(2);
  assert.throws(() => nextRound(match, city(1)), /still going/);
  score(match, 0);
  assert.throws(() => takeThrow(match, hitSelf(match)), /over/);
  nextRound(match, city(1));
  score(match, 0);
  assert.throws(() => takeThrow(match, hitSelf(match)), /over/);
  assert.throws(() => nextRound(match, city(1)), /over/);
  assert.deepEqual(match.score, [2, 0]);
});
