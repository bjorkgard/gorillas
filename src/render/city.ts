import { BoxGeometry, Color, InstancedMesh, Matrix4, MeshLambertMaterial } from 'three';
import { type Building, HEIGHT, type Round, WIDTH } from '../sim.ts';
import { FRONT } from './lights.ts';
import type { Sky } from './sky.ts';

export const DEPTH = 20;

export const WALLS = ['#dccb9f', '#b5402f', '#2b8a92', '#8d939e'].map((c) => new Color(c));
export const LIT = new Color('#ffd84a');
export const UNLIT = new Color('#16244f');
const NOTHING = new Matrix4().makeScale(0, 0, 0);

// Windows are 2 m wide and high, 2 m apart, in the middle of the wall. Returns the same number for all cells of
// one window, or null for wall.
function windowAt({ width, height }: Building, column: number, fromTop: number): number | null {
  const perRow = Math.floor((width - 2) / 4);
  const across = column - Math.floor((width - (4 * perRow - 2)) / 2);
  const down = fromTop - 3;
  const row = Math.floor(down / 4);
  const isWall = across < 0 || across >= 4 * perRow || down < 0 || 4 * row + 6 > height || across % 4 > 1 || down % 4 > 1;
  return isWall ? null : row * perRow + Math.floor(across / 4);
}

// The buildings as drawn: one box per solid cell, with the front faces in the plane z = 0.
export class City {
  readonly mesh: InstancedMesh<BoxGeometry, MeshLambertMaterial>;
  // What is left, as far as drawing has come. The match itself may already be further.
  readonly solid: Uint8Array;
  readonly #instance = new Int32Array(WIDTH * HEIGHT);
  // The cells of windows, and for each the share of lit windows from which it is lit: the same for a whole window.
  readonly #panes: { instance: number; turn: number }[] = [];
  readonly #lit = new Set<number>();

  // Has no colours before paint.
  constructor({ solid, buildings }: Round) {
    this.solid = solid.slice();
    const count = solid.reduce((sum, cell) => sum + cell, 0);
    this.mesh = new InstancedMesh(new BoxGeometry(1, 1, DEPTH), new MeshLambertMaterial(), count);
    this.mesh.frustumCulled = false;

    const matrix = new Matrix4();
    let next = 0;
    buildings.forEach((building, i) => {
      const wall = WALLS[i % WALLS.length];
      const edge = wall.clone().multiplyScalar(0.6);
      const turns = new Map<number, number>();
      for (let y = 0; y < building.height; y++) {
        for (let column = 0; column < building.width; column++) {
          const cell = y * WIDTH + building.x + column;
          if (!solid[cell]) continue;
          const fromTop = building.height - 1 - y;
          const pane = windowAt(building, column, fromTop);
          if (pane !== null) {
            const turn = turns.get(pane) ?? Math.random();
            turns.set(pane, turn);
            this.#panes.push({ instance: next, turn });
          }
          this.mesh.setMatrixAt(next, matrix.makeTranslation(building.x + column + 0.5, y + 0.5, -DEPTH / 2));
          this.mesh.setColorAt(next, fromTop === 0 ? edge : wall);
          this.#instance[cell] = next++;
        }
      }
    });
  }

  paint({ colors: { walls, light }, lit }: Sky): void {
    this.mesh.material.color.copy(walls);
    // Lit windows have the same colour at every hour, so what darkens the walls is taken out again.
    const bright = new Color(...(['r', 'g', 'b'] as const).map((part) => LIT[part] / (walls[part] * light[part] * FRONT)));
    this.#lit.clear();
    for (const { instance, turn } of this.#panes) {
      this.mesh.setColorAt(instance, turn < lit ? bright : UNLIT);
      if (turn < lit) this.#lit.add(instance);
    }
    this.mesh.instanceColor!.needsUpdate = true;
  }

  // For a piece that flies off. Without the darkness of the hour, so that it can be seen; a lit window as it is.
  colorOf(cell: number): Color {
    const color = new Color();
    const instance = this.#instance[cell];
    this.mesh.getColorAt(instance, color);
    return this.#lit.has(instance) ? color.multiply(this.mesh.material.color) : color;
  }

  remove(cells: number[]): void {
    for (const cell of cells) {
      this.solid[cell] = 0;
      this.mesh.setMatrixAt(this.#instance[cell], NOTHING);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
  }
}
