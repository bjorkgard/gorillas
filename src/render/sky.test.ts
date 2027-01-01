import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Color } from 'three';
import { type Body, type Sky, skyAt } from './sky.ts';

const DAY = 24 * 60;
const at = (hours: number, minutes = 0) => skyAt(hours * 60 + minutes);
const colors = (sky: Sky) => Object.values(sky.colors);
// The largest difference in one channel, from 0 to 255 as on screen.
const difference = (a: Color, b: Color) => {
  const [x, y] = [a, b].map((color) => color.getHex());
  return Math.max(...[16, 8, 0].map((bits) => Math.abs(((x >> bits) & 255) - ((y >> bits) & 255))));
};

test('sky: night, dawn, day and dusk differ clearly', () => {
  const clearest = (a: Sky, b: Sky) =>
    Math.max(...(['top', 'middle', 'horizon'] as const).map((part) => difference(a.colors[part], b.colors[part])));
  const hours = [at(0), at(7), at(12), at(19)];
  hours.forEach((a, i) => hours.slice(0, i).forEach((b, j) => {
    assert.ok(clearest(a, b) > 80, `${j} and ${i}: ${clearest(a, b)}`);
  }));
  assert.ok(clearest(at(12), at(13)) < 10, 'noon stays');
  assert.ok(clearest(at(0), at(1)) < 10, 'night stays');
});

test('sky: no jump between neighbouring minutes, midnight included', () => {
  for (let minute = 0; minute < DAY; minute++) {
    const a = skyAt(minute);
    const b = skyAt((minute + 1) % DAY);
    colors(a).forEach((color, i) => assert.ok(difference(color, colors(b)[i]) <= 5, `color ${i} at ${minute}`));
    assert.ok(Math.abs(a.lit - b.lit) < 0.02 && Math.abs(a.stars - b.stars) < 0.02, `minute ${minute}`);
    assert.ok(Math.abs(a.edge - b.edge) < 0.05, `edge at ${minute}`);
    for (const body of ['sun', 'moon'] as const) {
      const [from, to] = [a[body], b[body]];
      assert.ok(Math.abs(from.risen - to.risen) < 0.05, `${body} at ${minute}`);
      // Where it is hidden it may go back to the start.
      if (from.risen === 0 && to.risen === 0) continue;
      assert.ok(Math.abs(from.along - to.along) < 0.01 && Math.abs(from.height - to.height) < 0.01, `${body} at ${minute}`);
    }
  }
});

test('sky: moon at night, sun by day, always inside the sky', () => {
  const isInside = ({ along, height, risen }: Body) => [along, height, risen].every((share) => share >= 0 && share <= 1);
  for (let minute = 0; minute < DAY; minute++) {
    const { sun, moon } = skyAt(minute);
    assert.ok(isInside(sun) && isInside(moon), `minute ${minute}`);
    assert.ok(sun.risen === 1 || moon.risen === 1, `one of them is up at ${minute}`);
    if (minute >= 7 * 60 && minute <= 19 * 60) assert.deepEqual([sun.risen, moon.risen], [1, 0], `minute ${minute}`);
    if (minute >= 21 * 60 || minute <= 5 * 60) assert.deepEqual([sun.risen, moon.risen], [0, 1], `minute ${minute}`);
  }
  assert.ok(at(7).sun.along < 0.2 && at(7).sun.height < 0.3, 'low on the left');
  assert.ok(at(19).sun.along > 0.8 && at(19).sun.height < 0.3, 'low on the right');
  assert.ok(at(13).sun.height > 0.9 && at(1).moon.height > 0.9);
});

test('sky: most windows are lit at night, fewer by day; stars only in the dark', () => {
  assert.ok(at(0).lit > 0.5);
  for (const hour of [7, 12, 13, 17]) assert.ok(at(hour).lit < at(0).lit, `hour ${hour}`);
  assert.ok(at(13).lit < at(7).lit && at(13).lit < at(19).lit);
  assert.deepEqual([at(0).stars, at(13).stars], [1, 0]);
  assert.deepEqual([at(5).edge, at(6).edge, at(13).edge, at(19).edge], [1, 0, 0, 1], 'gorillas are outlined in the dark only');
});
