import { Color, Group, type IUniform, MathUtils, Mesh, type PerspectiveCamera, type Scene, type WebGLRenderer } from 'three';
import type { Sky } from '../sky.ts';
import type { FurryGorilla } from './gorilla.ts';
import { addHouses, addTrees } from './houses.ts';
import { addLandmarks, CLIMBER } from './landmarks.ts';
import { Masonry } from './masonry.ts';
import { ATTRIBUTES, HELPERS, PAINT, VARYINGS, VERTEX } from './skyline-facade.ts';
import { type Heavens, lightAt } from './sky.ts';
import { createSurface, type WallPhotos } from './surface.ts';
import { Water } from './water.ts';

// New York from the water, in the space of Old school's skyline: x = 0 is the middle of the landmarks, y = 0 the water.
// The page behind all forms, and far behind the city of a match.
export class HarbourSkyline extends Group {
  readonly #climber: FurryGorilla;
  readonly #uniforms: Record<'uAir' | 'uLit' | 'uLamps' | 'uFar' | 'uFarShade', IUniform>;
  readonly #water = new Water();
  // The sky of the start page, and whether the water has yet to mirror it: each minute and each window has another picture.
  #sky: Sky | null = null;
  #isStale = false;
  #time = 0;

  constructor(climber: FurryGorilla, photos: WallPhotos) {
    super();
    this.#climber = climber;
    this.#uniforms = { uAir: { value: new Color() }, uLit: { value: 0 }, uLamps: { value: 0 }, uFar: { value: 0 }, uFarShade: { value: 0 } };
    const stones = new Masonry();
    addHouses(stones);
    addLandmarks(stones);
    const city = new Mesh(stones.build(), createSurface({
      ...this.#uniforms, uPlaster: photos.plaster, uConcrete: photos.concrete, uConcreteRelief: photos.concreteRelief,
    }, { helpers: HELPERS, paint: PAINT, varyings: VARYINGS, attributes: ATTRIBUTES, vertex: VERTEX }));
    const panels = new Masonry();
    addTrees(panels);
    // They throw no shadows, which would be those of whole panels.
    const trees = new Mesh(panels.build(), city.material);
    city.castShadow = city.receiveShadow = trees.receiveShadow = true;
    city.frustumCulled = this.#water.frustumCulled = false;
    climber.position.copy(CLIMBER);
    this.add(city, trees, this.#water, climber);
  }

  // far: in the background of a match, in the colours of the air.
  paint(sky: Sky, far: boolean): void {
    const { air, lamps } = lightAt(sky);
    this.#uniforms.uAir.value.copy(air);
    this.#uniforms.uLit.value = sky.lit;
    this.#uniforms.uLamps.value = lamps;
    this.#uniforms.uFar.value = far ? 1 : 0;
    // Dark enough for the pale half of the flag in front of it, most of all at dusk.
    this.#uniforms.uFarShade.value = 0.78 + 0.22 * MathUtils.smoothstep(lamps, 0.1, 0.6);
    this.#climber.paint(sky);
    this.#water.visible = this.#climber.visible = !far;
    this.#sky = far ? null : sky;
    this.#isStale = true;
  }

  // Before a frame is drawn. body is where sun or moon is seen and how clearly. The city stands still, so that the water
  // needs a new picture of it only now and then.
  reflect(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, { direction, seen, horizon }: Heavens['body']): void {
    if (this.#sky === null || !this.#isStale) return;
    this.#isStale = false;
    const { disc } = lightAt(this.#sky);
    const { sun, stars } = this.#sky;
    const night = MathUtils.smoothstep(stars, 0.3, 0.9);
    // Full from the sinking sun until the sky is nearly dark, and the same in the morning.
    const dusk = (1 - MathUtils.smoothstep(sun.height, 0, 0.5)) * MathUtils.lerp(1, 0.25, MathUtils.smoothstep(stars, 0.7, 1));
    const deep = new Color('#1c2b2c').lerp(new Color('#101c26'), night);
    this.#water.paint(deep, direction, disc.multiplyScalar(seen * MathUtils.lerp(1.4, 0.5, night)), dusk);
    this.#water.visible = this.#climber.visible = false;
    this.#water.updateWorldMatrix(true, false);
    camera.updateMatrixWorld();
    this.#water.reflect(renderer, scene, camera);
    this.visible = false;
    this.#water.reflectSky(renderer, scene, horizon);
    this.visible = this.#water.visible = this.#climber.visible = true;
  }

  // The browser lost what was drawn.
  forget(): void {
    this.#isStale = true;
  }

  // The water moves, and the gorilla waves now and then.
  update(seconds: number, reducedMotion: boolean): void {
    if (reducedMotion && this.#time > 0) return;
    this.#time += seconds;
    this.#water.time = this.#time;
    this.#climber.raised = this.#time % 7 < 1.4;
    this.#climber.update(seconds);
  }
}
