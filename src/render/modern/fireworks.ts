// Round glowing sparks with trails behind the winner, a little smoke, and their light on gorilla and roof.
import { Color, Vector3 } from 'three';
import { between } from '../debris.ts';
import { BURSTS, placeBurst, RISE, type Space, STILL } from '../fireworks.ts';
import type { Air } from './air.ts';
import { type Flare, Sparks } from './sparks.ts';

const SPARKS = 140; // of one burst
const GLOW = 2;
// Seconds from one burst to the next: never more than three in one second, which is safe for the eyes.
const EVERY = 0.42;
const COLORS = ['#ff3a2e', '#ffc04a', '#38d070', '#fff0d8', '#ff58b8', '#4aa8ff', '#ff7a28'];
const ROOM = Math.ceil((RISE + GLOW) / EVERY) * (SPARKS + 1);

export class GlowingFireworks {
  readonly mesh;
  readonly #sparks = new Sparks(ROOM);
  readonly #air: Air;
  readonly #flare: Flare;
  // How many have been launched, and those of them that have not opened yet.
  #launched = 0;
  #rising: { x: number; y: number; reach: number; color: Color; opens: number }[] = [];
  #isStill = false;
  #isOn = false;

  constructor(air: Air, flare: Flare) {
    this.#air = air;
    this.#flare = flare;
    this.mesh = this.#sparks.mesh;
  }

  start(_space: Space): void {
    this.stop();
    this.#isOn = true;
  }

  stop(): void {
    this.#sparks.clear();
    this.#launched = 0;
    this.#rising = [];
    this.#isStill = this.#isOn = false;
  }

  update(seconds: number, space: Space, reducedMotion: boolean): void {
    if (!this.#isOn) return;
    if (reducedMotion) {
      if (this.#isStill) return;
      // All at the moment of their greatest beauty, and there they stay.
      this.start(space);
      this.#isStill = true;
      for (let i = 0; i < BURSTS; i++) this.#launch(i, space);
      this.#sparks.time = STILL;
      return;
    }
    if (this.#isStill) this.start(space);
    this.#sparks.time += seconds;
    for (; this.#launched * EVERY <= this.#sparks.time; this.#launched++) this.#launch(this.#launched % BURSTS, space);
    // The light goes on when a burst opens.
    while (this.#rising.length > 0 && this.#rising[0].opens <= this.#sparks.time) {
      const { x, y, reach, color } = this.#rising.shift()!;
      this.#flare.flash(x, y, 16, color, 90 * reach ** 1.5, 0.9);
      for (let i = 0; i < 5; i++) {
        const way = new Vector3().randomDirection().setZ(0);
        this.#air.add({
          position: new Vector3(x, y, 1.5).addScaledVector(way, reach * 0.25), velocity: way.multiplyScalar(reach * 0.5), color: new Color('#8f8c88'), density: 0.16,
          life: between(1.8, 3), from: reach * 0.3, to: reach * between(0.5, 0.8), drag: 2, fall: 0.6, drift: 0.5,
        });
      }
    }
  }

  // A rocket that opens after RISE seconds. Its sparks are slowed down by the air and then fall.
  #launch(i: number, space: Space): void {
    const { x, y, reach } = placeBurst(i, space);
    const main = Math.floor(Math.random() * COLORS.length);
    const [color, other] = [main, main + 1 + Math.floor(Math.random() * (COLORS.length - 1))].map((c) => new Color(COLORS[c % COLORS.length]));
    const size = space.size;
    const middle = new Vector3(x, y, 3);
    this.#sparks.add({
      position: middle.clone().add(new Vector3(between(-1, 1), -15, 0)), velocity: new Vector3(0, 15 / RISE * 1.55, 0), color: new Color(4, 2.1, 0.8),
      life: RISE, width: 0.26 * size, trail: 0.2, drag: 2, fall: 0,
    });
    if (!this.#isStill) this.#rising.push({ x, y, reach, color, opens: this.#sparks.time + RISE });
    for (let spark = 0; spark < SPARKS; spark++) {
      const isInner = spark % 3 === 0;
      const drag = 3.2;
      const way = new Vector3().randomDirection().multiplyScalar(reach * drag * (isInner ? 0.5 : between(0.88, 1)));
      way.z *= 0.2;
      this.#sparks.add({
        position: middle, velocity: way, color: new Color().copy(isInner ? other : color).multiplyScalar(between(2.4, 4.5)), life: between(0.6, 1) * GLOW,
        width: between(0.2, 0.34) * size, trail: between(0.35, 0.65), drag, fall: 5, wait: RISE, twinkle: isInner ? 1 : 0.4,
      });
    }
  }
}
