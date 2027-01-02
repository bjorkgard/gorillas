import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Pace } from './pace.ts';

// Plays on a made-up computer. costs: milliseconds from frame to frame at each level, in turns where there are several.
class Computer {
  readonly pace = new Pace();
  #time = 0;
  // Every level it went through.
  readonly levels = [0];

  constructor(width = 3840, height = 1600, ratio = 1) {
    this.pace.resize(width, height, ratio);
  }

  #run(seconds: number, costs: (number | number[])[], isMatch: boolean, turn: number): void {
    const end = this.#time + seconds * 1000;
    let next = this.#time + turn * 1000;
    for (let i = 0; this.#time < end; i++) {
      const gaps = [costs[Math.min(this.pace.level, costs.length - 1)]].flat();
      this.#time += gaps[i % gaps.length];
      const isTurn = this.#time >= next;
      if (isTurn) next = this.#time + turn * 1000;
      const isOther = this.pace.frame(this.#time, isMatch, isTurn);
      assert.equal(isOther, this.pace.level !== this.levels.at(-1));
      if (isOther) this.levels.push(this.pace.level);
    }
  }

  // All moments are allowed here, but it must not use them.
  wait(seconds: number, ...costs: (number | number[])[]): this {
    this.#run(seconds, costs, false, 0);
    return this;
  }

  // A turn begins every 6 seconds.
  play(seconds: number, ...costs: (number | number[])[]): this {
    this.#run(seconds, costs, true, 6);
    return this;
  }

  // One turn, and the first frame of the next.
  turn(seconds: number, ...costs: (number | number[])[]): this {
    this.#run(seconds, costs, true, seconds - 0.001);
    return this;
  }
}
const hertz = (rate: number) => 1000 / rate;
const WINDOWS = [[1280, 720, 1], [1920, 1080, 1], [3840, 1600, 1], [1512, 982, 2]];

test('pace: a screen that keeps its own pace is not slow', () => {
  for (const rate of [50, 60, 75, 120, 144]) assert.deepEqual(new Computer().play(60, hertz(rate)).levels, [0], `${rate} Hz`);
  assert.deepEqual(new Computer().play(60, [19, 21, 20, 19.5, 20.5]).levels, [0], '50 Hz with uneven times');
  assert.deepEqual(new Computer().play(60, [...Array(7).fill(hertz(60)), hertz(30)]).levels, [0], 'a frame missed now and then');
});

test('pace: a step that brings nothing is taken back once, and nothing follows', () => {
  for (const [width, height, ratio] of WINDOWS) {
    for (const seconds of [2, 7, 11, 600]) {
      for (const rate of [30, 50, 60]) {
        const { pace, levels } = new Computer(width, height, ratio).wait(seconds, hertz(rate)).play(600, hertz(rate));
        assert.equal(pace.level, 0, `${width}x${height} at ${ratio}, ${rate} Hz, ${seconds} s on the start page`);
        assert.equal(levels.length, rate === 30 ? 3 : 1);
      }
    }
  }
  const { levels } = new Computer().play(18, hertz(30));
  assert.deepEqual(levels, [0, 1, 0], 'within three turns');
  assert.deepEqual(new Computer().play(600, 60, 40, 39, 10).levels, [0, 1, 2, 1], 'only the step that brought nothing');
});

test('pace: a step that only seemed useless, because the slowness began while it measured, is tried again', () => {
  const { levels } = new Computer().turn(6, [hertz(60), 31]).play(600, 31, 23, hertz(60));
  assert.deepEqual(levels, [0, 1, 0, 1, 2]);
});

test('pace: a step is judged also when the match ends before', () => {
  assert.deepEqual(new Computer().turn(6, hertz(30)).wait(20, hertz(30)).play(600, hertz(30)).levels, [0, 1, 0]);
});

test('pace: hitches do not count', () => {
  const often = Array(240).fill(hertz(60));
  assert.deepEqual(new Computer().play(60, [...often, 2000]).levels, [0]);
  assert.deepEqual(new Computer().play(10_000, [...often, 3_600_000]).levels, [0], 'a hidden tab, or a debugger');
  const computer = new Computer();
  for (let width = 3000; width < 3100; width++) {
    computer.pace.resize(width, 1600, 1);
    computer.play(0.1, 60);
  }
  assert.deepEqual(computer.play(20, hertz(60)).levels, [0]);
});

test('pace: a slow computer does without one thing after the other, as far as it must', () => {
  assert.deepEqual(new Computer().play(60, 22, 17).levels, [0, 1]);
  assert.deepEqual(new Computer().play(60, [hertz(60), hertz(30)], 17).levels, [0, 1]);
  assert.deepEqual(new Computer().play(60, 50, 30, 17).levels, [0, 1, 2]);
  assert.deepEqual(new Computer().play(600, 50, 40, 30, 25).levels, [0, 1, 2, 3]);
  assert.deepEqual(new Computer().play(600, 4000, 3000, 2000, 1500).levels, [0, 1, 2, 3], 'seconds for each frame');
});

test('pace: the start page takes no step, and its time does not count in a match', () => {
  const computer = new Computer().wait(60, 99);
  assert.deepEqual(computer.levels, [0]);
  assert.deepEqual(computer.turn(2, hertz(60)).levels, [0]);
});

test('pace: the first second of a match does not count', () => {
  assert.deepEqual(new Computer().turn(4.5, 40).levels, [0]);
  assert.deepEqual(new Computer().turn(5.5, 40).levels, [0, 1]);
});

test('pace: a new match starts anew', () => {
  const computer = new Computer();
  computer.pace.resize(3840, 1600, 1);
  computer.play(5.5, 40); // no turn has begun yet
  assert.deepEqual(computer.wait(1, hertz(60)).turn(2, hertz(60)).levels, [0]);
});

test('pace: it changes only when a turn begins, and for the last seconds before it', () => {
  const computer = new Computer().turn(60, hertz(60)).play(5.9, 40);
  assert.deepEqual(computer.levels, [0], 'in the middle of a turn');
  assert.deepEqual(computer.turn(10, hertz(60)).levels, [0], 'fast again');
  assert.deepEqual(computer.turn(5, 40).levels, [0, 1]);
});

test('pace: a step that helped stays', () => {
  const computer = new Computer().play(20, 40, 17);
  computer.pace.resize(1280, 720, 1);
  computer.pace.resize(3840, 1600, 1);
  assert.deepEqual(computer.play(600, hertz(144)).levels, [0, 1]);
  assert.deepEqual(computer.play(20, 99, 39, 17).levels, [0, 1, 2], 'slow again much later');
});

test('pace: at first each pixel of a plain screen is drawn, and 2.3 million on a sharp one', () => {
  for (const [width, height, ratio, expected] of [
    [1280, 720, 1, 1], [3840, 1600, 1, 1], [3840, 1600, 2, 1], [390, 844, 2, 2], [1512, 982, 2, Math.sqrt(2.3e6 / 1512 / 982)],
  ]) assert.equal(new Computer(width, height, ratio).pace.ratio, expected, `${width}x${height} at ${ratio}`);
});

test('pace: every step changes something, in each window', () => {
  for (const [width, height, ratio, ...levels] of [
    [3840, 1600, 1, 0, 1, 2, 3], [1920, 1080, 1, 0, 2, 3], [1920, 1200, 1, 0, 2, 3], [1512, 982, 2, 0, 2, 3], [1280, 720, 1, 0, 3],
  ]) {
    const computer = new Computer(width, height, ratio);
    assert.equal(computer.pace.hasExtras, true);
    assert.deepEqual(computer.play(100, 500, 400, 300, 200).levels, levels, `${width}x${height} at ${ratio}`);
    assert.equal(computer.pace.hasExtras, false);
    assert.ok(width * height * computer.pace.ratio ** 2 <= 1280 * 720 + 1);
  }
});
