import {
  BoxGeometry, BufferGeometry, Color, CylinderGeometry, Float32BufferAttribute, Group, InstancedMesh, Matrix4, Mesh,
  MeshBasicMaterial, MeshLambertMaterial, PlaneGeometry,
} from 'three';
import { random } from '../sim.ts';
import { LIT, UNLIT, WALLS } from './city.ts';
import { Gorilla } from './gorilla.ts';
import { blend, type Sky } from './sky.ts';

// Distances in here are the skyline's own metres: x = 0 is the middle of the landmarks, y = 0 the water.
// The space that the landmarks need.
export const LANDMARKS_WIDTH = 224;
export const LANDMARKS_HEIGHT = 158;
// Roofs of ordinary towers stay below this.
export const TOWERS_HEIGHT = 66;

// The city reaches so far to both sides.
export const HALF_WIDTH = 620;
const ROWS = [
  // Nearest first. gap is the chance of a free place, haze the share of the colour of the air.
  { z: 0, depth: 14, from: 12, to: 27, gap: 0.12, haze: 0 },
  { z: -42, depth: 16, from: 26, to: 48, gap: 0.05, haze: 0.22 },
  { z: -76, depth: 16, from: 40, to: TOWERS_HEIGHT, gap: 0.05, haze: 0.5 },
];
const LANDMARKS_Z = -20;
// The plane around which the fronts of the landmarks are placed, each half its width further forward.
const LANDMARKS_FRONT = LANDMARKS_Z - 15;
const WAVES = 260;
const WATER_DEPTH = 420;

const LIMESTONE = new Color('#d8c8a4');
const STEEL = new Color('#b9c6d6');
const GLASS = new Color('#5f9fc4');
const WOOD = new Color('#8a5a3c');
export const QUAY = new Color('#4a4f5c');

interface Block { x: number; y: number; z: number; width: number; height: number; depth: number; color: Color; haze: number }
interface Pane { x: number; y: number; z: number; width: number; height: number; haze: number; turn: number }

// A prism with four sides whose top may have another width and may be turned by an eighth.
function tapered(bottom: number, top: number, height: number, isTurned = false): BufferGeometry {
  if (!isTurned) return new CylinderGeometry(top / Math.SQRT2, bottom / Math.SQRT2, height, 4, 1, true).rotateY(Math.PI / 4).toNonIndexed();
  const corner = (radius: number, y: number, eighths: number) =>
    [radius * Math.sin((eighths * Math.PI) / 4), y - height / 2, radius * Math.cos((eighths * Math.PI) / 4)];
  const points: number[][] = [];
  for (let i = 0; i < 8; i += 2) {
    const [a, b] = [corner(bottom / Math.SQRT2, 0, i - 1), corner(bottom / Math.SQRT2, 0, i + 1)];
    const [c, d] = [corner(top / 2, height, i), corner(top / 2, height, i + 2)];
    points.push(a, b, c, b, d, c);
  }
  return new BufferGeometry().setAttribute('position', new Float32BufferAttribute(points.flat(), 3));
}

// New York from the water: three landmarks between ordinary towers. The page behind all forms, and far behind the city
// of a match. Always the same.
export class Skyline extends Group {
  readonly #next = random(1931);
  readonly #blocks: Block[] = [];
  readonly #panes: Pane[] = [];
  readonly #faces: { mesh: Mesh<BufferGeometry, MeshLambertMaterial>; color: Color }[] = [];
  readonly #walls: InstancedMesh;
  readonly #windows: InstancedMesh;
  readonly #water = new Mesh(new PlaneGeometry(4 * HALF_WIDTH, WATER_DEPTH), new MeshBasicMaterial());
  readonly #waves = new InstancedMesh(new PlaneGeometry(), new MeshBasicMaterial(), WAVES);
  readonly #wavePlaces = Array.from({ length: WAVES }, () => (
    // More of them far away, where they look smaller.
    { x: this.#between(-HALF_WIDTH, HALF_WIDTH) / 2, z: 12 + 190 * this.#next() ** 1.6, width: this.#between(5, 16), turn: this.#next() }
  ));
  readonly #gorilla = new Gorilla(0);
  #time = 0;

  constructor() {
    super();
    for (const row of ROWS) this.#addRow(row);
    this.#addWorldTrade(-78);
    this.#addEmpireState(0);
    this.#addChrysler(76);
    this.#block(0, -60, 8, 2 * HALF_WIDTH, 63, 4, QUAY, 0);
    this.#block(0, -60, 4, 2 * HALF_WIDTH, 61, 110, QUAY, 0.1);

    this.#walls = new InstancedMesh(new BoxGeometry(), new MeshLambertMaterial(), this.#blocks.length);
    this.#windows = new InstancedMesh(new PlaneGeometry(), new MeshBasicMaterial(), this.#panes.length);
    const matrix = new Matrix4();
    this.#blocks.forEach(({ x, y, z, width, height, depth }, i) => {
      matrix.makeScale(width, height, depth).setPosition(x, y + height / 2, z - depth / 2);
      this.#walls.setMatrixAt(i, matrix);
    });
    this.#panes.forEach(({ x, y, z, width, height }, i) => {
      this.#windows.setMatrixAt(i, matrix.makeScale(width, height, 1).setPosition(x, y, z + 0.15));
    });
    this.#water.rotation.x = -Math.PI / 2;
    this.#water.position.set(0, 0, 8 + WATER_DEPTH / 2);
    for (const mesh of [this.#walls, this.#windows, this.#waves]) mesh.frustumCulled = false;
    this.add(this.#walls, this.#windows, this.#water, this.#waves, this.#gorilla);
  }

  #between(from: number, to: number): number {
    return from + this.#next() * (to - from);
  }

  // x is the middle, y the bottom and z the front.
  #block(x: number, y: number, z: number, width: number, height: number, depth: number, color: Color, haze: number): void {
    this.#blocks.push({ x, y, z, width, height, depth, color, haze });
  }

  // Windows in the middle of a wall, `across` and `up` metres apart.
  #addWindows(x: number, y: number, z: number, width: number, height: number, haze: number, across = 4, up = 4.4): void {
    const columns = Math.floor((width - 1.4) / across);
    const rows = Math.floor((height - 2) / up);
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        this.#panes.push({
          x: x + (column - (columns - 1) / 2) * across, y: y + height - 3 - row * up, z,
          width: across * 0.5, height: up * 0.5, haze, turn: this.#next(),
        });
      }
    }
  }

  #addRow({ z, depth, from, to, gap, haze }: (typeof ROWS)[number]): void {
    for (let left = -HALF_WIDTH; left < HALF_WIDTH;) {
      const width = Math.round(this.#between(13, 25));
      const x = left + width / 2;
      left += width;
      if (this.#next() < gap) continue;
      const color = WALLS[Math.floor(this.#next() * WALLS.length)];
      const height = Math.round(this.#between(from, to - 8));
      this.#block(x, 0, z, width - 0.6, height, depth, color, haze);
      this.#addWindows(x, 0, z, width, height, haze);
      this.#addRoof(x, height, z, width, depth, color, haze);
    }
  }

  // A smaller storey, a water tank, a mast, or nothing.
  #addRoof(x: number, y: number, z: number, width: number, depth: number, color: Color, haze: number): void {
    const kind = this.#next();
    const aside = this.#between(-0.2, 0.2) * width;
    if (kind < 0.3) {
      this.#block(x, y, z - 2, width * 0.6, 6, depth - 4, color, haze);
      this.#addWindows(x, y, z - 2, width * 0.6, 6.4, haze);
    } else if (kind < 0.6) {
      for (const leg of [-1.5, 1.5]) this.#block(x + aside + leg, y, z - 4, 0.6, 2.4, 0.6, WOOD, haze);
      this.#block(x + aside, y + 2.4, z - 2, 4.6, 3.6, 4.6, WOOD, haze);
      this.#block(x + aside, y + 6, z - 3, 2.4, 1.2, 2.4, WOOD, haze);
    } else if (kind < 0.75) this.#block(x + aside, y, z - 5, 0.8, 8, 0.8, QUAY, haze);
  }

  #addFaces(geometry: BufferGeometry, x: number, y: number, height: number, color: Color): void {
    geometry.computeVertexNormals();
    const mesh = new Mesh(geometry, new MeshLambertMaterial());
    mesh.position.set(x, y + height / 2, LANDMARKS_FRONT);
    this.#faces.push({ mesh, color });
    this.add(mesh);
  }

  // Eight long triangles on a square base, and a mast.
  #addWorldTrade(x: number): void {
    const [base, bottom, top, height] = [14, 30, 19, 106];
    this.#block(x, 0, LANDMARKS_Z, bottom, base, bottom, GLASS, 0);
    this.#addFaces(tapered(bottom, top, height, true), x, base, height, GLASS);
    for (let y = base + 3; y < base + height - 3; y += 4.4) {
      const share = (y - base) / height;
      const width = bottom + (top - bottom) * share;
      this.#addWindows(x, y - 3.5, LANDMARKS_FRONT + width / 2, width - 1, 6.5, 0);
    }
    const roof = base + height;
    this.#block(x, roof, LANDMARKS_Z - 10, 11, 2.5, 11, STEEL, 0);
    this.#block(x, roof + 2.5, LANDMARKS_Z - 14, 2.2, 14, 2.2, STEEL, 0);
    this.#block(x, roof + 16.5, LANDMARKS_Z - 14.5, 1.1, 16, 1.1, STEEL, 0);
  }

  // Broad steps, a stub for airships and an antenna.
  #addEmpireState(x: number): void {
    const steps = [[46, 20], [37, 16], [27, 66], [21, 7], [14, 6]];
    let y = 0;
    for (const [width, height] of steps) {
      const z = LANDMARKS_FRONT + width / 2;
      this.#block(x, y, z, width, height, width, LIMESTONE, 0);
      this.#addWindows(x, y, z, width, height + 0.5, 0, 3.2, 4.4);
      y += height;
    }
    // The gorilla stands where the last step begins, beside it.
    this.#gorilla.position.set(x + 9.5, y - steps[steps.length - 1][1], LANDMARKS_Z - 4);
    for (const [width, height] of [[7, 11], [4.4, 4], [1.5, 22]]) {
      this.#block(x, y, LANDMARKS_FRONT + width / 2, width, height, width, STEEL, 0);
      y += height;
    }
  }

  // A slim shaft, a crown of arches that gets ever steeper, and a needle.
  #addChrysler(x: number): void {
    let y = 0;
    for (const [width, height] of [[36, 18], [29, 14], [22, 54]]) {
      const z = LANDMARKS_FRONT + width / 2;
      this.#block(x, y, z, width, height, width, STEEL, 0);
      this.#addWindows(x, y, z, width, height - 2, 0, 3.4, 4.4);
      y += height;
    }
    // The eagles at the corners.
    this.#block(x, y - 3, LANDMARKS_Z - 3, 27, 2, 23, STEEL, 0);
    const crown = [[22, 0], [19.4, 7], [16, 14], [12.2, 21], [8.6, 28], [5.2, 35], [2.4, 43], [0.4, 66]];
    crown.slice(1).forEach(([width, top], i) => {
      const [below, bottom] = crown[i];
      // Each arch stands back a little from the one below.
      this.#addFaces(tapered(below, width + (i < 5 ? 1.4 : 0), top - bottom), x, y + bottom, top - bottom, STEEL);
      // Narrow windows that follow the arches.
      const count = Math.max(0, 5 - i);
      for (let window = 0; window < count; window++) {
        const aside = window - (count - 1) / 2;
        this.#panes.push({
          x: x + aside * 3.4, y: y + bottom + 3.8 - Math.abs(aside) * 1.1, z: LANDMARKS_FRONT + below / 2,
          width: 1.5, height: 3.6, haze: 0, turn: this.#next() * 0.4,
        });
      }
    });
  }

  // far: in the background of a match, in the colours of the air.
  paint({ colors, lit }: Sky, far: boolean): void {
    const color = new Color();
    const wall = (base: Color, haze: number) => blend(color.copy(base).multiply(colors.walls), colors.haze, far ? 0.8 + haze * 0.3 : haze);
    this.#blocks.forEach(({ color: base, haze }, i) => this.#walls.setColorAt(i, wall(base, haze)));
    for (const { mesh, color: base } of this.#faces) mesh.material.color.copy(wall(base, 0));
    // Thousands of windows, but only one pair of colours for each haze.
    const panes = new Map<number, { bright: Color; dark: Color }>();
    this.#panes.forEach(({ haze, turn }, i) => {
      let pane = panes.get(haze);
      if (pane === undefined) {
        pane = { bright: blend(LIT, colors.haze, far ? 0.65 + haze * 0.5 : haze * 0.7), dark: wall(UNLIT, haze) };
        panes.set(haze, pane);
      }
      this.#windows.setColorAt(i, turn < lit ? pane.bright : pane.dark);
    });
    this.#walls.instanceColor!.needsUpdate = this.#windows.instanceColor!.needsUpdate = true;

    this.#water.visible = this.#waves.visible = this.#gorilla.visible = !far;
    const water = blend(colors.top, colors.horizon, 0.3).multiplyScalar(0.55);
    this.#water.material.color.copy(water);
    const wave = blend(water, colors.horizon, 0.45);
    const reflection = blend(water, LIT, 0.7);
    this.#wavePlaces.forEach(({ turn }, i) => this.#waves.setColorAt(i, turn < lit - 0.3 ? reflection : wave));
    this.#waves.instanceColor!.needsUpdate = true;
  }

  // The water moves, and the gorilla waves now and then.
  update(seconds: number, reducedMotion: boolean): void {
    if (reducedMotion && this.#time > 0) return;
    this.#time += seconds;
    const matrix = new Matrix4();
    this.#wavePlaces.forEach(({ x, z, width, turn }, i) => {
      const swell = Math.sin(this.#time * 0.5 + turn * 40);
      matrix.makeScale(width * (1 + swell * 0.3), 0.6, 1).setPosition(x + swell * 2, 0.4, 8 + z);
      this.#waves.setMatrixAt(i, matrix);
    });
    this.#waves.instanceMatrix.needsUpdate = true;
    this.#gorilla.raised = this.#time % 7 < 1.4;
    this.#gorilla.update(seconds);
  }
}
