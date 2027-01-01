import {
  BackSide, BoxGeometry, Color, Group, MathUtils, Mesh, MeshBasicMaterial, MeshLambertMaterial, type Object3D,
} from 'three';
import type { Player } from '../sim.ts';

export const FUR = new Color('#7d4a22');
export const SKIN = new Color('#d09a63');

const box = new BoxGeometry();
const fur = new MeshLambertMaterial({ color: FUR });
const shade = new MeshLambertMaterial({ color: '#55300f' });
const skin = new MeshLambertMaterial({ color: SKIN });
const black = new MeshLambertMaterial({ color: '#150c06' });
// A thin pale edge, so that gorillas can be seen in the dark. scene.ts fades it in with the evening.
export const edge = new MeshBasicMaterial({ color: '#dfe6ff', side: BackSide, transparent: true, visible: false });
const EDGE = 0.45; // metres
const INSET = 0.08;

const RAISED = 2.75; // radians
const ARM_SPEED = 14;
const BEAT = 0.42; // seconds
const HOP = 1.8;
const MIDDLE = -2; // z of the axis it turns around

// Middle x, bottom y and front z, so that parts can be placed on each other. The edge is drawn on both sides, or only on
// the side given as outward, so that it does not fill the gaps inside the figure; null for no edge.
function part(
  material: MeshLambertMaterial, width: number, height: number, depth: number, x: number, y: number, z: number,
  outward: number | null = Math.sign(x),
): Mesh {
  const mesh = new Mesh(box, material);
  mesh.scale.set(width, height, depth);
  mesh.position.set(x, y + height / 2, z - depth / 2);
  // Not around the flat details of chest and face.
  if (depth >= 1 && outward !== null) {
    // A box around the part, of which only the inner faces are drawn. No face of it may lie on a face of the part,
    // where the two would flicker through each other: where it does not grow, it is a little smaller.
    const outline = new Mesh(box, edge);
    const inner = outward === 0 ? EDGE : -INSET;
    // In shares of the part's own size.
    outline.scale.set(1 + (EDGE + inner) / width, 1 + (2 * EDGE) / height, 1 - (2 * INSET) / depth);
    outline.position.x = (outward * (EDGE - inner)) / 2 / width;
    mesh.add(outline);
  }
  return mesh;
}

// What a gorilla is made of, in metres from its feet. Arms, on the left and on the right of the picture, turn around their
// own place.
export interface Figure {
  readonly parts: readonly Object3D[];
  readonly arms: readonly [Object3D, Object3D];
}

// Long enough to rest the knuckles on the roof.
function createArm(side: number): Group {
  const arm = new Group();
  arm.position.set(side * 3.2, 7, 0);
  arm.add(
    part(fur, 1.6, 6, 2.6, 0, -5.3, -0.3, side),
    part(shade, 1.6, 1.7, 2.6, 0, -7, 0, side),
  );
  return arm;
}

const createBoxes = (): Figure => ({
  arms: [createArm(-1), createArm(1)],
  parts: [
    // Short legs, wide chest, heavy shoulders, and a low head without a neck.
    part(shade, 1.6, 2.4, 2.6, -1, 0, -0.6),
    part(shade, 1.6, 2.4, 2.6, 1, 0, -0.6),
    part(fur, 3.6, 3.2, 3.6, 0, 2, -0.4, null), // the belly has arms at its sides
    part(fur, 6.4, 2.6, 4, 0, 5, -0.2),
    part(skin, 2.8, 2.4, 0.3, 0, 4.2, 0),
    part(fur, 3, 2.8, 3, 0, 6.9, 0),
    part(shade, 1.6, 0.6, 2, 0, 9.4, -0.5),
    part(skin, 2.6, 1.3, 0.4, 0, 6.8, 0.3),
    part(skin, 2.2, 0.9, 0.3, 0, 8, 0.2),
    part(black, 0.6, 0.6, 0.2, -0.6, 8.1, 0.3),
    part(black, 0.6, 0.6, 0.2, 0.6, 8.1, 0.3),
    part(black, 1.3, 0.3, 0.2, 0, 7.2, 0.4),
  ],
});

// 8 m wide and 10 m high with its feet at 0,0 and its front at z = 0, like the box that stones hit.
export class Gorilla extends Group {
  raised = false;
  // Celebrates: dances, or with reduced motion stands with both arms raised.
  winning = false;
  readonly #body = new Group();
  readonly #arms: Figure['arms'];
  readonly #throwing: 0 | 1;
  #danced = 0;

  constructor(player: Player, { parts, arms }: Figure = createBoxes()) {
    super();
    this.#throwing = player === 0 ? 1 : 0; // the arm nearest the opponent
    this.#arms = arms;
    this.#body.add(...parts, ...arms);
    for (const { position } of this.#body.children) position.z -= MIDDLE;
    this.#body.position.z = MIDDLE;
    this.add(this.#body);
  }

  // Stands still with both arms down, at once.
  reset(): void {
    this.raised = this.winning = false;
    for (const arm of this.#arms) arm.rotation.z = 0;
  }

  update(seconds: number, reducedMotion = false): void {
    const isDancing = this.winning && !reducedMotion;
    this.#danced = isDancing ? this.#danced + seconds : 0;
    const beat = this.#danced / BEAT;
    // Eight beats: one arm after the other while it sways, then both while it turns around once.
    const count = beat % 8;
    const isTurning = count >= 5;
    this.#arms.forEach((arm, i) => {
      const isUp = isDancing ? isTurning || Math.floor(beat) % 2 === i : this.winning || (this.raised && i === this.#throwing);
      const target = isUp ? (i === 0 ? -RAISED : RAISED) : 0;
      const turn = ARM_SPEED * seconds;
      arm.rotation.z += MathUtils.clamp(target - arm.rotation.z, -turn, turn);
    });
    this.#body.position.y = isDancing ? HOP * Math.abs(Math.sin(Math.PI * beat)) : 0;
    this.#body.rotation.y = !isDancing ? 0
      : isTurning ? 2 * Math.PI * MathUtils.smoothstep(count, 5, 8)
      : 0.5 * Math.sin((Math.PI * 2 * count) / 5);
  }
}
