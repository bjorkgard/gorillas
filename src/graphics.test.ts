import assert from 'node:assert/strict';
import { test } from 'node:test';
import { graphicsCookie, isSaved, readGraphics } from './graphics.ts';

test('graphics: modern unless the cookie says old', () => {
  const choices: [string, string, boolean][] = [
    ['', 'modern', false],
    ['graphics=modern', 'modern', true],
    ['graphics=old', 'old', true],
    ['graphics=older', 'modern', false],
    ['graphics=', 'modern', false],
    ['a=1; graphics=old; b=2', 'old', true],
    ['a=1;graphics=old', 'old', true],
    ['mygraphics=old', 'modern', false],
    ['my-graphics=old; graphics=modern', 'modern', true],
    ['a=graphics=old', 'modern', false],
  ];
  for (const [cookies, graphics, saved] of choices) {
    assert.equal(readGraphics(cookies), graphics, cookies);
    assert.equal(isSaved(cookies), saved, cookies);
  }
});

test('graphics: the cookie reads back, and lasts for 400 days on the whole site', () => {
  for (const graphics of ['modern', 'old'] as const) {
    const [pair, ...attributes] = graphicsCookie(graphics).split('; ');
    assert.equal(readGraphics(pair), graphics);
    assert.ok(isSaved(pair));
    assert.deepEqual(attributes.sort(), ['Max-Age=34560000', 'Path=/', 'SameSite=Lax']);
  }
});
