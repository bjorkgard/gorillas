import {
  createRound, fly, type Flight, GORILLA_HEIGHT, GORILLA_WIDTH, launch, type Player, type Round, type Standing,
} from './sim.ts';

export interface Shot { angle: number; speed: number }

// The largest error of a first throw, in degrees and m/s, and what is left of it after each miss.
// With these it hits an idle opponent at once in about 7% of rounds, and in the median with its 5th throw.
const ANGLE_ERROR = 12;
const SPEED_ERROR = 9;
const LEFT_AFTER_MISS = 0.7;

// Every shot on the grid with the flight it gives.
function* allShots(round: Round, player: Player): Generator<{ shot: Shot; flight: Flight }, undefined> {
  // 44 to 90 and then 0 to 42: high throws clear the roofs, so this finds a first hit twice as fast.
  for (let i = 0; i < 46; i++) {
    const angle = (44 + i * 2) % 92;
    for (let speed = 1; speed <= 100; speed++) {
      yield { shot: { angle, speed }, flight: fly(round, player, launch(player, angle, speed)) };
    }
  }
}

// Every shot on the grid that hits the opponent. Take only the first to stop searching there.
export function* hittingShots(round: Round, player: Player): Generator<Shot, undefined> {
  for (const { shot, flight } of allShots(round, player)) {
    if (flight.hit === 1 - player) yield shot;
  }
}

function canHit(round: Round, player: Player): boolean {
  return !hittingShots(round, player).next().done;
}

// The first round from this seed upwards in which each gorilla can hit the other.
export function playableRound(seed: number): { round: Round; seed: number } {
  for (;; seed++) {
    const round = createRound(seed);
    if (canHit(round, 0) && canHit(round, 1)) return { round, seed };
  }
}

function distance({ x, y }: Flight, gorilla: Standing): number {
  const aside = Math.max(0, Math.abs(x - gorilla.x) - GORILLA_WIDTH / 2);
  const above = Math.max(0, gorilla.y - y, y - gorilla.y - GORILLA_HEIGHT);
  return Math.sqrt(aside * aside + above * above);
}

// The bot's throw after this many misses in the round. Searches the whole grid once. `next` gives numbers from 0 up to 1.
export function botThrow(round: Round, player: Player, misses: number, next: () => number): Shot {
  // The slowest hit: as long as the city allows it, the bot keeps to one shot and seems to find its aim.
  let slowest: Shot | null = null;
  // Without a hit, a shot into a building comes first: it removes cells, so the next throw finds another city.
  let closest: Shot = { angle: 90, speed: 100 };
  let closestDistance = Infinity;
  let closestBuilds = false;
  for (const { shot, flight } of allShots(round, player)) {
    if (flight.hit === 1 - player) {
      if (slowest === null || shot.speed < slowest.speed) slowest = shot;
      continue;
    }
    if (flight.hit === player) continue;
    const metres = distance(flight, round.gorillas[1 - player]);
    const building = flight.hit === 'building';
    if (building === closestBuilds ? metres < closestDistance : building) {
      [closest, closestDistance, closestBuilds] = [shot, metres, building];
    }
  }
  if (slowest === null) return closest;
  const error = (largest: number) => (2 * next() - 1) * largest * LEFT_AFTER_MISS ** misses;
  return {
    angle: Math.min(90, Math.max(0, slowest.angle + error(ANGLE_ERROR))),
    speed: Math.min(100, Math.max(1, slowest.speed + error(SPEED_ERROR))),
  };
}
