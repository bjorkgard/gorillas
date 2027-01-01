import { BoxGeometry, type Color, Group, Mesh, MeshBasicMaterial, Vector2 } from 'three';

const box = new BoxGeometry();
const ink = new MeshBasicMaterial({ color: '#2b1208' });
const white = new MeshBasicMaterial({ color: '#ffffff' });
const night = new MeshBasicMaterial({ color: '#1a1d4a' });
const cheek = new MeshBasicMaterial({ color: '#ff7a3c' });
const crater = new MeshBasicMaterial({ color: '#aab2d6' });

// The disc is 14 pixels wide, the rays reach out to 10 from its middle.
const PIXEL = 1 / 10;
const DISC = [[14, 6], [12, 8], [10, 10], [8, 12], [6, 14]];

// Middle x and y in pixels. Higher layers are in front.
function block(material: MeshBasicMaterial, width: number, height: number, x: number, y: number, layer = 1): Mesh {
  const mesh = new Mesh(box, material);
  mesh.scale.set(width * PIXEL, height * PIXEL, 0.01);
  mesh.position.set(x * PIXEL, y * PIXEL, layer * 0.1);
  return mesh;
}

function group(...meshes: Mesh[]): Group {
  return new Group().add(...meshes);
}

function shockedFace(line: MeshBasicMaterial): Group {
  return group(
    ...[-3, 3].flatMap((x) => [block(line, 4, 5, x, 2), block(white, 3, 4, x, 2, 2), block(line, 1, 2, x, 2, 3)]),
    block(line, 3, 4.6, 0, -3.5), block(line, 4.6, 3, 0, -3.5),
  );
}

// Sun or moon, one unit from the middle to the end of the rays. Faces the camera.
export class Face extends Group {
  // Where its middle is on screen, in metres of the play plane.
  readonly seen = new Vector2();
  readonly #skin: MeshBasicMaterial;
  readonly #smile: Group;
  readonly #shock: Group;

  constructor(body: 'sun' | 'moon') {
    super();
    this.#skin = new MeshBasicMaterial({ color: '#e9ecf8' });
    this.add(...DISC.map(([width, height]) => block(this.#skin, width, height, 0, 0, 0)));
    if (body === 'sun') {
      for (const [x, y] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
        this.add(block(this.#skin, 2, 2, x * 9, y * 9, 0));
      }
      for (const [x, y] of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) this.add(block(this.#skin, 2, 2, x * 6.5, y * 6.5, 0));
      // Open eyes and a wide smile.
      this.#smile = group(
        block(ink, 1.6, 3, -2.6, 2), block(ink, 1.6, 3, 2.6, 2),
        ...[-1, 1].flatMap((side) => [block(ink, 1.2, 1.4, side * 4, -1.4), block(ink, 1.6, 1.4, side * 3, -2.6), block(cheek, 1.8, 1.4, side * 5, 0.2)]),
        block(ink, 4.6, 1.4, 0, -3.7),
      );
    } else {
      this.add(block(crater, 3, 2, -3, 5), block(crater, 2, 3, 5.5, -1), block(crater, 2, 2, -5, -2.5), block(crater, 2, 1, 1.5, -6));
      // Sleepy eyes and a small smile.
      this.#smile = group(
        ...[-2.8, 2.2].flatMap((x) => [block(night, 3.4, 1, x, 1.8), block(night, 1.6, 1.6, x, 0.8)]),
        block(night, 1, 1, -2.4, -2.4), block(night, 1, 1, 1.8, -2.4), block(night, 3.4, 1, -0.3, -3.3),
      );
    }
    this.#shock = shockedFace(body === 'sun' ? ink : night);
    this.add(this.#smile, this.#shock);
    this.shocked = false;
  }

  set shocked(shocked: boolean) {
    this.#smile.visible = !shocked;
    this.#shock.visible = shocked;
  }

  paint(color: Color): void {
    this.#skin.color.copy(color);
  }
}
