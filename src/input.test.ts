import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { readNameAgainstBot, readNames } from './input.ts';
import { MAX_SPEED } from './match.ts';

// The page holds the limits of a throw, so nothing else keeps them in step with the game.
test('input: the sliders cover the throws the game allows and start in the middle', () => {
  const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  for (const [id, min, max, start] of [['angle', 0, 90, 45], ['velocity', 1, MAX_SPEED, 50]] as const) {
    const tag = page.match(new RegExp(`<input id="${id}"[^>]*>`))?.[0] ?? '';
    const value = (name: string) => tag.match(new RegExp(` ${name}="([^"]*)"`))?.[1];
    assert.deepEqual(['type', 'min', 'max', 'step', 'value'].map(value), ['range', String(min), String(max), '1', String(start)], id);
  }
});

test('input: names in a tournament differ, without regard to case and outer spaces', () => {
  const taken = (number: number) => `Same as player ${number}`;
  assert.deepEqual(readNames(['Anna', ' Björn ', 'Carina']), [{ name: 'Anna' }, { name: 'Björn' }, { name: 'Carina' }]);
  assert.deepEqual(readNames(['Anna', 'Bo', ' aNNa', 'BO', 'anna']), [{ name: 'Anna' }, { name: 'Bo' }, taken(1), taken(2), taken(1)]);
  // The same letter, written as one character and as two.
  assert.deepEqual(readNames(['\u00c5sa', 'a\u030asa']), [{ name: '\u00c5sa' }, taken(1)]);
});

test('input: inner spaces that look the same in the table make equal names', () => {
  assert.deepEqual(readNames(['Anna B', 'anna  b']), [{ name: 'Anna B' }, 'Same as player 1']);
});

test('input: against the bot its name is refused in any case', () => {
  for (const text of ['Bot', ' bOT ', 'BOT']) assert.equal(typeof readNameAgainstBot(text), 'string', text);
  assert.deepEqual(readNameAgainstBot(' Bo '), { name: 'Bo' });
  assert.deepEqual(readNameAgainstBot(''), '1 to 16 characters');
});

test('input: a missing or too long name in a tournament is refused as such, also twice', () => {
  const wrong = '1 to 16 characters';
  assert.deepEqual(readNames(['', 'x'.repeat(17), 'Bo', '', 'x'.repeat(17)]), [wrong, wrong, { name: 'Bo' }, wrong, wrong]);
});
