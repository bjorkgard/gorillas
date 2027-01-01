import { type IUniform, Mesh, type MeshStandardMaterial, PlaneGeometry } from 'three';
import { WIDTH } from '../../sim.ts';
import { DEPTH } from '../city.ts';
import type { Sky } from '../sky.ts';
import { lightAt } from './sky.ts';
import { createSurface, type StreetPhotos } from './surface.ts';

const NEAR = 150; // z of its edge behind the camera's view

// z runs from the houses at 0 over the pavement and its kerb to the lanes.
const PAINT = /* glsl */`
  vec2 p = vPlace.xz;
  placeX = dFdx(p);
  placeY = dFdy(p);
  pixel = length(vec2(placeX.y, placeY.y)) + 1e-4;
  float across = length(vec2(placeX.x, placeY.x));
  float walk = inside(p.y, -30., 4.6), kerb = inside(p.y, 4.6, 5.);
  float spots = noise(p * .21) * .5 + noise(p * .9) * .3 + noise(p * 2.7) * .2;

  vec3 tar = vec3(.085, .084, .082) * mix(vec3(1.), photo(uAsphalt, p, 5.) / vec3(.105, .102, .091), .9);
  // Tyres polish two tracks of each lane, and patches are of another age.
  float lane = mod(p.y - 5., 3.4) / 3.4;
  tar *= 1. + .25 * (.5 - .5 * cos(lane * 12.566)) - .35 * step(.72, hash(floor(p / vec2(9., 3.4)))) * .6;
  float worn = smoothstep(.35, .6, spots + .1);
  float line = inside(mod(p.y - 5. - 3.4 + .07, 3.4), 0., .15) * step(fract(p.x / 12.), .35) + inside(p.y, 7.25, 7.4);
  tar = mix(tar, vec3(.42, .41, .37), line * worn * .8);
  vec3 slabs = vec3(.24, .235, .22) * (.75 + .5 * spots) * (1. - .3 * inside(mod(p.y, 1.5), 0., .06));
  slabs *= 1. - .3 * clamp(.06 / across, 0., 1.) * step(fract(p.x / 1.5), .06);
  albedo = mix(mix(tar, slabs, walk), vec3(.33, .32, .30), kerb);
  albedo *= mix(1., .55, (1. - smoothstep(0., .9, abs(p.y - 5.25))) * (1. - walk));
  finish = photo(uAsphaltFinish, p, 5.).g;
  vec2 slope = (photo(uAsphaltRelief, p, 5.).xy * 2. - 1.) * (1. - walk);
  // Water stays along the kerb and in the tracks.
  float wet = (1. - walk) * smoothstep(.66, .74, noise(p * vec2(.07, .35) + 9.) * .75 + noise(p * vec2(.3, .8)) * .25 + .12 * exp(-abs(p.y - 5.6)));
  albedo *= mix(1., .35, wet);
  finish = mix(finish, .06, wet);
  mirror = mix(1., .6, wet);
  relief = normalize(vec3(slope.x, 1., -slope.y) * vec3(1. - wet, 1., 1. - wet));

  // Lamps of the street and light from shops.
  float pool = lampsAt(p.x);
  glow = albedo * LAMP * uLamps * (1.1 * pool * exp(-abs(p.y - 4.) * .12) + .5 * exp(-max(p.y, 0.) * .5));
  glow += wet * vec3(1., .62, .30) * uLamps * .30 * pow(noise(vec2(p.x * .5, 2.)), 3.);
`;
const HELPERS = /* glsl */`
  uniform sampler2D uAsphalt, uAsphaltRelief, uAsphaltFinish;
  uniform float uLamps;
`;

export class Street extends Mesh<PlaneGeometry, MeshStandardMaterial> {
  readonly #lamps: IUniform<number>;

  constructor(photos: StreetPhotos) {
    const lamps = { value: 0 };
    super(new PlaneGeometry(3000, DEPTH + NEAR), createSurface({
      uLamps: lamps, uAsphalt: photos.asphalt, uAsphaltRelief: photos.asphaltRelief, uAsphaltFinish: photos.asphaltFinish,
    }, { helpers: HELPERS, paint: PAINT }));
    this.#lamps = lamps;
    this.rotation.x = -Math.PI / 2;
    this.position.set(WIDTH / 2, 0, (NEAR - DEPTH) / 2);
    this.receiveShadow = true;
  }

  paint(sky: Sky): void {
    this.#lamps.value = lightAt(sky).lamps;
  }
}
