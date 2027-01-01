// The harbour in front of the skyline, in the skyline's own metres: y = 0, with the quay at its far side.
import {
  Color, HalfFloatType, type IUniform, LinearFilter, LinearMipmapLinearFilter, Mesh, type MeshStandardMaterial,
  PerspectiveCamera, PlaneGeometry, type Scene, Vector3, type WebGLRenderer, WebGLRenderTarget,
} from 'three';
import { HALF_WIDTH, LANDMARKS_HEIGHT } from '../skyline.ts';
import { WATER_EDGE } from './houses.ts';
import { createSurface } from './surface.ts';

const WIDTH = 4 * HALF_WIDTH;
const DEPTH = 300;
const SKY_TOP = 0.8; // tangent of the height over the horizon up to which the sky is mirrored

const HELPERS = /* glsl */`
  uniform sampler2D uMirror, uSky;
  // Left edge, width and height of what the mirror shows, in the plane of the quay.
  uniform vec3 uSpan;
  uniform vec3 uEye, uDeep, uBody, uBodyColor;
  uniform float uTime, uDusk;

  // Height and slopes of a smooth random field.
  vec3 swell(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * f * (f * (f * 6. - 15.) + 10.), du = 30. * f * f * (f * (f - 2.) + 1.);
    float a = hash(i), b = hash(i + vec2(1., 0.)), c = hash(i + vec2(0., 1.)), d = hash(i + 1.);
    return vec3(mix(mix(a, b, u.x), mix(c, d, u.x), u.y),
      du.x * mix(b - a, d - c, u.y), du.y * mix(c - a, d - b, u.x));
  }
  // Waves of one length and way, twice, so that they pass through each other. What is smaller than a pixel only makes the
  // water rougher.
  void waves(vec2 p, float metres, float angle, float steep, inout vec2 slope, inout float rough_) {
    mat2 turn = mat2(cos(angle), -sin(angle), sin(angle), cos(angle));
    vec2 stretch = vec2(.42, 1.) / metres;
    float seen = smoothstep(.8, 2.6, metres / pixel);
    float way = uTime * 1.25 * sqrt(metres) / metres;
    vec2 q = (turn * p) * stretch;
    vec3 a = swell(q + vec2(way * .25, way) + metres * 7.3), b = swell(q * vec2(1.13, .91) + vec2(-way * .2, way * .72) + metres * 3.1);
    slope += seen * steep * (transpose(turn) * (a.yz * vec2(.42, 1.) + b.yz * vec2(.47, .91)));
    rough_ += (1. - seen) * steep * steep;
  }
  // What is seen at a place above the quay.
  vec3 mirrored(vec2 at, float blur) {
    vec2 uv = vec2((at.x - uSpan.x) / uSpan.y, max(at.y, 0.) / uSpan.z);
    return min(textureLod(uMirror, clamp(uv, .002, .998), blur).rgb, vec3(6.));
  }
  // The open sky above a place at the quay, as if there were no houses. rise is the tangent of its height over the
  // horizon. The disc of the sun is cut off: it has a path of its own.
  vec3 skyAbove(float x, float rise) {
    vec2 uv = vec2((x - uSpan.x) / uSpan.y, rise / ${SKY_TOP});
    return min(textureLod(uSky, clamp(uv, .01, .99), 1.).rgb, vec3(1.2));
  }
`;

const PAINT = /* glsl */`
  const vec3 LIGHT = vec3(.2126, .7152, .0722);
  vec2 p = vHarbour.xz;
  placeX = dFdx(p);
  placeY = dFdy(p);
  pixel = length(vec2(placeX.y, placeY.y)) + 1e-4;
  vec3 look = normalize(vHarbour - uEye);

  vec2 slope = vec2(0.);
  float rough_ = .009;
  // Gusts: patches that are smoother or rougher.
  float gust = .55 + .9 * noise(p * vec2(.018, .05) + vec2(uTime * .03, uTime * .05)) * (.6 + .8 * noise(p * vec2(.05, .13) - uTime * .04));
  waves(p, 19., .22, .030, slope, rough_);
  waves(p, 8.3, -.31, .045, slope, rough_);
  waves(p, 3.9, .12, .070 * gust, slope, rough_);
  waves(p, 1.9, -.17, .085 * gust, slope, rough_);
  waves(p, .95, .35, .085 * gust, slope, rough_);
  waves(p, .5, -.4, .085 * gust, slope, rough_);
  float spread = sqrt(rough_);
  vec3 normal_ = normalize(vec3(-slope.x, 1., -slope.y));

  // Each pixel holds many small waves, so that it mirrors a tall strip of the city.
  float away = vHarbour.z - ${WATER_EDGE}.;
  float reach = away + 9. * smoothstep(0., 6., away);
  vec3 level = reflect(look, vec3(0., 1., 0.));
  vec2 still = vHarbour.xy + level.xy / max(-level.z, .05) * away;
  vec3 seen = vec3(0.);
  float weights = 0., fresnel = 0.;
  for (int i = 0; i < 7; i++) {
    float turn = (float(i) - 3.) / 1.5;
    vec3 facing = normalize(vec3(-slope.x, 1., -slope.y + turn * spread));
    vec3 ray = reflect(look, facing);
    ray.y = abs(ray.y);
    float weight = exp(-.5 * turn * turn);
    vec2 at = still + (ray.xy / max(-ray.z, .25) - level.xy / max(-level.z, .25)) * vec2(2.4, 1.) * reach;
    seen += weight * mirrored(at, 1.5);
    fresnel += weight * (.02 + .98 * pow(1. - max(dot(-look, facing), 0.), 3.4));
    weights += weight;
  }
  seen /= weights;
  fresnel /= weights;
  // Sides of waves that lean towards the eye show the sky high above the roofs.
  seen = mix(seen, mirrored(vec2(still.x, uSpan.z * .93), 5.), .04 + .5 * smoothstep(.02, .24, -slope.y));

  // The path of sun or moon: small waves that happen to face half way between it and the eye. Few do, so that it is made
  // of glints, closer together in its middle.
  vec3 halfway = normalize(uBody - look);
  vec2 off = -halfway.xz / halfway.y - slope * vec2(1.1, 1.9);
  vec2 wide = vec2(.018 + spread * .15, .03 + spread * .5);
  float glint = exp(-.5 * dot(off / wide, off / wide));
  float flicker_ = swell(p * vec2(1.1, 3.1) + vec2(uTime * .4, uTime * .9)).x * swell(p * vec2(.63, 1.7) - vec2(uTime * .3, -uTime * .5)).x;
  vec3 path = uBodyColor * glint * (.25 + 3.2 * smoothstep(.2, .6, flicker_));

  // While the sky glows low above the horizon, the water takes its colour: the glowing band near the houses, more and more
  // of the sky above it towards the eye. Each wave shows one height only, as a mean of orange and blue would be brown.
  float aside = still.x + slope.x * 90.;
  float rise = .035 + .0035 * away + .9 * max(-slope.y, 0.);
  vec3 low = mix(skyAbove(aside, rise), skyAbove(aside + 14., rise * 1.5), .35);
  low = max(mix(vec3(dot(low, LIGHT)), low, 1. + .35 * uDusk), 0.);
  float share = uDusk * (.5 + .45 * smoothstep(-.07, .07, slope.y)) * exp(-max(away - 4., 0.) / 45.);

  albedo = uDeep * (1. - uDusk * .7);
  finish = 1.;
  mirror = 0.;
  relief = normal_;
  vec3 plain = seen * clamp(fresnel, 0., 1.);
  glow = mix(plain, low, share) + path * (1. + uDusk);
  // Above 2 the picture gets a halo (kit/look.js), which would reach the quay and the houses: no more of it than without
  // the colour of the sky.
  glow *= min(1., max(1.8, dot(plain + path, LIGHT)) / max(dot(glow, LIGHT), 1e-4));
`;

export class Water extends Mesh<PlaneGeometry, MeshStandardMaterial> {
  readonly #uniforms: Record<'uSpan' | 'uEye' | 'uDeep' | 'uBody' | 'uBodyColor' | 'uTime' | 'uDusk', IUniform>;
  readonly #mirror: WebGLRenderTarget;
  readonly #sky: WebGLRenderTarget;
  readonly #eye = new PerspectiveCamera();

  constructor() {
    const mirror = new WebGLRenderTarget(1024, 512, {
      type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, samples: 4,
    });
    const sky = new WebGLRenderTarget(256, 128, {
      type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, depthBuffer: false,
    });
    const uniforms = {
      uMirror: { value: mirror.texture }, uSky: { value: sky.texture }, uDusk: { value: 0 }, uSpan: { value: new Vector3() }, uEye: { value: new Vector3() }, uDeep: { value: new Color() },
      uBody: { value: new Vector3(0, 1, 0) }, uBodyColor: { value: new Color() }, uTime: { value: 0 },
    };
    super(new PlaneGeometry(WIDTH, DEPTH).rotateX(-Math.PI / 2).translate(0, 0, WATER_EDGE + DEPTH / 2), createSurface(uniforms, {
      helpers: HELPERS, paint: PAINT, varyings: 'varying vec3 vHarbour;', vertex: 'vHarbour = position;',
    }));
    this.#uniforms = uniforms;
    this.#mirror = mirror;
    this.#sky = sky;
  }

  get time(): number {
    return this.#uniforms.uTime.value;
  }

  set time(seconds: number) {
    this.#uniforms.uTime.value = seconds;
  }

  // body is where sun or moon is seen, from the camera. dusk is how much the sky low above the horizon colours the water.
  paint(deep: Color, body: Vector3, color: Color, dusk: number): void {
    this.#uniforms.uDusk.value = dusk;
    this.#uniforms.uDeep.value.copy(deep);
    this.#uniforms.uBody.value.copy(body);
    this.#uniforms.uBodyColor.value.copy(color);
  }

  // Draws what the water mirrors, as seen from below it: everything from the quay up to the highest mast.
  reflect(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera): void {
    const metre = this.getWorldScale(new Vector3()).x;
    const eye = this.worldToLocal(camera.getWorldPosition(new Vector3()));
    this.#uniforms.uEye.value.copy(eye);
    const away = eye.z - WATER_EDGE;
    const half = away * Math.tan((camera.fov * Math.PI) / 360) * camera.aspect * 1.08;
    const top = LANDMARKS_HEIGHT + 30;
    this.#uniforms.uSpan.value.set(eye.x - half, 2 * half, top);
    const mirrored = this.#eye;
    mirrored.position.set(eye.x, -eye.y, eye.z).applyMatrix4(this.matrixWorld);
    // Things in front of the quay are mirrored too.
    const near = away * 0.6;
    const share = near / away;
    mirrored.projectionMatrix.makePerspective(
      -half * share * metre, half * share * metre, (top + eye.y) * share * metre, eye.y * share * metre, near * metre, 5000);
    this.#draw(renderer, scene, this.#mirror);
  }

  // The same for the sky alone, while nothing else of the scene is visible.
  reflectSky(renderer: WebGLRenderer, scene: Scene, horizon: number): void {
    const { elements } = this.#eye.projectionMatrix;
    const near = 1;
    const half = near / elements[0];
    this.#eye.projectionMatrix.makePerspective(-half, half, (horizon + SKY_TOP) * near, horizon * near, near, 5000);
    this.#draw(renderer, scene, this.#sky);
  }

  #draw(renderer: WebGLRenderer, scene: Scene, target: WebGLRenderTarget): void {
    this.#eye.projectionMatrixInverse.copy(this.#eye.projectionMatrix).invert();
    renderer.setRenderTarget(target);
    renderer.clear();
    renderer.render(scene, this.#eye);
    renderer.setRenderTarget(null);
  }

  dispose(): void {
    this.#mirror.dispose();
    this.#sky.dispose();
  }
}
