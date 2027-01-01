// Who meets whom, the table and the tiebreaks. Each match itself is played by match.ts.

import type { Player } from './sim.ts';

export interface Row { name: string; played: number; wins: number }

// Everyone in it meets everyone once.
export interface Stage {
  // In order of entry; see ranking.
  rows: Row[];
  // Left player first.
  matches: [string, string][];
  played: number;
}

// Plain data. Names must differ.
export interface Tournament {
  // Hits needed to win, for all matches.
  target: number;
  // The main one, then the tiebreaks.
  stages: Stage[];
  winner: string | null;
}

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 12;

export const countMatches = (players: number): number => (players * (players - 1)) / 2;

// Those who have rested longest come first. From 5 players nobody plays twice in a row; with fewer that is impossible.
function matchOrder(names: string[]): [string, string][] {
  const pairs: [string, string][] = [];
  for (let i = 0; i < names.length; i++) {
    for (let j = i + 1; j < names.length; j++) {
      // Left against the next half of the circle of players, right against the other half: equally often.
      pairs.push(j - i <= names.length / 2 ? [names[i], names[j]] : [names[j], names[i]]);
    }
  }
  const complete = (done: [string, string][]): [string, string][] | null => {
    if (done.length === pairs.length) return done;
    const lastPlayed = ([a, b]: [string, string]) => done.findLastIndex((pair) => pair.includes(a) || pair.includes(b));
    const open = pairs
      .filter((pair) => !done.includes(pair) && (names.length < 5 || done.length === 0 || lastPlayed(pair) < done.length - 1))
      .sort((a, b) => lastPlayed(a) - lastPlayed(b));
    for (const pair of open) {
      const result = complete([...done, pair]);
      if (result !== null) return result;
    }
    return null;
  };
  return complete([])!;
}

const newStage = (names: string[]): Stage => ({
  rows: names.map((name) => ({ name, played: 0, wins: 0 })),
  matches: matchOrder(names),
  played: 0,
});

export function startTournament(names: string[], target: number): Tournament {
  return { target, stages: [newStage(names)], winner: null };
}

// The names of the next two, left player first.
export function nextMatch({ stages, winner }: Tournament): [string, string] | null {
  const { matches, played } = stages.at(-1)!;
  return winner === null ? matches[played] : null;
}

// Takes the result of the next match. After the last one comes a tiebreak or the winner.
export function recordWin(tournament: Tournament, side: Player): void {
  const match = nextMatch(tournament);
  if (match === null) throw new Error('The tournament is over');
  const stage = tournament.stages.at(-1)!;
  stage.played++;
  for (const row of stage.rows) {
    if (match.includes(row.name)) row.played++;
    if (match[side] === row.name) row.wins++;
  }
  if (stage.played < stage.matches.length) return;

  const most = Math.max(...stage.rows.map(({ wins }) => wins));
  const leaders = stage.rows.filter(({ wins }) => wins === most).map(({ name }) => name);
  if (leaders.length === 1) tournament.winner = leaders[0];
  else tournament.stages.push(newStage(leaders));
}

// Most wins first. Equal wins keep the order of entry.
export const ranking = ({ rows }: Stage): Row[] => rows.toSorted((a, b) => b.wins - a.wins);
