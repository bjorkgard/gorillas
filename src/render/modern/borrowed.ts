// Parts of Old school that Modern shows until it has its own, in duller colours and in Modern's light.
import { type BufferGeometry, Mesh, MeshLambertMaterial, type Object3D } from 'three';
import { createStone } from '../old.ts';
import type { Sky } from '../sky.ts';
import type { View } from '../view.ts';
import { CALM, Weather } from '../weather.ts';
import { type Heavens, lightAt } from './sky.ts';

const takesLight = (part: Object3D): part is Mesh<BufferGeometry, MeshLambertMaterial | MeshLambertMaterial[]> =>
  part instanceof Mesh && [part.material].flat()[0] instanceof MeshLambertMaterial;

// What is lit throws shadows too. The rim of the stone is not.
export function takeShadows(object: Object3D): void {
  object.traverse((part) => (part.castShadow = part.receiveShadow = takesLight(part)));
}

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
