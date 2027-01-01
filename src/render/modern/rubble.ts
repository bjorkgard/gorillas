// Broken pieces: they move as in Old school, but are rough lumps of what the wall was made of, raise dust where they land,
// and the larger ones leave a trail of it. Pieces of a gorilla are tufts of fur.
import {
  BoxGeometry, Color, type ColorRepresentation, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, MeshStandardMaterial,
  Vector3,
} from 'three';
import { between, Debris, type Flying, MAX_PIECES, PACE, type Piece } from '../debris.ts';
import { type Air, TUFT } from './air.ts';
import { patch } from './surface.ts';

const TRAILS = 9;
const TRAIL_SECONDS = 0.8;
const TRAIL_STEP = 0.03;
const HARD = 12; // m/s from which a landing raises dust

// Proportions of a piece: length, height, depth. Each about as large as a cube of 1 m, seen from the front.
const SHAPES = {
  brick: [1.35, 0.72, 0.8], concrete: [1.15, 0.95, 0.9], plaster: [1.3, 1, 0.3], glass: [1.1, 0.95, 0.07], fur: [1, 1, 1],
};
export type Matter = keyof typeof SHAPES;

// The colour of a piece, which also knows what the piece is made of: scene.ts hands on only colours.
export class MatterColor extends Color {
  readonly matter: Matter;

  constructor(color: ColorRepresentation, matter: Matter) {
    super(color);
    this.matter = matter;
  }
}

const matterOf = ({ color }: Piece): Matter => (color instanceof MatterColor ? color.matter : 'concrete');

function createMaterial(): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ roughness: 0.92, flatShading: true });
  patch(material, 'rubble', {}, [
    ['common', /* glsl */`
      attribute vec2 traits;
      varying vec3 vSpot;
      varying vec2 vTraits;
      float chance(vec3 p) {
        return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719)) + traits.x * 91.7) * 43758.5453);
      }`],
    ['begin_vertex', /* glsl */`
      // Corners are broken off, edges are uneven. Panes stay flat.
      vec3 off = vec3(chance(position), chance(position + 3.1), chance(position + 7.7)) - .5;
      transformed += off * mix(.42, .5, step(.5, traits.y)) * vec3(1., 1., 1. - traits.y);
      transformed *= 1. - .3 * chance(position + 1.7) * step(1.3, dot(abs(position), vec3(1.)));
      vSpot = position;
      vTraits = traits;`],
  ], [
    ['common', 'varying vec3 vSpot; varying vec2 vTraits;'],
    // The old face is one side of it. The rest is paler and dusty.
    ['color_fragment', `
      float side = step(.49, vSpot.z);
      diffuseColor.rgb = mix(mix(diffuseColor.rgb, vec3(.36, .33, .29), .35) * (.75 + .5 * fract(vTraits.x * 7.)), diffuseColor.rgb, max(side, vTraits.y));`],
    ['roughnessmap_fragment', 'roughnessFactor = mix(roughnessFactor, .12, vTraits.y);'],
    ['metalnessmap_fragment', 'metalnessFactor = .75 * vTraits.y;'],
  ]);
  return material;
}

interface Trail { piece: Piece; left: number; next: number }

export class Rubble extends Debris {
  readonly #air: Air;
  // Of each piece: a random number, and 1 for glass.
  readonly #traits = new InstancedBufferAttribute(new Float32Array(2 * MAX_PIECES), 2).setUsage(DynamicDrawUsage);
  #trails: Trail[] = [];

  constructor(air: Air) {
    super(new InstancedMesh(new BoxGeometry(1, 1, 1, 2, 2, 2), createMaterial(), MAX_PIECES));
    this.#air = air;
    this.mesh.geometry.setAttribute('traits', this.#traits);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.#warmUp();
  }

  override add(pieces: Piece[], reducedMotion: boolean): void {
    const isFur = (piece: Piece) => matterOf(piece) === 'fur';
    pieces.filter(isFur).forEach((piece, i) => {
      if (!reducedMotion || i % 3 === 0) this.#float(piece, reducedMotion ? 0.3 : 1);
    });
    // Mixed sizes: many small, a few large, together about as much as equal ones.
    const lumps = pieces.filter((piece) => !isFur(piece)).map((piece) => ({ ...piece, size: piece.size * (0.42 + 1.25 * Math.random() ** 2.2) }));
    super.add(lumps, reducedMotion);
    if (reducedMotion) return;
    const thrown = lumps.filter(({ velocity }) => velocity.lengthSq() > 0).sort((a, b) => b.size - a.size);
    this.#trails.push(...thrown.slice(0, TRAILS).map((piece) => ({ piece, left: TRAIL_SECONDS * between(0.5, 1), next: 0 })));
  }

  override clear(): void {
    super.clear();
    this.#trails = [];
    this.#warmUp();
  }

  override update(seconds: number, pace: number, solid: Uint8Array): void {
    super.update(seconds, pace, solid);
    this.#traits.needsUpdate = true;
    if (this.mesh.count === 0) this.#warmUp();
    for (const trail of this.#trails) {
      trail.left -= seconds;
      trail.next -= seconds;
      if (trail.next > 0) continue;
      trail.next = TRAIL_STEP;
      const { position, size } = trail.piece;
      this.#air.add({
        position, velocity: new Vector3(between(-1, 1), between(-1, 1), 0), color: this.#dust(trail.piece), density: 0.8 * (trail.left / TRAIL_SECONDS),
        life: between(0.5, 1), from: size * 0.45, to: size * between(0.9, 1.6),
      });
    }
    this.#trails = this.#trails.filter(({ left }) => left > 0);
  }

  protected override shape(i: number, piece: Flying, scale: Vector3): void {
    const matter = matterOf(piece);
    // Its axis is random and its own, so it stands for more random numbers.
    const { x, y } = piece.axis;
    const [long, high, deep] = SHAPES[matter];
    scale.multiply(new Vector3(long * (1 + 0.35 * x), high * (1 - 0.3 * x), deep * (1 + 0.35 * y)));
    this.#traits.setXY(i, x * 0.5 + 0.5, matter === 'glass' ? 1 : 0);
  }

  protected override landed(piece: Flying, speed: number): void {
    if (speed < HARD || Math.random() > 0.8) return;
    const { position: { x, y, z }, size } = piece;
    this.#air.add({
      position: new Vector3(x, y + 0.3, Math.max(z, 1)), velocity: new Vector3(between(-4, 4), between(1, 4), 0), color: this.#dust(piece), density: 0.8,
      life: between(0.6, 1.3), from: 0.4 + size * 0.6, to: 1 + size * between(1.8, 3.2), drag: 4,
    });
  }

  #dust({ color }: Piece): Color {
    return new Color().copy(color).lerp(new Color('#c4b9a6'), 0.65);
  }

  // Starts as a piece would, but the air stops it soon. Then it floats down.
  #float({ position, velocity, color, size }: Piece, pace: number): void {
    this.#air.add({
      kind: TUFT, position: new Vector3(position.x, position.y, between(1, 5)),
      velocity: velocity.clone().multiplyScalar(PACE * between(0.25, 1) * pace), color,
      life: between(1.6, 4), from: size * (0.35 + 0.75 * Math.random() ** 2), to: size * between(0.5, 0.8), drag: between(2.2, 4), fall: between(6, 14), drift: 0.7,
    });
  }

  // One piece without a size, so that the first hit does not have to wait for its shader.
  #warmUp(): void {
    this.mesh.count = 1;
    this.mesh.setColorAt(0, new Color());
    this.mesh.instanceMatrix.array.fill(0, 0, 16);
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
