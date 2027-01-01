import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nextMatch, ranking, recordWin, startTournament, type Tournament } from './tournament.ts';

const NAMES = ['Anna', 'Björn', 'Carina', 'David', 'Eva', 'Filip', 'Greta', 'Hugo', 'Ida', 'Johan', 'Karin', 'Lars'];
const counts = Array.from({ length: 10 }, (_, i) => i + 3);

// Plays the next match; the one of the two who comes first in this list wins.
function play(tournament: Tournament, strongest: string[]): void {
  const [left, right] = nextMatch(tournament)!;
  recordWin(tournament, strongest.indexOf(left) < strongest.indexOf(right) ? 0 : 1);
}

// Plays all matches of the stage that is going on so that each of three players beats one other.
function tieThree(tournament: Tournament, [a, b, c]: string[]): void {
  const stage = tournament.stages.at(-1)!;
  while (stage === tournament.stages.at(-1) && tournament.winner === null) {
    const match = nextMatch(tournament)!;
    const others = match.filter((name) => ![a, b, c].includes(name));
    if (others.length > 0) recordWin(tournament, others.includes(match[0]) ? 1 : 0);
    else play(tournament, !match.includes(c) ? [a, b] : !match.includes(a) ? [b, c] : [c, a]);
  }
}

test('order: every pair meets once, for 3 to 12 players', () => {
  for (const count of counts) {
    const { matches } = startTournament(NAMES.slice(0, count), 3).stages[0];
    assert.equal(matches.length, (count * (count - 1)) / 2);
    assert.equal(new Set(matches.map((match) => match.toSorted().join())).size, matches.length);
    for (const [left, right] of matches) assert.notEqual(left, right);
  }
});

test('order: with 5 or more nobody plays two matches in a row', () => {
  for (const count of counts.filter((count) => count >= 5)) {
    const { matches } = startTournament(NAMES.slice(0, count), 3).stages[0];
    for (let i = 1; i < matches.length; i++) {
      assert.ok(!matches[i].some((name) => matches[i - 1].includes(name)), `${count} players, match ${i + 1}`);
    }
  }
});

test('order: everyone is left as often as right, or one time more or less', () => {
  for (const count of counts) {
    const names = NAMES.slice(0, count);
    const { matches } = startTournament(names, 3).stages[0];
    for (const name of names) {
      const left = matches.filter((match) => match[0] === name).length;
      const right = matches.filter((match) => match[1] === name).length;
      assert.equal(left + right, count - 1);
      assert.ok(Math.abs(left - right) <= 1, `${count} players, ${name}: ${left} left, ${right} right`);
    }
  }
});

test('order: 12 players are quick', () => {
  const start = performance.now();
  startTournament(NAMES, 3);
  assert.ok(performance.now() - start < 1000);
});

test('table: counts matches and wins of both sides, sorted by wins, equal wins in order of entry', () => {
  const tournament = startTournament(NAMES.slice(0, 4), 3);
  const [stage] = tournament.stages;
  const rows = () => ranking(stage).map(({ name, played, wins }) => [name, played, wins]);
  assert.deepEqual(rows(), [['Anna', 0, 0], ['Björn', 0, 0], ['Carina', 0, 0], ['David', 0, 0]]);

  const [left, right] = nextMatch(tournament)!;
  recordWin(tournament, 1);
  assert.equal(stage.played, 1);
  assert.deepEqual(rows()[0], [right, 1, 1]);
  assert.deepEqual(rows().find(([name]) => name === left), [left, 1, 0]);
  const rest = NAMES.slice(0, 4).filter((name) => name !== right);
  assert.deepEqual(rows().slice(1).map(([name]) => name), rest);

  while (tournament.winner === null) play(tournament, ['David', 'Björn', 'Anna', 'Carina']);
  assert.deepEqual(rows(), [['David', 3, 3], ['Björn', 3, 2], ['Anna', 3, 1], ['Carina', 3, 0]]);
});

test('end: a clear winner wins after the last match, without a tiebreak', () => {
  for (const count of counts) {
    const names = NAMES.slice(0, count);
    const tournament = startTournament(names, 3);
    for (let i = 0; i < (count * (count - 1)) / 2; i++) {
      assert.equal(tournament.winner, null);
      play(tournament, names.toReversed());
    }
    assert.equal(tournament.winner, names.at(-1));
    assert.equal(tournament.stages.length, 1);
    assert.equal(nextMatch(tournament), null);
    assert.throws(() => recordWin(tournament, 0), /over/);
  }
});

test('tiebreak: two tied players play one match, and the main table stays as it was', () => {
  const tournament = startTournament(NAMES.slice(0, 4), 3);
  const [main] = tournament.stages;
  // Anna beats Björn, Björn beats the others, and Anna loses to David: both have two wins.
  while (tournament.stages.length === 1) {
    const match = nextMatch(tournament)!;
    play(tournament, match.includes('Anna') && match.includes('David') ? ['David', 'Anna'] : NAMES);
  }
  assert.equal(tournament.winner, null);
  const before = structuredClone(main);
  assert.deepEqual(tournament.stages[1].matches.map((match) => match.toSorted()), [['Anna', 'Björn']]);
  play(tournament, ['Björn', 'Anna']);
  assert.equal(tournament.winner, 'Björn');
  assert.deepEqual(main, before);
  assert.deepEqual(ranking(tournament.stages[1]).map(({ name, played, wins }) => [name, played, wins]), [['Björn', 1, 1], ['Anna', 1, 0]]);
});

test('tiebreak: three tied players tie again and meet once more, until one leads', () => {
  const five = NAMES.slice(0, 5);
  const top = ['Anna', 'Carina', 'Eva'];
  const tournament = startTournament(five, 3);
  tieThree(tournament, top);
  const before = structuredClone(tournament.stages[0]);
  assert.deepEqual(tournament.stages[1].rows.map(({ name }) => name), top);
  assert.equal(tournament.stages[1].matches.length, 3);

  tieThree(tournament, top);
  assert.equal(tournament.winner, null);
  assert.equal(tournament.stages.length, 3);
  assert.deepEqual(tournament.stages[2].rows, top.map((name) => ({ name, played: 0, wins: 0 })));

  while (tournament.winner === null) play(tournament, ['Eva', 'Anna', 'Carina']);
  assert.equal(tournament.winner, 'Eva');
  assert.equal(tournament.stages.length, 3);
  assert.deepEqual(tournament.stages[0], before);
});

test('tiebreak: five tied players narrow to the two who still share the lead', () => {
  // Five players who all win two: everyone beats the next two in the circle.
  const five = NAMES.slice(0, 5);
  const tournament = startTournament(five, 3);
  while (tournament.stages.length === 1) {
    const [left, right] = nextMatch(tournament)!;
    const ahead = (five.indexOf(right) - five.indexOf(left) + 5) % 5;
    recordWin(tournament, ahead <= 2 ? 0 : 1);
  }
  assert.deepEqual(tournament.stages[1].rows.map(({ name }) => name), five);
  // Now Anna loses only to Björn, and Björn only to Carina, who also loses to David.
  while (tournament.stages.length === 2) {
    const match = nextMatch(tournament)!;
    play(tournament, match.includes('Anna') && match.includes('Björn') ? ['Björn', 'Anna']
      : match.includes('Björn') && match.includes('Carina') ? ['Carina', 'Björn']
      : match.includes('Carina') && match.includes('David') ? ['David', 'Carina'] : five);
  }
  assert.deepEqual(tournament.stages[2].rows.map(({ name }) => name), ['Anna', 'Björn']);
  assert.equal(tournament.stages[2].matches.length, 1);
  play(tournament, five);
  assert.equal(tournament.winner, 'Anna');
});
