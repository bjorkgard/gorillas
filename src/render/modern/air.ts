// Dust, smoke, fire, crumbs and tufts of fur. Each is a square that the graphics chip moves and paints by itself from what
// it was given at its start, so that hundreds cost the processor nothing.
import {
  type BufferGeometry, type Camera, type Color, Data3DTexture, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, LinearFilter, Mesh,
  MeshLambertMaterial, PlaneGeometry, RepeatWrapping, type Vector3, type WebGLRenderer,
} from 'three';
import { random } from '../../sim.ts';
import type { Sky } from '../sky.ts';
import { lightAt } from './sky.ts';
import { LAMP, patch } from './surface.ts';

const MAX_PUFFS = 900;
const GRAIN = 32; // places of the noise along each side

const DUST = 0;
export const TUFT = 1;
export const CRUMB = 2;

// Metres and seconds of the clock.
export interface Puff {
  position: Vector3;
  velocity: Vector3;
  color: Color;
  life: number;
  // Radius at its start and at its end.
  from: number;
  to: number;
  kind?: typeof DUST | typeof TUFT | typeof CRUMB;
  // How much of what is behind it hides at most.
  density?: number;
  // How fast the air slows it down, and how fast it falls faster; below 0 it rises.
  drag?: number;
  fall?: number;
  // The share of the wind's speed that it takes on.
  drift?: number;
  // Seconds until it starts.
  wait?: number;
  // How hot it is at first. 1 is a bright fire.
  heat?: number;
}

const VARYINGS = 'varying vec2 vSquare; varying vec4 vPuff; varying vec3 vTint; varying float vHeat; varying float vTurn; varying float vLow;';
const VERTEX = /* glsl */`
  attribute vec4 start, motion, sizes, tint, traits;
  uniform float uTime, uWind, uPixel;
  ${VARYINGS}
`;
const PLACE = /* glsl */`
  {
    float age = uTime - start.w, share = age / motion.w, kind = traits.y;
    float drag = sizes.z, way = (1. - exp(-drag * age)) / drag, late = age - way;
    vec3 middle = start.xyz + motion.xyz * way + vec3(uWind * traits.w * late, -sizes.w / drag * late, 0.);
    float radius = mix(sizes.x, sizes.y, 1. - pow(1. - clamp(share, 0., 1.), 2.2));
    if (age < 0. || share >= 1.) radius = 0.;
    vSquare = position.xy;
    vTurn = traits.x * 6.28 + (fract(traits.x * 7.) - .5) * (kind == ${CRUMB}. ? 30. : 1.7) * way;
    if (kind == ${TUFT}.) {
      // Rocks on its way down, and is seen from its edge now and then.
      float swing = age * (2. + 2. * fract(traits.x * 13.)) + traits.x * 40.;
      middle.x += sin(swing) * .7 * min(1., late);
      vTurn += sin(swing + 1.) * .8;
      vSquare.y /= .45 + .55 * abs(cos(swing * .7));
    }
    // Never smaller than a pixel, but thinner then.
    float shown = radius > 0. ? max(radius, uPixel * .8) : 0.;
    transformed = vec3(middle.xy + position.xy * shown, middle.z);
    float fade = kind == ${DUST}. ? smoothstep(0., .07, share) * pow(1. - clamp(share, 0., 1.), 1.25) : 1. - smoothstep(.75, 1., share);
    vPuff = vec4(traits.x, kind, tint.a * fade * min(1., radius / (uPixel * .8)), share);
    vTint = tint.rgb;
    vHeat = traits.z * exp(-age * 6.5);
    vLow = middle.y;
  }
`;
const LOOKS = /* glsl */`
  ${VARYINGS}
  uniform mediump sampler3D uGrain;
  uniform float uLamps, uShine;
  vec3 fire;
  // Dark red, orange, yellow, white.
  vec3 burning(float heat) {
    return vec3(1., .16, .01) * heat * 3.2 + vec3(1., .48, .07) * pow(heat, 3.) * 3. + vec3(1., .85, .5) * pow(heat, 6.) * 3.;
  }
`;
const PAINT = /* glsl */`
  float seed = vPuff.x, kind = vPuff.y, s = sin(vTurn), c = cos(vTurn), far = length(vSquare);
  if (far > 1. || vPuff.z < .004) discard;
  vec2 q = vec2(c * vSquare.x - s * vSquare.y, s * vSquare.x + c * vSquare.y);
  vec3 bulge = vec3(vSquare, sqrt(1. - far * far));
  fire = vec3(0.);
  if (kind == ${DUST}.) {
    // Billows: noise on a ball that rolls. Its slope is in the next two channels.
    vec3 place = vec3(q, bulge.z) * .17 + seed * vec3(17.3, 5.9, 9.1) + vec3(0., 0., vPuff.w * .12);
    vec4 wide = texture(uGrain, place), fine = texture(uGrain, place * 2.7 + .4);
    float billows = wide.x * .65 + fine.x * .35;
    float mass = (1. - far) * 1.9 + (billows - .5) * 2.4 - .42 - .3 * vPuff.w;
    diffuseColor.a = smoothstep(0., .7, mass) * smoothstep(1., .8, far) * vPuff.z;
    vec2 slope = (wide.yz - .5) * 1.1 + (fine.yz - .5) * .8;
    slope = vec2(c * slope.x + s * slope.y, -s * slope.x + c * slope.y);
    bulge = normalize(bulge * vec3(.9, .9, 1.) - vec3(slope, 0.) * 2.2);
    diffuseColor.rgb = vTint * (.45 + 1.1 * billows);
    float heat = vHeat * clamp(.35 + mass * .9, 0., 1.3) * (.55 + .9 * billows);
    fire = burning(heat) * diffuseColor.a;
  } else if (kind == ${TUFT}.) {
    // Hairs side by side, a little bent and each of its own length.
    float bend = q.y + q.x * q.x * (fract(seed * 5.) - .5) * .9 + .12 * sin(q.x * 4. + seed * 50.);
    float hairs = texture(uGrain, vec3(q.x * .05 + seed, bend * .9, seed * 7.)).x, other = texture(uGrain, vec3(bend * 1.3, seed * 11., step(0., q.x) * .5)).x;
    diffuseColor.a = smoothstep(0., .35, .25 + .9 * other - abs(q.x)) * smoothstep(0., .3, .3 + .25 * fract(seed * 3.) - abs(bend)) * smoothstep(.2, .6, hairs) * vPuff.z;
    diffuseColor.rgb = vTint * (.4 + 1.2 * hairs);
    totalEmissiveRadiance += vTint * uShine;
  } else {
    float rough = texture(uGrain, vec3(q * .2, seed * 9.)).x;
    diffuseColor.a = smoothstep(0., .2, .95 - far - rough * .5) * vPuff.z;
    diffuseColor.rgb = vTint * (.6 + .8 * rough);
  }
  // The lamps of the street, as on the walls.
  totalEmissiveRadiance += diffuseColor.rgb * ${LAMP} * uLamps * (.03 + .5 * exp(-max(vLow, 0.) / 9.));
`;

// How many metres of the play plane a pixel is.
export function pixelSize(renderer: WebGLRenderer, { position, projectionMatrix }: Camera): number {
  return (2 * position.z) / projectionMatrix.elements[5] / renderer.domElement.height;
}

export type Swarm<Name extends string> = Record<Name, InstancedBufferAttribute>;

// One shape many times, each with its own four numbers under each name.
export function createSwarm<Name extends string>(
  { index, attributes }: BufferGeometry, room: number, names: readonly Name[],
): { geometry: InstancedBufferGeometry; each: Swarm<Name> } {
  const geometry = new InstancedBufferGeometry();
  geometry.setIndex(index);
  for (const [name, attribute] of Object.entries(attributes)) geometry.setAttribute(name, attribute);
  const each = Object.fromEntries(names.map((name) => {
    const attribute = new InstancedBufferAttribute(new Float32Array(4 * room), 4).setUsage(DynamicDrawUsage);
    geometry.setAttribute(name, attribute);
    return [name, attribute];
  })) as Swarm<Name>;
  geometry.instanceCount = room;
  return { geometry, each };
}

// Each has a life of nothing in the past then. They are still drawn, without a size, so that the first hit does not have
// to wait for its shader.
export function endSwarm({ start, motion }: Swarm<'start' | 'motion'>): void {
  start.array.fill(-1);
  motion.array.fill(0.001);
  start.needsUpdate = motion.needsUpdate = true;
}

// Noise that repeats, with its slope along each axis. Plain loops, because the start of the game waits for it.
function createGrain(): Data3DTexture {
  const next = random(1932);
  const height = new Float32Array(GRAIN ** 3);
  const [low, share] = [new Uint8Array(GRAIN), new Float32Array(GRAIN)];
  for (const [size, weight] of [[4, 0.55], [8, 0.3], [16, 0.15]]) {
    const lattice = Float32Array.from({ length: size ** 3 }, next);
    for (let i = 0; i < GRAIN; i++) {
      const place = (i * size) / GRAIN;
      low[i] = Math.floor(place);
      share[i] = (place % 1) ** 2 * (3 - 2 * (place % 1));
    }
    for (let z = 0, i = 0; z < GRAIN; z++) {
      for (let y = 0; y < GRAIN; y++) {
        // The four rows of the lattice around this one.
        const [y0, y1, z0, z1] = [low[y], (low[y] + 1) % size, low[z], (low[z] + 1) % size];
        const [a, b, c, d] = [size * (y0 + size * z0), size * (y1 + size * z0), size * (y0 + size * z1), size * (y1 + size * z1)];
        const [v, w] = [share[y], share[z]];
        for (let x = 0; x < GRAIN; x++, i++) {
          const [x0, x1, u] = [low[x], (low[x] + 1) % size, share[x]];
          const near = (lattice[a + x0] * (1 - u) + lattice[a + x1] * u) * (1 - v) + (lattice[b + x0] * (1 - u) + lattice[b + x1] * u) * v;
          const far = (lattice[c + x0] * (1 - u) + lattice[c + x1] * u) * (1 - v) + (lattice[d + x0] * (1 - u) + lattice[d + x1] * u) * v;
          height[i] += weight * (near * (1 - w) + far * w);
        }
      }
    }
  }
  // Too much is cut off at 0 and 255.
  const data = new Uint8ClampedArray(4 * height.length);
  const last = GRAIN - 1; // also keeps the lowest bits, which lets places go around
  const at = (x: number, y: number, z: number) => height[(x & last) + GRAIN * ((y & last) + GRAIN * (z & last))];
  for (let i = 0; i < height.length; i++) {
    const [x, y, z] = [i % GRAIN, Math.floor(i / GRAIN) % GRAIN, Math.floor(i / GRAIN ** 2)];
    data[4 * i] = 255 * ((height[i] - 0.5) * 1.6 + 0.5);
    data[4 * i + 1] = 127.5 + 382.5 * (at(x + 1, y, z) - at(x - 1, y, z));
    data[4 * i + 2] = 127.5 + 382.5 * (at(x, y + 1, z) - at(x, y - 1, z));
  }
  const texture = new Data3DTexture(new Uint8Array(data.buffer), GRAIN, GRAIN, GRAIN);
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.wrapS = texture.wrapT = texture.wrapR = RepeatWrapping;
  texture.needsUpdate = true;
  return texture;
}

export class Air {
  readonly mesh: Mesh<InstancedBufferGeometry, MeshLambertMaterial>;
  wind = 0;
  readonly #grain = createGrain();
  readonly #uniforms = {
    uTime: { value: 0 }, uWind: { value: 0 }, uPixel: { value: 0.2 }, uLamps: { value: 0 }, uShine: { value: 0 }, uGrain: { value: this.#grain },
  };
  readonly #each: Swarm<'start' | 'motion' | 'sizes' | 'tint' | 'traits'>;
  #next = 0;

  constructor() {
    const { geometry, each } = createSwarm(new PlaneGeometry(2, 2), MAX_PUFFS, ['start', 'motion', 'sizes', 'tint', 'traits']);
    this.#each = each;
    const material = new MeshLambertMaterial({ transparent: true, depthWrite: false, premultipliedAlpha: true });
    patch(material, 'air', this.#uniforms, [['common', VERTEX], ['begin_vertex', PLACE]], [
      ['common', LOOKS], ['color_fragment', PAINT],
      ['normal_fragment_maps', 'normal = bulge;'],
      ['premultiplied_alpha_fragment', 'gl_FragColor.rgb += fire;'],
    ]);
    this.mesh = new Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.renderOrder = 2;
    this.mesh.onBeforeRender = (renderer, _, camera) => (this.#uniforms.uPixel.value = pixelSize(renderer, camera));
    this.clear();
  }

  add({ position, velocity, color, life, from, to, kind = DUST, density = 1, drag = 3, fall = 0, drift = 1, wait = 0, heat = 0 }: Puff): void {
    const { start, motion, sizes, tint, traits } = this.#each;
    const i = this.#next++ % MAX_PUFFS;
    start.setXYZW(i, position.x, position.y, position.z, this.#uniforms.uTime.value + wait);
    motion.setXYZW(i, velocity.x, velocity.y, velocity.z, life);
    sizes.setXYZW(i, from, to, drag, fall);
    tint.setXYZW(i, color.r, color.g, color.b, density);
    traits.setXYZW(i, Math.random(), kind, heat, drift);
    for (const attribute of Object.values(this.#each)) attribute.needsUpdate = true;
  }

  clear(): void {
    this.#uniforms.uTime.value = 0;
    endSwarm(this.#each);
  }

  paint(sky: Sky): void {
    this.#uniforms.uLamps.value = lightAt(sky).lamps;
    this.#uniforms.uShine.value = 1.3 * sky.stars;
  }

  update(seconds: number): void {
    this.#uniforms.uTime.value += seconds;
    this.#uniforms.uWind.value = this.wind;
  }

  dispose(): void {
    this.#grain.dispose();
  }
}
