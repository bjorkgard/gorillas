// Parts of Old school that Modern shows until it has its own, in duller colours and in Modern's light.
import { type BufferGeometry, Color, InstancedMesh, Mesh, MeshLambertMaterial, type Object3D } from 'three';
import { createStone } from '../old.ts';
import type { Sky } from '../sky.ts';
import { Skyline } from '../skyline.ts';
import type { View } from '../view.ts';
import { CALM, Weather } from '../weather.ts';
import { FurryGorilla } from './gorilla.ts';
import { type Heavens, lightAt } from './sky.ts';

const takesLight = (part: Object3D): part is Mesh<BufferGeometry, MeshLambertMaterial | MeshLambertMaterial[]> =>
  part instanceof Mesh && [part.material].flat()[0] instanceof MeshLambertMaterial;

// What is lit throws shadows too. The rim of the stone is not.
export function takeShadows(object: Object3D): void {
  object.traverse((part) => (part.castShadow = part.receiveShadow = takesLight(part)));
}

// Changes the colour that it is given.
const dull = (color: Color, share: number) => {
  const grey = color.r * 0.2126 + color.g * 0.7152 + color.b * 0.0722;
  return color.lerp(new Color(grey, grey, grey), share);
};

// For what must be seen in the dark too: gives it light of its own, as a share of its colour.
export function shine(object: Object3D, share: number): void {
  object.traverse((part) => {
    if (takesLight(part)) for (const { emissive, color } of [part.material].flat()) emissive.copy(color).multiplyScalar(share);
  });
}

// With a wider rim: in the evening the sky is often neither much darker than the stone nor much brighter than a thin rim.
export function createVisibleStone(): Mesh {
  const stone = createStone();
  takeShadows(stone);
  stone.children[0].scale.setScalar(1.2);
  return stone;
}

export class DullSkyline extends Skyline {
  readonly #climber: FurryGorilla;

  constructor(climber: FurryGorilla) {
    super(climber);
    this.#climber = climber;
    for (const part of this.children) if (part !== climber) takeShadows(part);
  }

  override paint(sky: Sky, far: boolean): void {
    const { lamps } = lightAt(sky);
    // The light darkens walls by itself, and the finishing pass adds the haze. By day a lit window is hardly seen.
    const colors = { ...sky.colors, walls: new Color('#ffffff'), haze: new Color('#6f7276') };
    super.paint({ ...sky, colors, lit: lamps > 0.1 ? sky.lit : 0 }, far);
    this.#climber.paint(sky);
    const color = new Color();
    for (const mesh of this.children) {
      if (!(mesh instanceof Mesh)) continue;
      if (!(mesh instanceof InstancedMesh)) {
        // The landmarks' sloping walls, and the water.
        dull(mesh.material.color, 0.6).multiplyScalar(0.6);
        continue;
      }
      const isLit = mesh.material instanceof MeshLambertMaterial;
      for (let i = 0; i < mesh.count; i++) {
        mesh.getColorAt(i, color);
        const isBright = !isLit && color.r > 0.25;
        dull(color, isBright ? 0.25 : 0.6).multiplyScalar(isLit ? 0.55 : isBright ? lamps * 0.9 : 0.25);
        mesh.setColorAt(i, color);
      }
    }
  }
}

// Without the clouds of boxes. It tells the sky, which has its own, what it needs to know.
export class CloudlessWeather extends Weather {
  readonly #heavens: Heavens;

  constructor(heavens: Heavens) {
    super();
    this.#heavens = heavens;
    this.children.slice(1).forEach((cloud) => (cloud.visible = false));
    takeShadows(this);
  }

  override set inCity(inCity: boolean) {
    super.inCity = this.#heavens.inCity = inCity;
  }

  override paint(sky: Sky): void {
    super.paint(sky);
    shine(this.flag, lightAt(sky).lamps);
  }

  override update(seconds: number, view: View, reducedMotion: boolean): void {
    super.update(seconds, view, reducedMotion);
    this.#heavens.drift(this.wind * seconds * (reducedMotion ? CALM : 1));
  }
}
