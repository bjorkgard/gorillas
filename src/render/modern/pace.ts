// Finds out whether Modern is too slow here, and then does without something. Plain numbers, so that tests can feed it.

const MANY = 2.3e6; // pixels
const FEW = 1280 * 720; // stone and gorillas are still easy to see with these
const LOWEST = 3;
const WARM_UP = 1000; // milliseconds of a new match or window in which shaders are made
const JUDGED = 4000; // milliseconds
const LONGEST = 500; // milliseconds that one gap counts for, so that a tab that was hidden does not fill the time
const SLOW = 21; // milliseconds from frame to frame; a screen of 50 Hz has 20
const GAIN = 0.9;

export class Pace {
  // How many steps down: 1 and 2 draw fewer pixels, 3 does without the extras.
  level = 0;
  // Milliseconds from frame to frame at which a step brought nothing: the browser keeps this pace itself, or something
  // else is slow. Only a clearly slower pace is worth another try.
  #useless = 0;
  // What a step started from, until it is known what it brought.
  #before: { gap: number; level: number } | null = null;
  #window = { pixels: 1, ratio: 1 };
  #isMatch = false;
  #gaps: number[] = [];
  #judged = 0;
  #last = NaN;
  #warm = 0;

  // Shadows and smooth edges. Shadows alone would bring too little for a step of their own.
  get hasExtras(): boolean {
    return this.level < LOWEST;
  }

  // Of the picture, which the page enlarges to the window.
  get ratio(): number {
    const { pixels, ratio } = this.#window;
    const limit = Math.sqrt((this.level < 2 ? MANY : FEW) / pixels);
    return Math.min(ratio, this.level === 0 ? Math.max(1, limit) : limit);
  }

  // In CSS pixels, and the pixel ratio of the screen.
  resize(width: number, height: number, ratio: number): void {
    this.#window = { pixels: width * height, ratio };
    this.#restart();
  }

  #restart(): void {
    this.#gaps = [];
    this.#judged = 0;
    this.#last = NaN;
    this.#warm = WARM_UP;
  }

  // For each frame: when it is drawn, whether a match is on, and whether a turn begins with it. Only then the level may
  // change, so that it is always judged by the same kind of scene and nobody sees it. Returns whether it did.
  frame(time: number, isMatch: boolean, turnBegins: boolean): boolean {
    if (isMatch !== this.#isMatch) this.#restart();
    this.#isMatch = isMatch;
    if (!isMatch) return false;
    const gap = time - this.#last;
    this.#last = time;
    if (Number.isNaN(gap)) return false;
    if (this.#warm > 0) {
      this.#warm -= Math.min(gap, LONGEST);
      return false;
    }
    this.#gaps.push(gap);
    this.#judged += Math.min(gap, LONGEST);
    while (this.#judged - Math.min(this.#gaps[0], LONGEST) >= JUDGED) this.#judged -= Math.min(this.#gaps.shift()!, LONGEST);
    if (!turnBegins || this.#judged < JUDGED) return false;

    // Without the longest: a hitch is not slowness.
    const usual = this.#gaps.sort((a, b) => a - b).slice(0, Math.floor(this.#gaps.length * 0.95));
    const mean = usual.reduce((sum, gap) => sum + gap, 0) / usual.length;
    this.#gaps = [];
    this.#judged = 0;
    const before = this.#before;
    this.#before = null;
    if (before !== null && mean > before.gap * GAIN) {
      this.#useless = before.gap;
      this.level = before.level;
      return true;
    }
    if (before !== null) this.#useless = 0;
    if (mean <= Math.max(SLOW, this.#useless / GAIN) || this.level === LOWEST) return false;
    this.#before = { gap: mean, level: this.level };
    const { ratio } = this;
    // A small window may have no more pixels than that anyway.
    do this.level++;
    while (this.level < LOWEST && this.ratio > ratio * 0.95);
    return true;
  }
}
