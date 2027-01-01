// The rules of a round. Both online players must calculate the same result, so this file uses only
// + - * / and Math.sqrt, floor, imul, min, max and abs, which every browser calculates identically.
// Position 0,0 is the bottom left; metres, seconds.

export const WIDTH = 320;
export const HEIGHT = 110;
export const GORILLA_WIDTH = 8;
export const GORILLA_HEIGHT = 10;
export const STEP = 1 / 240;

const GRAVITY = 9.81;
const WIND_PUSH = 0.15;
const MAX_BUILDING_WIDTH = 36;
const MIN_BUILDING_WIDTH = 20;
const MIN_BUILDING_HEIGHT = 30;
const SIDE_MARGIN = 50;

// 0 is the left player, 1 the right.
export type Player = 0 | 1;
export interface Building { x: number; width: number; height: number }
// x is the middle, y the height of the feet.
export interface Standing { x: number; y: number }
export interface Velocity { vx: number; vy: number }
export interface Stone extends Velocity { x: number; y: number }

// Plain data: copy it with structuredClone.
export interface Round {
  // 1 is solid, 0 empty; the cell at x,y is solid[y * WIDTH + x].
  solid: Uint8Array;
  buildings: Building[];
  gorillas: [Standing, Standing];
  flag: Standing;
  wind: number;
}

// Where a throw ended. A number in `hit` is the gorilla that was hit. Replay it with release and `steps` times step.
export interface Flight extends Stone {
  hit: Player | 'building' | 'ground' | 'outside';
  steps: number;
}

// Numbers from 0 up to 1. t * (2t + 1) does the mixing that other generators leave to bit operators.
export function random(seed: number): () => number {
  let state = seed;
  return () => {
    state = Math.imul(state + 0x6d2b79f5, 1);
    let t = state;
    for (let round = 0; round < 3; round++) {
      t = Math.imul(t, 2 * t + 1);
      t = Math.imul(t + Math.floor(t / 65536), 0x2c1b3c6d);
    }
    return t / 4294967296 + 0.5;
  };
}

function drawWidths(next: () => number): number[] {
  for (;;) {
    const widths: number[] = [];
    let rest = WIDTH;
    while (rest > MAX_BUILDING_WIDTH) {
      const width = MIN_BUILDING_WIDTH + Math.floor(next() * (MAX_BUILDING_WIDTH - MIN_BUILDING_WIDTH + 1));
      widths.push(width);
      rest -= width;
    }
    if (rest >= MIN_BUILDING_WIDTH) return [...widths, rest];
  }
}

function roofNearest(buildings: Building[], point: number): Standing {
  const distance = (b: Building) => Math.abs(b.x + b.width / 2 - point);
  const b = buildings.reduce((best, other) => (distance(other) < distance(best) ? other : best));
  return { x: b.x + b.width / 2, y: b.height };
}

// May be unplayable; see playableRound in bot.ts.
export function createRound(seed: number): Round {
  const next = random(seed);
  const left = WIDTH * (0.14 + 0.12 * next());
  const right = WIDTH - WIDTH * (0.14 + 0.12 * next());
  const wind = -15 + 30 * next();

  const buildings: Building[] = [];
  const solid = new Uint8Array(WIDTH * HEIGHT);
  let x = 0;
  for (const width of drawWidths(next)) {
    const height = MIN_BUILDING_HEIGHT + Math.floor(next() * (HEIGHT - MIN_BUILDING_HEIGHT + 1));
    buildings.push({ x, width, height });
    for (let y = 0; y < height; y++) solid.fill(1, y * WIDTH + x, y * WIDTH + x + width);
    x += width;
  }
  return {
    solid,
    buildings,
    gorillas: [roofNearest(buildings, left), roofNearest(buildings, right)],
    flag: roofNearest(buildings, WIDTH / 2),
    wind,
  };
}

// Angle in degrees, 0 towards the opponent. The only trigonometry, so online players send its result.
export function launch(player: Player, angle: number, speed: number): Velocity {
  const radians = (angle * Math.PI) / 180;
  const towards = player === 0 ? 1 : -1;
  return { vx: towards * speed * Math.cos(radians), vy: speed * Math.sin(radians) };
}

// The stone at the moment it leaves the thrower.
export function release(round: Round, player: Player, { vx, vy }: Velocity): Stone {
  const { x, y } = round.gorillas[player];
  return { x, y: y + GORILLA_HEIGHT + 1, vx, vy };
}

// Moves the stone one STEP further.
export function step(stone: Stone, wind: number): void {
  stone.vx += WIND_PUSH * wind * STEP;
  stone.vy -= GRAVITY * STEP;
  stone.x += stone.vx * STEP;
  stone.y += stone.vy * STEP;
}

function touches(gorilla: Standing, { x, y }: Stone): boolean {
  return Math.abs(x - gorilla.x) <= GORILLA_WIDTH / 2 && y >= gorilla.y && y <= gorilla.y + GORILLA_HEIGHT;
}

function whatIsHit({ gorillas, solid }: Round, stone: Stone): Flight['hit'] | null {
  const { x, y } = stone;
  if (touches(gorillas[0], stone)) return 0;
  if (touches(gorillas[1], stone)) return 1;
  if (y < 0) return 'ground';
  if (x < -SIDE_MARGIN || x > WIDTH + SIDE_MARGIN) return 'outside';
  if (x >= 0 && x < WIDTH && y < HEIGHT && solid[Math.floor(y) * WIDTH + Math.floor(x)]) return 'building';
  return null;
}

// Calculates a whole throw. Changes nothing; pass the result to damage.
export function fly(round: Round, player: Player, velocity: Velocity): Flight {
  const stone = release(round, player, velocity);
  for (let steps = 1; ; steps++) {
    step(stone, round.wind);
    const hit = whatIsHit(round, stone);
    if (hit !== null) return { ...stone, hit, steps };
  }
}

function blast(solid: Uint8Array, { x, y, vx, vy }: Flight): number[] {
  const radius = Math.min(7, 4 + (3 * Math.sqrt(vx * vx + vy * vy)) / 100);
  const removed: number[] = [];
  for (let row = Math.max(0, Math.floor(y - radius)); row < Math.min(HEIGHT, y + radius); row++) {
    for (let column = Math.max(0, Math.floor(x - radius)); column < Math.min(WIDTH, x + radius); column++) {
      const dx = column + 0.5 - x;
      const dy = row + 0.5 - y;
      const cell = row * WIDTH + column;
      if (solid[cell] && dx * dx + dy * dy <= radius * radius) {
        solid[cell] = 0;
        removed.push(cell);
      }
    }
  }
  return removed;
}

function dropLoose({ solid, buildings }: Round): number[] {
  const held = new Uint8Array(solid.length);
  for (const { x, width } of buildings) {
    const open: number[] = [];
    for (let column = x; column < x + width; column++) open.push(column);
    while (open.length > 0) {
      const cell = open.pop()!;
      // Above and below the grid solid[cell] is undefined, so those stop here too.
      if (!solid[cell] || held[cell]) continue;
      held[cell] = 1;
      const column = cell - Math.floor(cell / WIDTH) * WIDTH;
      open.push(cell - WIDTH, cell + WIDTH);
      // Buildings touch but do not hold each other.
      if (column > x) open.push(cell - 1);
      if (column < x + width - 1) open.push(cell + 1);
    }
  }
  const removed: number[] = [];
  for (let cell = 0; cell < solid.length; cell++) {
    if (solid[cell] && !held[cell]) {
      solid[cell] = 0;
      removed.push(cell);
    }
  }
  return removed;
}

// Height at which feet at y, covering the columns from `from` up to `to`, come to rest.
function restingHeight(solid: Uint8Array, from: number, to: number, y: number): number {
  for (let top = y; top > 0; top--) {
    for (let column = from; column < to; column++) {
      if (solid[(top - 1) * WIDTH + column]) return top;
    }
  }
  return 0;
}

// Applies a throw to the round. Returns the removed cells: those blown away and those that lost their support.
export function damage(round: Round, flight: Flight): { blasted: number[]; fallen: number[] } {
  if (flight.hit !== 'building') return { blasted: [], fallen: [] };
  const { solid, gorillas, flag } = round;
  const blasted = blast(solid, flight);
  const fallen = dropLoose(round);
  for (const gorilla of gorillas) {
    const left = gorilla.x - GORILLA_WIDTH / 2;
    gorilla.y = restingHeight(solid, Math.floor(left), left + GORILLA_WIDTH, gorilla.y);
  }
  const pole = Math.floor(flag.x);
  flag.y = restingHeight(solid, pole, pole + 1, flag.y);
  return { blasted, fallen };
}
