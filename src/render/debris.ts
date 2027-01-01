import { BoxGeometry, type Color, InstancedMesh, Matrix4, MeshLambertMaterial, Quaternion, Vector3 } from 'three';
import { HEIGHT, WIDTH } from '../sim.ts';
import { DEPTH } from './city.ts';

export const GRAVITY = 9.81;
export const PACE = 2; // throws, falls and debris play at double speed
export const MAX_PIECES = 600;
const SHRINK = 0.8;
// Longest single move in seconds, so that pieces do not pass through walls in long frames.
const MAX_STEP = 0.05;

export interface Piece {
  position: Vector3;
  // Zero for a piece that drops straight down; it scatters where it lands.
  velocity: Vector3;
  color: Color;
  size: number;
}
export interface Flying extends Piece {
  axis: Vector3;
  angle: number;
  spin: number;
  // Seconds left.
  life: number;
}

export const between = (from: number, to: number) => from + Math.random() * (to - from);

// At most as many as can fly at once, spread evenly over all.
export function choose<T>(items: T[]): T[] {
  if (items.length <= MAX_PIECES) return items;
  return Array.from({ length: MAX_PIECES }, (_, i) => items[Math.floor((i * items.length) / MAX_PIECES)]);
}

function isBlocked(solid: Uint8Array, x: number, y: number, z: number): boolean {
  if (y < 0) return true;
  if (z > 0 || z < -DEPTH || x < 0 || x >= WIDTH || y >= HEIGHT) return false;
  return solid[Math.floor(y) * WIDTH + Math.floor(x)] === 1;
}

// Returns how fast the piece came down where it lands, otherwise 0.
function move(piece: Flying, seconds: number, solid: Uint8Array): number {
  const { position: p, velocity: v } = piece;
  v.y -= GRAVITY * seconds;
  piece.angle += piece.spin * seconds;
  p.z += v.z * seconds;
  const x = p.x + v.x * seconds;
  if (isBlocked(solid, x, p.y, p.z)) v.x *= -0.4;
  else p.x = x;
  const y = p.y + v.y * seconds;
  if (!isBlocked(solid, p.x, y, p.z)) {
    p.y = y;
    return 0;
  }
  if (piece.spin === 0) {
    piece.spin = between(-6, 6);
    v.x = between(-8, 8);
    v.z = between(0, 8);
  }
  const speed = Math.max(0, -v.y);
  v.set(v.x * 0.6, v.y * -0.35, v.z * 0.6);
  piece.spin *= 0.6;
  return speed;
}

export class Debris {
  readonly mesh: InstancedMesh;
  #flying: Flying[] = [];

  constructor(mesh: InstancedMesh = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshLambertMaterial(), MAX_PIECES)) {
    this.mesh = mesh;
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
  }

  // The newest pieces replace the oldest when there are too many. Old school's are the same with reduced motion.
  add(pieces: Piece[], _reducedMotion: boolean): void {
    const added = pieces.map((piece) => ({
      ...piece,
      axis: new Vector3().randomDirection(),
      angle: 0,
      spin: piece.velocity.lengthSq() === 0 ? 0 : between(-8, 8),
      life: between(3, 5),
    }));
    this.#flying = [...added, ...this.#flying].slice(0, MAX_PIECES);
  }

  // For another look: gives the piece drawn as number i its proportions, and hears where one lands and how fast.
  protected shape(_i: number, _piece: Flying, _scale: Vector3): void {}
  protected landed(_piece: Flying, _speed: number): void {}

  clear(): void {
    this.#flying = [];
  }

  // Pieces move `pace` times as fast as the clock.
  update(seconds: number, pace: number, solid: Uint8Array): void {
    this.#flying = this.#flying.filter((piece) => (piece.life -= seconds) > 0);
    const matrix = new Matrix4();
    const turned = new Quaternion();
    const scale = new Vector3();
    const steps = Math.ceil((seconds * pace) / MAX_STEP);
    this.#flying.forEach((piece, i) => {
      for (let step = 0; step < steps; step++) {
        const speed = move(piece, (seconds * pace) / steps, solid);
        if (speed > 0) this.landed(piece, speed);
      }
      turned.setFromAxisAngle(piece.axis, piece.angle);
      scale.setScalar(piece.size * Math.min(1, piece.life / SHRINK));
      this.shape(i, piece, scale);
      this.mesh.setMatrixAt(i, matrix.compose(piece.position, turned, scale));
      this.mesh.setColorAt(i, piece.color);
    });
    this.mesh.count = this.#flying.length;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}
