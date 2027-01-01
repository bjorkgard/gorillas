// What a hit leaves in the air: a short fire, sparks, and a cloud of dust that rolls away with the wind.
import { Color, Group, Vector3 } from 'three';
import { type Flight, HEIGHT, WIDTH } from '../../sim.ts';
import { between, GRAVITY, PACE } from '../debris.ts';
import type { Blast, CityPart } from '../style.ts';
import { type Air, CRUMB } from './air.ts';
import { MatterColor } from './rubble.ts';
import { type Flare, Sparks } from './sparks.ts';

const SPARKS = 90;
// Everything falls at double speed, so that its weight counts four times.
const WEIGHT = GRAVITY * PACE ** 2;

const pick = <T>(items: readonly T[]): T => items[Math.floor(Math.random() * items.length)];
const mixed = (color: Color, other: string, share: number) => new Color().copy(color).lerp(new Color(other), share);

// Number i of many directions in the plane of play, spread evenly but not in a pattern.
function around(i: number): Vector3 {
  const angle = i * 2.39996 + between(-0.4, 0.4);
  return new Vector3(Math.cos(angle), Math.sin(angle), 0).multiplyScalar(between(0.6, 1));
}

// What the hole was made of, as dust.
function dustOf(hole: readonly number[], city: CityPart): Color[] {
  const walls = hole.map((cell) => city.colorOf(cell)).filter((color) => !(color instanceof MatterColor && color.matter === 'glass'));
  return walls.length > 0 ? walls.map((color) => mixed(color, '#b5aca0', 0.5)) : [new Color('#8d877d')];
}

export class DustBlast implements Blast {
  readonly mesh = new Group();
  readonly #air: Air;
  readonly #flare: Flare;
  readonly #sparks = new Sparks(SPARKS);

  constructor(air: Air, flare: Flare) {
    this.#air = air;
    this.#flare = flare;
    this.mesh.add(air.mesh, this.#sparks.mesh);
  }

  hit(flight: Flight, _power: number, hole: readonly number[], city: CityPart, reducedMotion: boolean): void {
    const isGorilla = typeof flight.hit === 'number';
    // Metres from the middle to where the force ends: the hole, or most of the gorilla.
    const reach = isGorilla ? 4.5 : Math.max(3, Math.sqrt(hole.length / Math.PI));
    const middle = new Vector3(flight.x, flight.y, 2);
    // A gorilla bursts from inside.
    if (isGorilla) middle.addScaledVector(new Vector3(flight.vx, flight.vy, 0).normalize(), 4);
    // The next player's turn begins 0.7 s after a hit on a building, and a new round or the victory 1.5 s after one on a
    // gorilla. By then the city must be seen through the dust.
    this.#dust(flight, middle, reach, isGorilla ? 1.5 : 0.7, isGorilla ? [new Color('#857a6c'), new Color('#6a6056')] : dustOf(hole, city), reducedMotion);
    // Flames in front of the dust, which shows when they are gone.
    if (!reducedMotion) this.#burn(middle, reach, isGorilla);
    this.#crumble(hole, city, reducedMotion);
  }

  clear(): void {
    this.#air.clear();
    this.#sparks.clear();
    this.#flare.putOut();
  }

  update(seconds: number): void {
    this.#air.update(seconds);
    this.#sparks.time += seconds;
    this.#flare.update(seconds);
  }

  // One bright core, then flames that are gone in a third of a second, and sparks.
  #burn(middle: Vector3, reach: number, isGorilla: boolean): void {
    const soot = new Color('#2e2a26');
    const still = new Vector3();
    this.#air.add({ position: middle.clone().setZ(6), velocity: still, color: soot, life: 0.1, from: reach * 0.9, to: reach * 1.3, heat: 1.8, density: 1 });
    for (let i = 0; i < (isGorilla ? 14 : 18); i++) {
      const way = around(i);
      this.#air.add({
        position: middle.clone().addScaledVector(way, reach * 0.3).setZ(between(3, 5)), velocity: way.multiplyScalar(reach * between(3, 8)).setZ(0),
        color: soot, life: between(0.3, 0.5), from: reach * 0.3, to: reach * between(0.55, 0.9), drag: 7, fall: -8, heat: between(0.9, 1.35), density: 1,
      });
    }
    for (let i = 0; i < (isGorilla ? 18 : 30); i++) {
      const way = around(i);
      this.#sparks.add({
        position: middle.clone().addScaledVector(way, reach * 0.6).setZ(between(2, 5)), velocity: way.multiplyScalar(10 + 130 * Math.random() ** 2),
        color: new Color(1, between(0.35, 0.6), 0.12).multiplyScalar(between(5, 11)), life: between(0.15, 0.65), width: between(0.12, 0.2),
        trail: between(0.05, 0.1), drag: 3, fall: WEIGHT,
      });
    }
    this.#flare.flash(middle.x, middle.y, 9, new Color('#ffae62'), isGorilla ? 350 : 480, 0.35);
  }

  // Rolls out of the hole, mostly back to where the stone came from, grows and thins out.
  #dust({ vx, vy }: Flight, middle: Vector3, reach: number, pause: number, colors: Color[], isCalm: boolean): void {
    const back = new Vector3(-vx, -vy, 0).normalize();
    // Further in some directions than in others, so that the cloud is not round.
    const [wide, narrow] = [between(0, 6), between(0, 6)];
    const lobe = ({ x, y }: Vector3) => 0.85 + 0.35 * Math.sin(2 * Math.atan2(y, x) + wide) + 0.3 * Math.sin(5 * Math.atan2(y, x) + narrow);
    for (let i = 0; i < (isCalm ? 14 : 66); i++) {
      // The inner ones are slow and last longer.
      const share = Math.random() ** 1.8;
      const way = around(i);
      way.multiplyScalar(lobe(way)).addScaledVector(back, 0.3);
      this.#air.add({
        position: middle.clone().addScaledVector(way, reach * between(0.1, 0.6)).setZ(between(1.5, 7)),
        velocity: way.multiplyScalar(reach * (1.5 + 5.5 * share) * (isCalm ? 0.3 : 1)).add(new Vector3(0, between(0, 4), 0)),
        color: pick(colors), ...(i % 5 === 0 ? { density: 0.2, life: between(2, 3) } : { density: between(0.8, 1), life: pause * between(0.7, 1.05) }),
        from: reach * between(0.3, 0.55), to: reach * between(1, 2), drag: between(3, 5), fall: between(-2, 2.5), drift: between(0.4, 0.9),
      });
    }
  }

  // Small stones and dust fall from what hangs over the hole.
  #crumble(hole: readonly number[], city: CityPart, isCalm: boolean): void {
    const edge = hole.filter((cell) => cell + WIDTH < WIDTH * HEIGHT && city.solid[cell + WIDTH] === 1);
    if (edge.length === 0) return;
    for (let i = 0; i < (isCalm ? 12 : 60); i++) {
      const cell = pick(edge);
      const color = mixed(city.colorOf(cell + WIDTH), '#a89c89', 0.4);
      const position = new Vector3((cell % WIDTH) + Math.random(), Math.floor(cell / WIDTH) + 0.9, between(-3, 1));
      const wait = 0.1 + 1.3 * Math.random() ** 1.5;
      if (i % 4 === 0) {
        this.#air.add({ position, velocity: new Vector3(0, -2, 0), color, wait, life: between(0.6, 1.1), from: 0.35, to: between(0.9, 1.6), density: 0.5, drag: 2, fall: 12, drift: 0.4 });
      } else {
        this.#air.add({ kind: CRUMB, position, velocity: new Vector3(between(-1, 1), 0, between(0, 1)), color, wait, life: between(0.5, 1), from: between(0.12, 0.34), to: 0.2, drag: 0.4, fall: WEIGHT, drift: 0 });
      }
    }
  }
}
