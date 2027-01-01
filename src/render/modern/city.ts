import {
  BoxGeometry, Color, DataTexture, Group, InstancedBufferAttribute, InstancedMesh, type IUniform, LinearFilter, Matrix4,
  MeshBasicMaterial, type MeshStandardMaterial, RedFormat, Vector3, Vector4,
} from 'three';
import { type Building, HEIGHT, random, type Round, WIDTH } from '../../sim.ts';
import { DEPTH } from '../city.ts';
import type { Sky } from '../sky.ts';
import { ATTRIBUTES, HELPERS, LOTS, PAINT, TOP, VARYINGS, VERTEX } from './facade.ts';
import { type Matter, MatterColor } from './rubble.ts';
import { lightAt } from './sky.ts';
import { createSurface, type WallPhotos } from './surface.ts';

const REACH = 5; // cells around a hole that it damages
const ACROSS = 24; // z of the houses on the other side of the street
const OPPOSITE = 22;

// Sizes in metres. bay and storey are stretched a little, so that they fill the building. trim is stone and cornices, for
// glass the glass. matter is what the walls are made of. facade.ts knows the kinds by their place in this list.
const KINDS = [
  { name: 'brick', matter: 'brick', bay: 3.3, storey: 3.5, ground: 5, margin: 1.6, pane: [1.4, 2, 0.9], walls: ['#7d4a3a', '#6d4536', '#84563f'], trims: ['#a89c86', '#968c7c'] },
  { name: 'piers', matter: 'plaster', bay: 3, storey: 3.9, ground: 6.5, margin: 2.2, pane: [1.6, 2.5, 0.9], walls: ['#b0a48d', '#a39a8a'], trims: ['#b5a88f', '#a79d8b'] },
  { name: 'ribbon', matter: 'concrete', bay: 6.2, storey: 3.8, ground: 6, margin: 0.8, pane: [6, 1.9, 1.1], walls: ['#8f8a80', '#9c958a'], trims: ['#8a867d', '#77746d'] },
  { name: 'glass', matter: 'glass', bay: 1.6, storey: 4, ground: 6.5, margin: 0.3, pane: [1.5, 2.9, 0.95], walls: ['#5a6366', '#4c5558'], trims: ['#717c7f', '#7b827e'] },
  { name: 'loft', matter: 'brick', bay: 4.4, storey: 4.3, ground: 5.5, margin: 1.8, pane: [3.2, 2.8, 0.9], walls: ['#a08660', '#8d7354', '#94806a'], trims: ['#8b7c66', '#a3967f'] },
  { name: 'plain', matter: 'plaster', bay: 4, storey: 3.1, ground: 4.8, margin: 1.2, pane: [2.3, 1.6, 0.9], walls: ['#a9a59a', '#8d9192', '#b0a692'], trims: ['#8e8a80', '#9c978b'] },
] satisfies (Record<string, unknown> & { matter: Matter })[];
// Neighbours that differ as much as possible.
const ORDER = [0, 3, 1, 4, 2, 5];
const WINDOW = '#56636a';
const RUBBLE = '#8b857b';

interface Lot extends Building {
  kind: number;
  luck: number;
  bay: number;
  storey: number;
  ground: number;
  margin: number;
  pane: { width: number; height: number; sill: number };
  wall: Color;
  trim: Color;
}

// The facade of each building: always the same for the same round.
function designs(buildings: Building[]): Lot[] {
  const next = random(buildings.reduce((sum, { width, height }) => sum * 31 + width * 7 + height, 7) % 2 ** 31);
  const first = Math.floor(next() * ORDER.length);
  const pick = (colors: string[]) => new Color(colors[Math.floor(next() * colors.length)]);
  return buildings.map((building, i) => {
    const kind = ORDER[(first + i) % ORDER.length];
    const { bay, storey, ground, margin, pane: [width, height, sill], walls, trims } = KINDS[kind];
    const across = building.width - 2 * margin;
    const up = building.height - ground - TOP;
    const wide = across / Math.round(across / bay);
    return {
      ...building, kind, luck: next(), ground, margin, bay: wide, storey: up / Math.round(up / storey),
      pane: { width: width + wide - bay, height, sill }, wall: pick(walls), trim: pick(trims),
    };
  });
}

// The same windows as in facade.ts.
function isWindow({ width, height, bay, storey, ground, margin, pane }: Lot, x: number, y: number): boolean {
  const [across, up] = [x - margin, y - ground];
  if (across < 0 || up < 0 || across >= width - 2 * margin || y >= height - TOP) return false;
  const [inBay, inStorey] = [across % bay, up % storey];
  return Math.abs(inBay - bay / 2) < pane.width / 2 && inStorey > pane.sill && inStorey < pane.sill + pane.height;
}

// The buildings as drawn: one box per solid cell, with the front faces in the plane z = 0.
export class City {
  readonly mesh = new Group();
  readonly cells: InstancedMesh<BoxGeometry, MeshStandardMaterial>;
  // What is left, as far as drawing has come. The match itself may already be further.
  readonly solid: Uint8Array;
  readonly #lots: Lot[];
  readonly #instance = new Int32Array(WIDTH * HEIGHT);
  // How much each cell suffered from holes near it, from 0 to 255.
  readonly #harm = new DataTexture(new Uint8Array(WIDTH * HEIGHT), WIDTH, HEIGHT, RedFormat);
  readonly #uniforms: Record<'uSun' | 'uLit' | 'uLamps', IUniform>;
  // Houses across the street, behind the camera. Only their shadows are seen.
  readonly #opposite: InstancedMesh<BoxGeometry, MeshBasicMaterial>;
  readonly #roofs: { x: number; width: number; share: number }[];

  constructor({ solid, buildings }: Round, photos: WallPhotos) {
    this.solid = solid.slice();
    this.#lots = designs(buildings);
    const lots = Array.from({ length: LOTS }, (_, i) => this.#lots[Math.min(i, this.#lots.length - 1)]);
    this.#harm.magFilter = this.#harm.minFilter = LinearFilter;
    this.#harm.needsUpdate = true;
    this.#uniforms = { uSun: { value: new Vector3(0, 0, 1) }, uLit: { value: 0 }, uLamps: { value: 0 } };
    const material = createSurface({
      ...this.#uniforms,
      uBrick: photos.brick, uBrickRelief: photos.brickRelief, uBrickFinish: photos.brickFinish,
      uConcrete: photos.concrete, uConcreteRelief: photos.concreteRelief, uConcreteFinish: photos.concreteFinish,
      uPlaster: photos.plaster, uPlasterRelief: photos.plasterRelief, uPlasterFinish: photos.plasterFinish,
      uHarm: { value: this.#harm },
      uLots: { value: lots.map(({ x, width, height, luck }) => new Vector4(x, width, height, luck)) },
      uGrids: { value: lots.map(({ bay, storey, ground, margin }) => new Vector4(bay, storey, ground, margin)) },
      uPanes: { value: lots.map(({ pane: { width, height, sill }, kind }) => new Vector4(width, height, sill, kind)) },
      uWalls: { value: lots.map(({ wall }) => wall) },
      uTrims: { value: lots.map(({ trim }) => trim) },
    }, { helpers: HELPERS, paint: PAINT, varyings: VARYINGS, attributes: ATTRIBUTES, vertex: VERTEX });

    const count = solid.reduce((sum, cell) => sum + cell, 0);
    const geometry = new BoxGeometry(1, 1, DEPTH);
    this.cells = new InstancedMesh(geometry, material, count);
    const lotOf = new Float32Array(count);
    const matrix = new Matrix4();
    let next = 0;
    this.#lots.forEach(({ x, width, height }, lot) => {
      for (let cell = 0; cell < width * height; cell++) {
        const [column, y] = [x + (cell % width), Math.floor(cell / width)];
        if (!solid[y * WIDTH + column]) continue;
        this.cells.setMatrixAt(next, matrix.makeTranslation(column + 0.5, y + 0.5, -DEPTH / 2));
        lotOf[next] = lot;
        this.#instance[y * WIDTH + column] = next++;
      }
    });
    geometry.setAttribute('building', new InstancedBufferAttribute(lotOf, 1));
    this.cells.castShadow = this.cells.receiveShadow = true;

    const luck = random(buildings.length * 1000 + buildings[0].height);
    this.#roofs = Array.from({ length: OPPOSITE }, (_, i) => ({ x: -170 + i * 30 + 8 * luck(), width: 18 + 11 * luck(), share: luck() }));
    this.#opposite = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial({ colorWrite: false, depthWrite: false }), OPPOSITE);
    this.#opposite.castShadow = true;
    for (const mesh of [this.cells, this.#opposite]) mesh.frustumCulled = false;
    this.mesh.add(this.cells, this.#opposite);
  }

  paint(sky: Sky): void {
    const { direction, lamps } = lightAt(sky);
    this.#uniforms.uSun.value.copy(direction);
    this.#uniforms.uLit.value = sky.lit;
    this.#uniforms.uLamps.value = lamps;
    // High enough for their shadows to cover the lowest storeys at every hour, and no roof with a gorilla on it.
    const matrix = new Matrix4();
    const rise = (ACROSS * direction.y) / direction.z;
    this.#roofs.forEach(({ x, width, share }, i) => {
      const height = 5 + 25 * share * share + rise;
      this.#opposite.setMatrixAt(i, matrix.makeScale(width, height, 10).setPosition(x, height / 2, ACROSS + 5));
    });
    this.#opposite.instanceMatrix.needsUpdate = true;
  }

  // For a piece that flies off: glass, the wall of its building, or what was behind it.
  colorOf(cell: number): MatterColor {
    const [x, y] = [cell % WIDTH, Math.floor(cell / WIDTH)];
    const lot = this.#lots.findLast((lot) => lot.x <= x)!;
    if (isWindow(lot, x + 0.5 - lot.x, y + 0.5)) return new MatterColor(WINDOW, 'glass');
    return (x * 7 + y * 5) % 3 === 0 ? new MatterColor(RUBBLE, 'concrete') : new MatterColor(lot.wall, KINDS[lot.kind].matter);
  }

  remove(cells: number[]): void {
    const harm = this.#harm.image.data as Uint8Array;
    const nothing = new Matrix4().makeScale(0, 0, 0);
    for (const cell of cells) {
      this.solid[cell] = 0;
      this.cells.setMatrixAt(this.#instance[cell], nothing);
      const [x, y] = [cell % WIDTH, Math.floor(cell / WIDTH)];
      for (let up = Math.max(0, y - REACH); up <= Math.min(HEIGHT - 1, y + REACH); up++) {
        for (let across = Math.max(0, x - REACH); across <= Math.min(WIDTH - 1, x + REACH); across++) {
          const near = 1 - Math.hypot(up - y, across - x) / REACH;
          const at = up * WIDTH + across;
          harm[at] = Math.max(harm[at], 255 * near);
        }
      }
    }
    this.cells.instanceMatrix.needsUpdate = this.#harm.needsUpdate = true;
  }

  dispose(): void {
    for (const mesh of [this.cells, this.#opposite]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
      mesh.dispose();
    }
    this.#harm.dispose();
  }
}
