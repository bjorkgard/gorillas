import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readAngle, readNameAgainstBot, readNames, readVelocity } from './input.ts';

test('input: point and comma are equal, spaces around are allowed', () => {
  for (const read of [readAngle, readVelocity]) {
    for (const text of ['45.5', '45,5', '  45,5 ', '045.5']) assert.equal(read(text), 45.5);
    assert.equal(read('7'), 7);
    assert.equal(read('7,0'), 7);
  }
});

test('input: the limits themselves are allowed, just beyond them is not', () => {
  assert.equal(readAngle('0'), 0);
  assert.equal(readAngle('90,0'), 90);
  assert.equal(typeof readAngle('90.1'), 'string');
  assert.equal(readVelocity('1'), 1);
  assert.equal(readVelocity('100'), 100);
  assert.equal(typeof readVelocity('0,9'), 'string');
  assert.equal(typeof readVelocity('100.1'), 'string');
  assert.equal(readAngle('91'), '0 to 90, 1 decimal max');
  assert.equal(readVelocity('101'), '1 to 100, 1 decimal max');
});

test('input: anything else is refused with what is allowed', () => {
  const wrong = [
    '', '   ', 'abc', '-5', '-0', '+5', '45.55', '45,55', '4 5', '45.', ',5', '4.5.5', '1e1', '0x10', 'NaN',
    'Infinity', '45°', '999', '٤٥',
  ];
  for (const text of wrong) {
    assert.match(String(readAngle(text)), /0 to 90/, `"${text}"`);
    assert.match(String(readVelocity(text)), /1 to 100/, `"${text}"`);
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
