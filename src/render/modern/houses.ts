// The ordinary houses of the skyline, in three rows behind a quay. Always the same city.
import { Color, Vector3 } from 'three';
import { random } from '../../sim.ts';
import { HALF_WIDTH, TOWERS_HEIGHT } from '../skyline.ts';
import { type Block, KIND, Masonry, type Skin } from './masonry.ts';

// The middle part. To both sides of it stand more houses, up to HALF_WIDTH, for very wide windows.
const MIDDLE = 520;
// Nearest first. storey is lower further away, so that the city looks deeper than it is. gap is the chance of a free
// place, haze the share of the colour of the air.
const ROWS = [
  { z: 0, depth: 14, from: 11, to: 30, wide: [7, 20], storey: 1.75, gap: 0.06, haze: 0.02 },
  { z: -46, depth: 15, from: 22, to: 47, wide: [9, 21], storey: 1.8, gap: 0.04, haze: 0.2 },
  { z: -80, depth: 16, from: 32, to: 62, wide: [8, 18], storey: 1.5, gap: 0.04, haze: 0.4 },
];
// No front of the first row stands further back.
export const ROW_BACK = -2;
export const WATER_EDGE = 8; // z of the quay's wall
const QUAY_HEIGHT = 3;
export const PAVEMENT = QUAY_HEIGHT - 0.35;
// Metres between two lamps on the quay. skyline-facade.ts puts their light there too.
export const LAMP_GAP = 15;

// bay and storey are shares of the storey of the row. more is how many steps back a high house may have.
const KINDS = [
  { kind: KIND.brick, share: 0.36, bay: 1, storey: 1, more: 1, walls: ['#7d4a3a', '#6b4337', '#8a5b45', '#a08263', '#94755c', '#b3a58c'], trims: ['#a89c86', '#8f8473'] },
  { kind: KIND.piers, share: 0.24, bay: 1.05, storey: 1.1, more: 3, walls: ['#b5a88f', '#a39a8a', '#beb49f', '#998c78'], trims: ['#c2b69e', '#aca08a'] },
  { kind: KIND.ribbon, share: 0.12, bay: 2.2, storey: 1.1, more: 1, walls: ['#9a948a', '#a9a398', '#85827b'], trims: ['#8f8b82'] },
  { kind: KIND.glass, share: 0.18, bay: 0.62, storey: 1.15, more: 0, walls: ['#6f8087', '#5b6a70', '#7d8c8c', '#4c5558', '#6b6a5e'], trims: ['#5a6064'] },
  { kind: KIND.brick, share: 0.1, bay: 1.35, storey: 0.95, more: 0, walls: ['#bdb9ae', '#a7a69f', '#c4bda9'], trims: ['#a19c90'] },
];
const TAR = '#4c4a47';
const ZINC = '#8b8f91';
const WOOD = '#5e4636';

class Town {
  readonly #stones: Masonry;
  readonly #next: () => number;

  constructor(stones: Masonry, seed: number) {
    this.#stones = stones;
    this.#next = random(seed);
  }

  #between = (from: number, to: number) => from + this.#next() * (to - from);
  #pick = <Item>(items: readonly Item[]) => items[Math.floor(this.#next() * items.length)];

  // From one x to another, in either direction. Returns where the last house ends.
  addRow({ z, depth, from, to, wide, storey, gap, haze }: (typeof ROWS)[number], start: number, end: number): number {
    const way = Math.sign(end - start);
    let edge = start;
    while (edge * way < end * way) {
      const width = this.#between(wide[0], wide[1]);
      const x = edge + (way * width) / 2;
      edge += way * (width + 0.15);
      if (this.#next() < gap) continue;
      // Few are very high, and those are slim.
      const height = from + (to - from) * this.#next() ** (width < 14 ? 0.9 : 1.7);
      let turn = this.#next();
      const design = KINDS.find(({ share }) => (turn -= share) < 0) ?? KINDS[0];
      const skin = {
        kind: design.kind, color: new Color(this.#pick(design.walls)).multiplyScalar(this.#between(0.85, 1.1)), luck: this.#next(), haze, flood: 0,
        bay: design.bay * storey * this.#between(0.9, 1.15), storey: design.storey * storey * this.#between(0.92, 1.1),
      };
      const trim = { ...skin, kind: KIND.plain, color: new Color(this.#pick(design.trims)) };
      this.#addHouse({ x, y: 0, z: z - this.#between(0, 1.2), width, height, depth }, skin, trim, design.more);
    }
    return edge;
  }

  // The upper part of a high house steps back, up to `more` times.
  #addHouse(house: Block, skin: Skin, trim: Skin, more: number): void {
    const roof = { ...trim, color: new Color(TAR) };
    const isSteep = more > 0 && house.height > 19 && house.width > 11 && this.#next() < 0.75;
    if (!isSteep) {
      this.#stones.box(house, skin, roof);
      const out = skin.kind === KIND.glass ? 0.08 : 0.35;
      const high = skin.kind === KIND.glass ? 0.5 : this.#between(0.45, 1);
      this.#stones.box({ ...house, y: house.y + house.height - high, z: house.z + out, width: house.width + 2 * Math.min(out, 0.07), height: high, depth: house.depth + 2 * out }, trim, roof);
      this.#addRoof({ ...house, y: house.y + house.height, height: TOWERS_HEIGHT - house.y - house.height }, skin, trim);
      return;
    }
    const low = house.height * this.#between(0.5, 0.75);
    this.#stones.box({ ...house, height: low }, skin, roof);
    this.#stones.box({ ...house, y: house.y + low - 0.5, z: house.z + 0.2, width: house.width + 0.1, height: 0.5, depth: house.depth + 0.4 }, trim, roof);
    const back = this.#between(1, 2);
    this.#addHouse({
      ...house, y: house.y + low, z: house.z - back, width: house.width - 2 * back, height: house.height - low, depth: house.depth - 2 * back,
    }, { ...skin, luck: (skin.luck * 7.3) % 1 }, trim, house.width - 2 * back > 9 ? more - 1 : 0);
  }

  // What stands on a roof. height is how much room there is.
  #addRoof({ x, y, z, width, height, depth }: Block, wall: Skin, trim: Skin): void {
    const metal = { ...trim, color: new Color(ZINC) };
    const aside = (share: number) => x + this.#between(-share, share) * width;
    const size = Math.min(1, height / 8) * (wall.haze > 0.1 ? 0.8 : 1);
    if (wall.kind === KIND.glass || wall.kind === KIND.ribbon) {
      // Machines behind a screen.
      this.#stones.box({ x, y, z: z - 1.5, width: width * 0.72, height: 2.6 * size, depth: depth - 4 }, metal, { ...trim, color: new Color(TAR) });
      if (this.#next() < 0.4) this.#stones.box({ x: aside(0.2), y: y + 2.6 * size, z: z - 5, width: 0.22, height: 4.5 * size, depth: 0.22 }, metal);
    } else {
      // Where the stairs and the lift end.
      this.#stones.box({ x: aside(0.22), y, z: z - 3, width: this.#between(2.6, 5), height: this.#between(1.8, 3) * size, depth: 5 }, { ...wall, kind: KIND.plain }, { ...trim, color: new Color(TAR) });
      if (this.#next() < 0.55) this.#addTank(aside(0.3), y, z - this.#between(2.4, 4), size, trim);
      if (this.#next() < 0.5) this.#stones.box({ x: aside(0.42), y, z: z - 1.5, width: 0.8, height: 2.2 * size, depth: 0.8 }, { ...wall, kind: KIND.plain });
    }
    for (let i = this.#between(0, 4); i > 1; i--) {
      this.#stones.box({ x: aside(0.38), y, z: z - this.#between(1, 3), width: this.#between(0.8, 1.9), height: this.#between(0.6, 1.1) * size, depth: 1.2 }, metal);
    }
  }

  // A barrel with a pointed roof on iron legs.
  #addTank(x: number, y: number, z: number, size: number, trim: Skin): void {
    const iron = { ...trim, color: new Color('#2c2826') };
    const wood = { ...trim, color: new Color(WOOD).multiplyScalar(this.#between(0.7, 1.3)) };
    const radius = 1.25 * size;
    for (const [left, front] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {
      this.#stones.box({ x: x + left * radius * 0.7, y, z: z + front * radius * 0.7, width: 0.2, height: 1.9 * size, depth: 0.2 }, iron);
    }
    this.#stones.box({ x, y: y + 1.75 * size, z: z + radius * 0.9, width: radius * 1.8, height: 0.2, depth: radius * 1.8 }, iron);
    this.#stones.tube(x, y + 1.9 * size, z, radius, radius * 0.94, 2.5 * size, wood, 10);
    this.#stones.tube(x, y + 4.4 * size, z, radius * 1.1, 0, 1.1 * size, { ...wood, color: new Color('#4a4642') }, 10);
  }

  // A wall of stone with a walk on top, a railing and lamps, and the ground on which the houses stand.
  addQuay(): void {
    const stone: Skin = { kind: KIND.quay, color: new Color('#8d8878'), bay: 2.2, storey: 0.7, luck: 0.3, haze: 0, flood: 0 };
    const iron = { ...stone, kind: KIND.plain, color: new Color('#23282a') };
    const walk = { ...stone, kind: KIND.plain, color: new Color('#827d72') };
    const edge = { ...stone, kind: KIND.plain, color: new Color('#a59f90') };
    const side = (HALF_WIDTH + MIDDLE) / 2;
    for (const [x, width] of [[0, 2 * MIDDLE], [-side, HALF_WIDTH - MIDDLE], [side, HALF_WIDTH - MIDDLE]]) {
      this.#stones.box({ x, y: -3, z: WATER_EDGE, width, height: 3 + PAVEMENT, depth: WATER_EDGE }, stone, walk);
      this.#stones.box({ x, y: PAVEMENT, z: WATER_EDGE + 0.15, width, height: 0.35, depth: 0.9 }, edge);
      this.#stones.box({ x, y: -3, z: 0, width, height: 4, depth: 110 }, { ...iron, color: new Color(TAR) });
      for (const up of [0.5, 1.05]) this.#stones.box({ x, y: QUAY_HEIGHT + up, z: WATER_EDGE - 0.2, width, height: 0.1, depth: 0.1 }, iron);
    }
    for (let x = -HALF_WIDTH; x < HALF_WIDTH; x += 2.5) {
      this.#stones.box({ x, y: QUAY_HEIGHT, z: WATER_EDGE - 0.2, width: 0.13, height: 1.15, depth: 0.13 }, iron);
    }
    const light = { ...stone, kind: KIND.bulb, color: new Color('#ffd9a0') };
    for (let x = -Math.floor(HALF_WIDTH / LAMP_GAP) * LAMP_GAP; x < HALF_WIDTH; x += LAMP_GAP) {
      this.#stones.box({ x, y: QUAY_HEIGHT, z: WATER_EDGE - 1.2, width: 0.18, height: 3.7, depth: 0.18 }, iron);
      this.#stones.tube(x, QUAY_HEIGHT + 3.7, WATER_EDGE - 1.3, 0.3, 0.36, 0.6, light, 8);
      this.#stones.tube(x, QUAY_HEIGHT + 4.3, WATER_EDGE - 1.3, 0.46, 0.1, 0.25, iron, 8);
    }
  }
}

export function addHouses(stones: Masonry): void {
  const town = new Town(stones, 1931);
  const ends = ROWS.map((row) => town.addRow(row, -MIDDLE, MIDDLE));
  town.addQuay();
  // With numbers of its own, so that the middle stays as it is.
  const outskirts = new Town(stones, 1932);
  ROWS.forEach((row, i) => {
    outskirts.addRow(row, -MIDDLE, -HALF_WIDTH);
    outskirts.addRow(row, ends[i], HALF_WIDTH);
  });
}

// Trees along the quay, in groups with gaps: flat pictures that face the water.
export function addTrees(trees: Masonry): void {
  const next = random(7);
  const addTree = (x: number) => {
    if (Math.sin(x * 0.045) + Math.sin(x * 0.11 + 1) < -0.5) return;
    const [height, z] = [3.6 + 2.6 * next(), 2.2 + 2.4 * next()];
    const half = height * (0.36 + 0.14 * next());
    const color = new Color('#4b5a34').lerp(new Color('#6b6336'), next()).multiplyScalar(0.8 + 0.4 * next());
    trees.face(
      [[-half, 0], [half, 0], [half, height], [-half, height]].map(([across, up]) => new Vector3(x + across, QUAY_HEIGHT - 0.4 + up, z)),
      [[-half, 0], [half, 0], [half, height], [-half, height]], [half, height],
      { kind: KIND.tree, color, bay: 1, storey: 1, luck: next(), haze: 0, flood: 0 });
  };
  for (let x = -MIDDLE; x < HALF_WIDTH; x += 2.2 + 3.2 * next()) addTree(x);
  for (let x = -MIDDLE - 4; x > -HALF_WIDTH; x -= 2.2 + 3.2 * next()) addTree(x);
}
