// One World Trade Center, the Empire State Building and the Chrysler Building, in the space that Old school gives them.
// They are built far lower there than they are, so that their storeys are low too: otherwise they would look like models.
import { Color, Vector3 } from 'three';
import { KIND, Masonry, type Skin } from './masonry.ts';

// Where the gorilla stands: where the last step of the Empire State Building begins, beside it, as in Old school.
export const CLIMBER = { x: 9.5, y: 109, z: -24 };
// Around this z all three stand.
const Z = -35;
const HAZE = 0.1;

const skin = (kind: number, color: string, rest: Partial<Skin> = {}): Skin =>
  ({ kind, color: new Color(color), bay: 1, storey: 1, luck: 0.5, haze: HAZE, flood: 0, ...rest });

// A square tower step: x is the middle.
const step = (stones: Masonry, x: number, y: number, width: number, height: number, depth: number, wall: Skin, roof: Skin) =>
  stones.box({ x, y, z: Z + depth / 2, width, height, depth }, wall, roof);

// Eight long triangles of glass on a square base, a ring for antennas and a mast.
function addWorldTrade(stones: Masonry, x: number): void {
  const [base, bottom, top, height] = [14, 30, 19, 106];
  const glass = skin(KIND.facet, '#a5aaa9', { bay: 0.9, storey: 1.25, luck: 0.37 });
  const steel = skin(KIND.steel, '#9aa4ad', { flood: 0.5 });
  const dark = skin(KIND.plain, '#3a3f44');
  step(stones, x, 0, bottom, base, bottom, skin(KIND.glass, '#93a3a8', { bay: 0.75, storey: 2.8, luck: 0.2 }), dark);
  const corner = (radius: number, y: number, eighths: number) =>
    new Vector3(x + radius * Math.sin((eighths * Math.PI) / 4), y, Z + radius * Math.cos((eighths * Math.PI) / 4));
  const half = bottom / 2;
  const slim = top / 2 / Math.SQRT2;
  for (let side = 0; side < 8; side += 2) {
    const [a, b] = [corner(half * Math.SQRT2, base, side - 1), corner(half * Math.SQRT2, base, side + 1)];
    const [c, d] = [corner(top / 2, base + height, side), corner(top / 2, base + height, side + 2)];
    // A negative size stands for a triangle on its tip.
    stones.face([a, b, c], [[-half, 0], [half, 0], [0, height]], [half, height], glass);
    stones.face([b, d, c], [[0, 0], [slim, height], [-slim, height]], [-slim, height], { ...glass, luck: 0.61 });
    stones.face([c, d, corner(0, base + height, 0)], [[0, 0], [1, 0], [0, 1]], [1, 1], dark);
  }
  const roof = base + height;
  stones.tube(x, roof, Z, 5, 5, 1, dark, 16);
  for (const [up, radius] of [[1, 5.6], [1.9, 5.6]]) stones.tube(x, roof + up, Z, radius, radius, 0.5, steel, 16);
  let y = roof;
  for (const [radius, high] of [[1.25, 8], [0.95, 8], [0.7, 7], [0.42, 6], [0.2, 3.1]]) {
    stones.tube(x, y, Z, radius, radius * 0.86, high, { ...steel, kind: KIND.mast }, 8);
    stones.tube(x, y + high - 0.2, Z, radius * 1.35, radius * 1.35, 0.35, steel, 8);
    y += high;
  }
  stones.tube(x, y, Z, 0.35, 0.2, 0.4, skin(KIND.bulb, '#ff5a3c'), 6);
}

// Limestone in broad steps, with upright bands of windows, a mast for airships and an antenna.
function addEmpireState(stones: Masonry, x: number): void {
  const wall = (flood: number, luck: number) => skin(KIND.deco, '#c9bda4', { bay: 2.1, storey: 1.32, flood, luck });
  const roof = skin(KIND.plain, '#7d776b');
  const trim = skin(KIND.plain, '#d2c7b0');
  const high = skin(KIND.plain, '#d2c7b0', { flood: 0.9 });
  const steel = skin(KIND.steel, '#a9adb0', { flood: 1 });
  // From the street up: y, width, height, depth. What is narrower stands further out, so that corners are notched.
  const steps: [number, number, number, number, Skin][] = [
    [0, 46, 20, 46, wall(0, 0.11)], [20, 37, 10, 37, wall(0, 0.23)], [20, 31, 16, 34, wall(0, 0.31)], [20, 20, 20, 36, wall(0, 0.35)],
    [36, 27, 54, 22, wall(-0.55, 0.43)], [36, 23, 54, 24.5, wall(-0.55, 0.53)], [90, 23, 6, 24.5, wall(0.6, 0.55)],
    [36, 14.5, 54, 27, wall(-0.55, 0.59)], [90, 14.5, 12, 27, wall(0.6, 0.57)], [90, 24, 12, 20, wall(0.6, 0.61)],
    [102, 21, 7, 21, wall(0.9, 0.71)], [102, 12, 9, 22, wall(0.9, 0.73)], [CLIMBER.y, 14, 6, 14, wall(1, 0.83)],
  ];
  for (const [y, width, height, depth, stone] of steps) {
    step(stones, x, y, width, height, depth, stone, roof);
    step(stones, x, y + height - 0.55, width + (width < 46 ? 0.35 : 0), 0.55, depth + 0.35, y < 90 ? trim : high, roof);
  }
  // Four wings of metal around a lit shaft.
  let y = 115;
  stones.tube(x, y, Z, 2.5, 2.4, 11, skin(KIND.mast, '#c3c8ca', { flood: 2 }), 12);
  for (const [radius, height] of [[3.5, 4.5], [3.1, 7.5], [2.8, 10]]) {
    step(stones, x, y, 2 * radius, height, 1.1, steel, steel);
    step(stones, x, y, 1.1, height, 2 * radius, steel, steel);
  }
  y += 11;
  stones.tube(x, y, Z, 2.3, 2.2, 1.5, steel, 12);
  stones.tube(x, y + 1.5, Z, 2, 0.8, 2.5, steel, 12);
  y += 4;
  for (const [radius, height] of [[0.62, 7], [0.5, 6], [0.34, 5], [0.16, 3.6]]) {
    stones.tube(x, y, Z, radius, radius * 0.9, height, { ...steel, kind: KIND.mast }, 8);
    stones.tube(x, y + height - 0.3, Z, radius * 1.7, radius * 1.7, 0.3, steel, 8);
    y += height;
  }
  stones.tube(x, y, Z, 0.3, 0.2, 0.4, skin(KIND.bulb, '#ff5a3c'), 6);
}

// Half width, where the round part begins, and top of each arch of the Chrysler Building's crown, above the shaft. Then
// how far its front leans back, which is not behind the front of the next one, and how many windows it has.
const ARCHES = [
  [11, 0, 13, 0.24, 7], [9.9, 4, 20, 0.4, 7], [8.3, 9, 26.5, 0.48, 7], [6.6, 15, 32.5, 0.55, 5], [4.9, 21, 38, 0.6, 5], [3.3, 27.5, 42.5, 0.6, 3],
  [2, 33, 46.5, 0.6, 3],
];

// Four arched fronts that lean back more and more, with their vaults behind them.
function addArch(stones: Masonry, x: number, y: number, [half, spring, top, lean]: number[], metal: Skin): void {
  const rise = top - spring;
  const PARTS = 9;
  // Right edge of the arch from below to its top: place, depth of the front there, and the way out of vault and front.
  const points = Array.from({ length: PARTS + 1 }, (_, i) => {
    const angle = (Math.PI * i) / 2 / PARTS;
    const share = Math.sin(angle);
    // Just outside the vault that crosses it.
    const deep = half * Math.sqrt(1 - lean * share * share);
    return {
      across: half * Math.cos(angle), up: rise * share, deep: deep + 0.15,
      out: new Vector3(rise * Math.cos(angle), half * share, 0).normalize(),
      front: new Vector3(0, (lean * half * half * share) / rise / deep, 1).normalize(),
    };
  });
  const vault = { ...metal, kind: KIND.steel };
  for (let quarter = 0; quarter < 4; quarter++) {
    const turned = (point: Vector3) => point.applyAxisAngle(new Vector3(0, 1, 0), (quarter * Math.PI) / 2);
    const at = (across: number, up: number, deep: number) => turned(new Vector3(across, 0, deep)).add(new Vector3(x, y + spring + up, Z));
    const wall = (low: typeof points[number], high: typeof points[number]) => stones.face(
      [at(-low.across, low.up, low.deep), at(low.across, low.up, low.deep), at(high.across, high.up, high.deep), at(-high.across, high.up, high.deep)],
      [[-low.across, low.up], [low.across, low.up], [high.across, high.up], [-high.across, high.up]], [half, rise], metal,
      [low, low, high, high].map(({ front }) => turned(front.clone())));
    if (spring > 0) wall({ ...points[0], up: -Math.min(spring, 5) }, points[0]);
    points.slice(1).forEach((high, i) => {
      const low = points[i];
      wall(low, high);
      for (const side of [1, -1]) {
        const corners = [at(side * low.across, low.up, low.deep), at(side * low.across, low.up, 0), at(side * high.across, high.up, 0), at(side * high.across, high.up, high.deep)];
        const normals = [low, low, high, high].map(({ out }) => turned(new Vector3(side * out.x, out.y, 0)));
        if (side < 0) for (const list of [corners, normals]) list.reverse();
        stones.face(corners, [[0, 0], [1, 0], [1, 1], [0, 1]], [1, 1], vault, normals);
      }
    });
  }
}

// Pale brick, a crown of steel arches with windows like rays, eagles at the corners and a needle.
function addChrysler(stones: Masonry, x: number): void {
  const wall = (luck: number, flood = 0) => skin(KIND.brick, '#c4c2ba', { bay: 1.5, storey: 1.35, luck, flood });
  const middle = (luck: number, flood = 0) => skin(KIND.deco, '#c9c7bf', { bay: 1.7, storey: 1.35, luck, flood });
  const roof = skin(KIND.plain, '#6f6e6a');
  const dark = skin(KIND.plain, '#55565a');
  const steel = skin(KIND.steel, '#adb3b8', { flood: 0.25 });
  step(stones, x, 0, 36, 18, 36, wall(0.13), roof);
  step(stones, x, 18, 29, 14, 29, wall(0.27), roof);
  step(stones, x, 18, 15, 20, 30, middle(0.29), roof);
  step(stones, x, 32, 22, 54, 20.6, wall(0.41), roof);
  step(stones, x, 32, 20.6, 54, 22, wall(0.47), roof);
  step(stones, x, 32, 8.7, 54.6, 22.5, middle(0.57), roof);
  step(stones, x, 32, 22.5, 54.6, 8.7, middle(0.59), roof);
  for (const [y, width] of [[17.4, 36], [31.4, 29.4], [52, 22.3], [83.2, 22.5]]) step(stones, x, y, width, 0.6, width, dark, roof);
  for (const arch of ARCHES) addArch(stones, x, 86, arch, skin(KIND.crown, '#aab0b5', { bay: arch[4], flood: 0.3 }));
  let y = 86 + 43;
  for (const [bottom, top, height] of [[1.35, 0.75, 7], [0.75, 0.38, 7], [0.38, 0.06, 9]]) {
    stones.tube(x, y, Z, bottom, top, height, steel, 8);
    y += height;
  }
  // Eagles look out over the corners.
  const eagle = { ...steel, color: new Color('#70767b') };
  const size = 0.8;
  const [near, far] = [10, 12.9];
  for (const [side, front] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {
    const out = new Vector3(side, 0, front).normalize();
    const across = new Vector3(front, 0, -side).normalize().multiplyScalar(0.75 * size);
    const at = (away: number, up: number, aside: number) => new Vector3(x, 84 + up * size, Z).addScaledVector(out, away * Math.SQRT2).addScaledVector(across, aside);
    const quad = (...corners: Vector3[]) => stones.face(corners, [[0, 0], [1, 0], [1, 1], [0, 1]], [1, 1], eagle);
    quad(at(near, 1.7, -1), at(far, 1.1, -0.5), at(far, 1.1, 0.5), at(near, 1.7, 1));
    quad(at(far, 1.1, 0.5), at(far, 1.1, -0.5), at(far - 0.4, -0.5, -0.4), at(far - 0.4, -0.5, 0.4));
    quad(at(near, 1.7, 1), at(far, 1.1, 0.5), at(far - 0.4, -0.5, 0.4), at(near, -0.3, 1));
    quad(at(near, -0.3, -1), at(far - 0.4, -0.5, -0.4), at(far, 1.1, -0.5), at(near, 1.7, -1));
    quad(at(near, -0.3, 1), at(far - 0.4, -0.5, 0.4), at(far - 0.4, -0.5, -0.4), at(near, -0.3, -1));
  }
}

export function addLandmarks(stones: Masonry): void {
  addWorldTrade(stones, -78);
  addEmpireState(stones, 0);
  addChrysler(stones, 76);
}
