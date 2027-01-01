// Collects walls, roofs and metal of a whole skyline into one shape. skyline-facade.ts paints it from the place of each
// point on its face.
import { BufferGeometry, type Color, Float32BufferAttribute, Vector3 } from 'three';

// What a face is made of. skyline-facade.ts gets the same numbers.
export const KIND = {
  plain: 0, brick: 1, piers: 2, ribbon: 3, glass: 4, deco: 5, facet: 6, crown: 7, steel: 8, quay: 9, bulb: 10, mast: 11, tree: 12,
} as const;

// Sizes in metres, but for an arch of the crown bay is how many windows it has. haze is the share of the air's colour, flood how strongly lamps
// light the face at night: from below, or from above its upper edge if negative.
export interface Skin { kind: number; color: Color; bay: number; storey: number; luck: number; haze: number; flood: number }
// x is the middle, y the bottom and z the front.
export interface Block { x: number; y: number; z: number; width: number; height: number; depth: number }

type Spot = readonly [number, number];

export class Masonry {
  readonly #parts = { position: [], normal: [], spot: [], skin: [], tone: [], air: [] } as Record<string, number[]>;
  readonly #index: number[] = [];

  // Three or four corners, against the clock as seen from outside. spots are their places on the face, and size is what
  // the kind needs to know of the whole face.
  face(corners: Vector3[], spots: Spot[], [wide, high]: Spot, skin: Skin, normals?: Vector3[]): void {
    const first = this.#parts.position.length / 3;
    const flat = corners[1].clone().sub(corners[0]).cross(corners[corners.length - 1].clone().sub(corners[0])).normalize();
    corners.forEach((corner, i) => {
      this.#parts.position.push(corner.x, corner.y, corner.z);
      this.#parts.normal.push(...(normals?.[i] ?? flat).toArray());
      this.#parts.spot.push(...spots[i], wide, high);
      this.#parts.skin.push(skin.kind, skin.bay, skin.storey, skin.luck);
      this.#parts.tone.push(skin.color.r, skin.color.g, skin.color.b);
      this.#parts.air.push(skin.haze, skin.flood);
    });
    for (let i = 2; i < corners.length; i++) this.#index.push(first, first + i - 1, first + i);
  }

  box({ x, y, z, width, height, depth }: Block, skin: Skin, roof = skin): void {
    const [left, right, top, back] = [x - width / 2, x + width / 2, y + height, z - depth];
    const at = (...place: [number, number, number]) => new Vector3(...place);
    const wall = (from: Spot, to: Spot, wide: number) => this.face(
      [at(from[0], y, from[1]), at(to[0], y, to[1]), at(to[0], top, to[1]), at(from[0], top, from[1])],
      [[0, 0], [wide, 0], [wide, height], [0, height]], [wide, height], skin);
    wall([left, z], [right, z], width);
    wall([right, z], [right, back], depth);
    wall([left, back], [left, z], depth);
    // Only its shadow is seen.
    wall([right, back], [left, back], width);
    this.face([at(left, top, z), at(right, top, z), at(right, top, back), at(left, top, back)],
      [[0, 0], [width, 0], [width, depth], [0, depth]], [width, depth], roof);
  }

  // Round, around x and z, with another radius at the top. Closed above.
  tube(x: number, y: number, z: number, bottom: number, top: number, height: number, skin: Skin, sides = 10): void {
    const around = 2 * Math.PI * Math.max(bottom, top);
    const out = (i: number) => {
      const angle = (2 * Math.PI * i) / sides;
      return new Vector3(Math.sin(angle), 0, Math.cos(angle));
    };
    const lean = (bottom - top) / height;
    for (let i = 0; i < sides; i++) {
      const [a, b] = [out(i), out(i + 1)];
      const at = (side: Vector3, radius: number, up: number) => new Vector3(x + side.x * radius, y + up, z + side.z * radius);
      const [from, to] = [(around * i) / sides, (around * (i + 1)) / sides];
      const normals = [a, b, b, a].map((side) => new Vector3(side.x, lean, side.z).normalize());
      this.face([at(a, bottom, 0), at(b, bottom, 0), at(b, top, height), at(a, top, height)],
        [[from, 0], [to, 0], [to, height], [from, height]], [around, height], skin, normals);
      if (top > 0) {
        this.face([at(a, top, height), at(b, top, height), new Vector3(x, y + height, z)],
          [[0, 0], [1, 0], [0, 1]], [1, 1], { ...skin, kind: skin.kind === KIND.bulb ? KIND.bulb : KIND.plain });
      }
    }
  }

  build(): BufferGeometry {
    const geometry = new BufferGeometry();
    for (const [name, numbers] of Object.entries(this.#parts)) {
      geometry.setAttribute(name, new Float32BufferAttribute(numbers, numbers.length / (this.#parts.position.length / 3)));
    }
    return geometry.setIndex(this.#index);
  }
}
