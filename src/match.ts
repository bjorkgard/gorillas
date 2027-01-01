// Turns, rounds and score. Calculates a throw at once; drawing plays what it returns afterwards.

import { damage, type Flight, fly, type Player, release, type Round, type Standing, type Stone, type Velocity } from './sim.ts';

// Plain data: copy it with structuredClone.
export interface Match {
  names: [string, string];
  // Hits needed to win.
  target: number;
  score: [number, number];
  // Who started the match, and who the current round.
  first: Player;
  starter: Player;
  turn: Player;
  round: Round;
  // A gorilla was hit: call nextRound, unless there is a winner.
  roundOver: boolean;
  winner: Player | null;
}

// All that happened in one throw. Later throws do not change it.
export interface Throw {
  player: Player;
  wind: number;
  // The stone as it leaves the thrower.
  stone: Stone;
  flight: Flight;
  blasted: number[];
  fallen: number[];
  // Where everyone stands afterwards.
  gorillas: [Standing, Standing];
  flag: Standing;
  // Who gets a point, if anyone.
  point: Player | null;
}

export const MAX_SPEED = 100;

export const otherPlayer = (player: Player): Player => (player === 0 ? 1 : 0);

export function startMatch(names: [string, string], target: number, round: Round, first: Player = 0): Match {
  return {
    names,
    target,
    score: [0, 0],
    first,
    starter: first,
    turn: first,
    round,
    roundOver: false,
    winner: null,
  };
}

export function rematch(match: Match, round: Round): Match {
  return startMatch(match.names, match.target, round, otherPlayer(match.first));
}

export function nextRound(match: Match, round: Round): void {
  if (match.winner !== null) throw new Error('The match is over');
  if (!match.roundOver) throw new Error('The round is still going');
  match.starter = otherPlayer(match.starter);
  match.turn = match.starter;
  match.round = round;
  match.roundOver = false;
}

// Written so that NaN fails too; fly would never end with it. The margin is for rounding in launch.
export const isPossible = ({ vx, vy }: Velocity): boolean => Math.sqrt(vx * vx + vy * vy) <= MAX_SPEED + 0.001;

// Throws for the player whose turn it is.
export function takeThrow(match: Match, velocity: Velocity): Throw {
  if (match.roundOver) throw new Error('The round is over');
  if (!isPossible(velocity)) throw new RangeError(`Not a valid velocity: ${velocity.vx}, ${velocity.vy}`);

  const { round, turn: player } = match;
  const stone = release(round, player, velocity);
  const flight = fly(round, player, velocity);
  const removed = damage(round, flight);
  const point = typeof flight.hit === 'number' ? otherPlayer(flight.hit) : null;
  if (point !== null) {
    match.score[point]++;
    match.roundOver = true;
    if (match.score[point] === match.target) match.winner = point;
  }
  match.turn = otherPlayer(player);
  return {
    player,
    wind: round.wind,
    stone,
    flight,
    ...removed,
    gorillas: structuredClone(round.gorillas),
    flag: { ...round.flag },
    point,
  };
}
