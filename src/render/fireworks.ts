import { BoxGeometry, Color, InstancedMesh, Matrix4, MeshBasicMaterial, Vector3 } from 'three';
import { between, GRAVITY } from './debris.ts';

export const BURSTS = 6;
const SPARKS = 84;
export const RISE = 0.5; // seconds
const GLOW = 1.7;
export const STILL = RISE + 0.45; // the moment that reduced motion shows
const REACH = 11;
const SIZE = 0.75;
const COLORS = ['#ff2e4d', '#ffd84a', '#22c95e', '#ffffff', '#ff4fc3', '#1fb6ff', '#ff7a1a'].map((color) => new Color(color));

// Where sparks may be, in metres of the play plane, how large they are, and the gorilla they keep away from.
export interface Space { left: number; right: number; low: number; top: number; size: number; feet: { x: number; y: number } }
interface Burst { x: number; y: number; time: number; reach: number; size: number }

// Where burst number i of a round of them is, and how far its sparks fly.
export function placeBurst(i: number, { left, right, low, top, size, feet }: Space): { x: number; y: number; reach: number } {
  // Each has its own strip from left to right, so that they spread over the whole width.
  const reach = REACH * size * between(0.7, 1);
  const x = left + reach / 2 + ((right - left - reach) * (((i * 5) % BURSTS) + Math.random())) / BURSTS;
  // Sparks beside or above the gorilla, not on it.
  const lowest = (Math.abs(x - feet.x) < reach + 7 ? Math.max(low, feet.y + 17) : low) + reach;
  const highest = top - reach / 2;
  return { x, y: between(Math.min(lowest, highest), highest), reach };
}

// Bursts of square sparks just in front of the city. Unlit, so they are as bright by day.
export class Fireworks {
  readonly mesh = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial(), BURSTS * SPARKS);
  readonly #directions = Array.from({ length: BURSTS * SPARKS }, () => new Vector3().randomDirection());
  #bursts: Burst[] = [];

  constructor() {
    this.mesh.frustumCulled = false;
    this.stop();
  }

  start(space: Space): void {
    // One after the other.
    this.#bursts = Array.from({ length: BURSTS }, (_, i) => this.#burst(i, space, (-i * (RISE + GLOW)) / BURSTS));
    this.mesh.visible = true;
  }

  stop(): void {
    this.#bursts = [];
    this.mesh.visible = false;
  }

  #burst(i: number, space: Space, time: number): Burst {
    const main = Math.floor(Math.random() * COLORS.length);
    const other = (main + 1 + Math.floor(Math.random() * (COLORS.length - 1))) % COLORS.length;
    for (let spark = 0; spark < SPARKS; spark++) this.mesh.setColorAt(i * SPARKS + spark, COLORS[spark % 3 ? main : other]);
    this.mesh.instanceColor!.needsUpdate = true;
    return { ...placeBurst(i, space), time, size: SIZE * space.size };
  }

  update(seconds: number, space: Space, reducedMotion: boolean): void {
    const matrix = new Matrix4();
    const position = new Vector3();
    this.#bursts.forEach((burst, i) => {
      burst.time += seconds;
      if (burst.time > RISE + GLOW && !reducedMotion) burst = this.#bursts[i] = this.#burst(i, space, burst.time - RISE - GLOW);
      const time = reducedMotion ? STILL : burst.time;
      const since = time - RISE;
      for (let spark = 0; spark < SPARKS; spark++) {
        const index = i * SPARKS + spark;
        let size = 0;
        if (since >= 0) {
          // Quick at first, then slowed down by the air. Every third spark stays nearer the middle.
          const way = burst.reach * (spark % 3 ? 1 : 0.55) * (1 - Math.exp(-4 * since));
          position.copy(this.#directions[index]).multiplyScalar(way);
          position.y -= (GRAVITY * since ** 2) / 4;
          size = burst.size * Math.min(1, 1.5 * (1 - since / GLOW));
        } else if (time > 0 && spark < 4) {
          // The rocket with a short tail.
          position.set(0, -14 * (1 - time / RISE) - spark * 0.9, 0);
          size = burst.size * (1 - spark * 0.2);
        }
        matrix.makeScale(size, size, size).setPosition(burst.x + position.x, burst.y + position.y, 3 + position.z * 0.2);
        this.mesh.setMatrixAt(index, matrix);
      }
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
