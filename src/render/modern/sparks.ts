// Glowing sparks with curved trails, moved by the graphics chip, and the light that a flash throws on what is near.
import {
  type Color, CustomBlending, DoubleSide, type InstancedBufferGeometry, Mesh, OneFactor,
  OneMinusSrcAlphaFactor, PlaneGeometry, PointLight, ShaderMaterial, type Vector3,
} from 'three';
import { createSwarm, endSwarm, pixelSize, type Swarm } from './air.ts';

// Metres and seconds of the clock.
export interface Spark {
  position: Vector3;
  velocity: Vector3;
  // Brighter than 1 where it glows.
  color: Color;
  life: number;
  width: number;
  // Seconds of its way that the trail shows.
  trail: number;
  drag: number;
  fall: number;
  wait?: number;
  // How much it flickers before it goes out, from 0 to 1.
  twinkle?: number;
}

const VERTEX = /* glsl */`
  attribute vec4 start, motion, look, traits;
  uniform float uTime, uPixel;
  varying vec3 vColor;
  varying vec3 vPlace;
  vec3 placeAt(float age) {
    float way = (1. - exp(-traits.y * age)) / traits.y;
    return start.xyz + motion.xyz * way - vec3(0., traits.z / traits.y * (age - way), 0.);
  }
  void main() {
    float age = uTime - start.w, share = age / motion.w;
    // From the head at 0 back to the end of the trail at 1.
    float back = uv.x, then = max(0., age - back * traits.x);
    vec3 here = placeAt(then);
    vec2 along = (placeAt(then + .004) - placeAt(max(0., then - .004))).xy;
    along = length(along) > 1e-5 ? normalize(along) : vec2(1., 0.);
    float wide = max(look.w, uPixel * 1.7), seed = fract(start.x * 7.13 + motion.x * 3.7 + motion.y);
    bool isOn = age >= 0. && share < 1.;
    // The head is round: the strip begins before it.
    vec2 offset = vec2(-along.y, along.x) * position.y * wide + along * wide * (back == 0. ? 1. : 0.);
    gl_Position = projectionMatrix * viewMatrix * vec4(here + (isOn ? vec3(offset, 0.) : vec3(0.)), 1.);
    if (!isOn) gl_Position = vec4(2., 2., 2., 1.);
    float fade = pow(1. - clamp(share, 0., 1.), .8);
    fade *= 1. - traits.w * smoothstep(.45, .8, share) * step(.45, fract(age * (9. + 5. * seed) + seed * 9.));
    // White hot at first.
    vColor = mix(vec3(dot(look.rgb, vec3(.4))), look.rgb, smoothstep(0., .16, share)) * fade * min(1., look.w / (uPixel * 1.1));
    // In widths from the head, across, and the share of the trail.
    vPlace = vec3(back == 0. ? -1. : length(placeAt(age).xy - here.xy) / wide, position.y, back);
  }
`;
const FRAGMENT = /* glsl */`
  varying vec3 vColor;
  varying vec3 vPlace;
  void main() {
    // A round glowing head, and a thin tail that fades.
    float head = max(0., 1. - dot(vPlace.xy, vPlace.xy)), tail = 1. - vPlace.z;
    float there = head * head * head * 1.5 + max(0., 1. - abs(vPlace.y) * (2.2 + 2. * vPlace.z)) * tail * tail * .55 * step(0., vPlace.x);
    gl_FragColor = vec4(vColor * there, min(1., there * max(vColor.r, max(vColor.g, vColor.b))) * .8);
  }
`;

export class Sparks {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  time = 0;
  readonly #room: number;
  readonly #each: Swarm<'start' | 'motion' | 'look' | 'traits'>;
  #next = 0;

  // room is how many there can be at once. With more the oldest go.
  constructor(room: number) {
    this.#room = room;
    const { geometry, each } = createSwarm(new PlaneGeometry(1, 2, 6, 1), room, ['start', 'motion', 'look', 'traits']);
    this.#each = each;
    this.mesh = new Mesh(geometry, new ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uPixel: { value: 0.2 } }, vertexShader: VERTEX, fragmentShader: FRAGMENT,
      side: DoubleSide, transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.mesh.onBeforeRender = (renderer, _, camera) => {
      const { uTime, uPixel } = this.mesh.material.uniforms;
      uTime.value = this.time;
      uPixel.value = pixelSize(renderer, camera);
    };
    this.clear();
  }

  add({ position, velocity, color, life, width, trail, drag, fall, wait = 0, twinkle = 0 }: Spark): void {
    const { start, motion, look, traits } = this.#each;
    const i = this.#next++ % this.#room;
    start.setXYZW(i, position.x, position.y, position.z, this.time + wait);
    motion.setXYZW(i, velocity.x, velocity.y, velocity.z, life);
    look.setXYZW(i, color.r, color.g, color.b, width);
    traits.setXYZW(i, trail, drag, fall, twinkle);
    for (const attribute of Object.values(this.#each)) attribute.needsUpdate = true;
  }

  clear(): void {
    this.time = 0;
    endSwarm(this.#each);
  }
}

// Always there, mostly dark: another number of lights would make three.js compile every shader again.
export class Flare extends PointLight {
  #strength = 0;
  #fade = 1;

  constructor() {
    super('#ffffff', 0, 130);
  }

  // Goes out evenly: after `seconds` a twentieth is left.
  flash(x: number, y: number, z: number, color: Color, strength: number, seconds: number): void {
    this.position.set(x, y, z);
    this.color.copy(color);
    this.intensity = this.#strength = strength;
    this.#fade = 3 / seconds;
  }

  update(seconds: number): void {
    this.intensity *= Math.exp(-this.#fade * seconds);
    if (this.intensity < this.#strength * 0.004) this.intensity = 0;
  }

  putOut(): void {
    this.intensity = 0;
  }
}
