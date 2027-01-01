import {
  Color, DirectionalLight, Group, MathUtils, Mesh, PMREMGenerator, Scene, type ShaderMaterial, type Texture, Vector2, Vector3,
  type WebGLRenderer, type WebGLRenderTarget,
} from 'three';
import { Sky as Dome } from 'three/addons/objects/Sky.js';
import { HEIGHT, WIDTH } from '../../sim.ts';
import { DEPTH } from '../city.ts';
import type { Arc, Sky } from '../sky.ts';
import type { View } from '../view.ts';

// Metres above the street at which the sky begins at most, so that it is not half empty in a high window.
const HORIZON = 80;
const CLOUD_PATTERN = 4e-7; // how much of the clouds' pattern a metre is, by eye: they are far away and seem slow

// The light of an hour.
interface Light {
  // The one strong light: the sun, or the moon at night.
  power: number;
  exposure: number;
  // The share of a surface that haze hides at each further metre.
  haze: number;
  glow: number;
  // How strong lamps and lit windows are.
  lamps: number;
  // How bright the sky is, and how much of it arrives on surfaces.
  sky: number;
  ambient: number;
  // Of the calculated sky: how blue and how dusty it is, and how high its sun stands, in degrees.
  rayleigh: number;
  dust: number;
  elevation: number;
  lamp: Color;
  air: Color;
  // Street and opposite houses, as windows mirror them.
  ground: Color;
  // What the calculated sky lacks at night: its colours at the top and at the horizon, and that of the clouds.
  top: Color;
  low: Color;
  clouds: Color;
  disc: Color;
}

type Tint = 'lamp' | 'air' | 'ground' | 'top' | 'low' | 'clouds' | 'disc';
const createLight = (numbers: Omit<Light, Tint>, colors: Record<Tint, string>): Light => ({
  ...numbers, ...(Object.fromEntries(Object.entries(colors).map(([part, color]) => [part, new Color(color)])) as Record<Tint, Color>),
});

// Functions, because this file may create nothing of three.js while it loads.
const LIGHTS = {
  night: () => createLight({ sky: 1, ambient: 2.6, power: 0.5, exposure: 0.91, haze: 0.0022, glow: 0.28, lamps: 1.35, rayleigh: 1, dust: 1, elevation: -6 }, {
    lamp: '#a8bdf2', air: '#121a30', ground: '#14161c', top: '#070e22', low: '#1c2740', clouds: '#2a3350', disc: '#dfe6f2',
  }),
  dawn: () => createLight({ sky: 0.3, ambient: 2.5, power: 3, exposure: 1.1, haze: 0.0022, glow: 0.12, lamps: 0.22, rayleigh: 1.6, dust: 0.7, elevation: 5 }, {
    lamp: '#ffcfa6', air: '#8d7b7e', ground: '#3a3638', top: '#06101f', low: '#0a0a10', clouds: '#000000', disc: '#ffd2a0',
  }),
  dusk: () => createLight({ sky: 0.3, ambient: 2.6, power: 2.8, exposure: 1.15, haze: 0.0022, glow: 0.16, lamps: 0.6, rayleigh: 2, dust: 0.7, elevation: 3 }, {
    lamp: '#ffc39c', air: '#7a5f62', ground: '#352f33', top: '#0a1226', low: '#1c1216', clouds: '#000000', disc: '#ffb070',
  }),
  day: () => createLight({ sky: 0.17, ambient: 3, power: 4.2, exposure: 0.7, haze: 0.0026, glow: 0.08, lamps: 0.03, rayleigh: 1, dust: 1, elevation: 52 }, {
    lamp: '#fff0da', air: '#8fa6bd', ground: '#55524c', top: '#000000', low: '#000000', clouds: '#000000', disc: '#fff6e4',
  }),
};

function blend(from: Light, to: Light, share: number): Light {
  return Object.fromEntries(Object.entries(from).map(([part, value]) => {
    const other = to[part as keyof Light];
    return [part, value instanceof Color ? value.lerp(other as Color, share) : MathUtils.lerp(value, other as number, share)];
  })) as unknown as Light;
}

// azimuth is 0 towards the camera and grows to the right.
const towards = (azimuth: number, elevation: number) =>
  new Vector3().setFromSphericalCoords(1, MathUtils.degToRad(90 - elevation), MathUtils.degToRad(azimuth));

// direction leads to the lamp. It stands to the side and in front of the houses, although sun and moon are seen behind
// them: otherwise all fronts would be dark.
export function lightAt({ stars, sun, moon }: Sky): Light & { direction: Vector3 } {
  const low = sun.along < 0.5 ? LIGHTS.dawn() : LIGHTS.dusk();
  const light = blend(blend(low, LIGHTS.day(), MathUtils.smoothstep(sun.height, 0, 0.6)), LIGHTS.night(), stars);
  // There is only one lamp: the sun has gone out before the moon begins.
  const isMoon = stars > 0.5;
  light.power *= isMoon ? MathUtils.smoothstep(stars, 0.5, 1) : 1 - MathUtils.smoothstep(stars, 0, 0.5);
  const direction = isMoon ? towards(MathUtils.lerp(-50, 50, moon.along), 38)
    : towards(MathUtils.lerp(-64, 64, 1 - (1 - sun.along) ** 1.8), 15 + 38 * sun.height);
  return { ...light, direction };
}

// What is added to the sky of three.js.
const UNIFORMS = /* glsl */`
  uniform vec3 uAir, uTop, uLow, uClouds, uSun, uMoon, uDisc, uGround;
  uniform vec2 uDrift;
  uniform float uRaise, uPower, uSunSeen, uMoonSeen, uStars, uMirrored;
  // Keeps the wide glow around a sun in the middle of the picture from hiding the city.
  float dimmed(vec3 color) {
    float light = dot(color, vec3(.2126, .7152, .0722)) * uPower;
    return light < .7 ? 1. : (.7 + .6 * (1. - exp(.7 - light))) / light;
  }
  float speck(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973));
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
`;
const BODIES = /* glsl */`
  texColor *= dimmed(texColor);
  texColor += mix(uLow, uTop, pow(clamp(direction.y * 2.4, 0., 1.), .55));
  if (uMirrored < .5) {
    float fromSun = length(direction - uSun);
    texColor += uDisc * uSunSeen * (70. * (1. - smoothstep(.0095, .0125, fromSun)) + .55 * exp(-fromSun * 34.) + .10 * exp(-fromSun * 7.));
    float fromMoon = length(direction - uMoon);
    vec2 face = (direction - uMoon).xy / .021;
    float seas = smoothstep(.35, .75, .6 * vnoise(face * 2.2 + 4.) + .4 * vnoise(face * 5. + 9.) + .5);
    float moon = (1. - smoothstep(.94, 1., length(face))) * step(direction.z, 0.);
    if (uStars > 0.) {
      vec2 field = direction.xy / max(-direction.z, .1) * 130.;
      vec2 cell = floor(field);
      float bright = pow(speck(cell + 7.), 24.);
      vec2 away = fract(field) - .25 - .5 * vec2(speck(cell + 31.), speck(cell + 57.));
      texColor += uStars * (1. - moon) * bright * 1.3 * (1. - smoothstep(.02, .13, length(away))) * smoothstep(.02, .3, direction.y) * mix(vec3(1., .85, .7), vec3(.75, .85, 1.), speck(cell + 83.));
    }
    texColor += uDisc * uMoonSeen * (moon * mix(2.1, 1., seas) + .09 * exp(-max(fromMoon - .02, 0.) * 22.));
  }
`;
// Only for what surfaces receive and mirror: street below, and the houses on the other side of it. Paler, because walls
// of other houses give back part of it.
const OPPOSITE = /* glsl */`
  if (uMirrored > .5) {
    float side = atan(direction.x, direction.z) * 9.;
    float roofs = direction.z > 0. ? .10 + .30 * speck(vec2(floor(side), 3.)) * speck(vec2(floor(side), 8.)) : 0.;
    texColor = mix(vec3(dot(texColor, vec3(.2126, .7152, .0722))), texColor, .55);
    texColor = mix(uGround, texColor, smoothstep(roofs - .01, roofs + .01, direction.y));
  }
`;

function change(code: string, old: string, now: string): string {
  if (!code.includes(old)) throw new Error(`The sky of three.js has changed: ${old}`);
  return code.replace(old, now);
}

function createDome(): Dome {
  const dome = new Dome();
  const { material } = dome;
  for (const name of ['uAir', 'uTop', 'uLow', 'uClouds', 'uDisc', 'uGround']) material.uniforms[name] = { value: new Color() };
  for (const name of ['uSun', 'uMoon']) material.uniforms[name] = { value: new Vector3() };
  for (const name of ['uSunSeen', 'uMoonSeen', 'uStars', 'uMirrored', 'uPower', 'uRaise']) material.uniforms[name] = { value: 0 };
  material.uniforms.uDrift = { value: new Vector2() };
  let code = change(material.fragmentShader, 'void main() {', `${UNIFORMS}\nvoid main() {`);
  code = change(code, 'vec3 direction = normalize( vWorldPosition - cameraPosition );', `vec3 direction = normalize( vWorldPosition - cameraPosition );
    if (uMirrored < .5) direction = normalize(direction + vec3(0., uRaise * max(-direction.z, 0.), 0.));`);
  // Clouds cover sun, moon and stars, and go with the wind instead of a fixed way.
  code = change(code, '// Volumetric Cloud Slab', BODIES);
  code = change(code, 'vec2 driftUV = vec2( time * cloudSpeed );', 'vec2 driftUV = uDrift;');
  code = change(code, 'texColor = mix( texColor, aerialCloud, alpha );', 'texColor = mix( texColor, aerialCloud * dimmed( aerialCloud ) + uClouds * ( 0.35 + scatter ), alpha );');
  code = change(code, 'gl_FragColor = vec4( texColor, 1.0 );', `${OPPOSITE}\ngl_FragColor = vec4( mix( uAir, texColor * uPower, max( uMirrored, .15 + .85 * smoothstep( -.05, .09, direction.y ) ) ), 1.0 );`);
  material.fragmentShader = code;
  const { cloudCoverage, cloudDensity, cloudElevation, showSunDisc } = material.uniforms;
  cloudCoverage.value = 0.42;
  cloudDensity.value = 0.5;
  cloudElevation.value = 0.5;
  showSunDisc.value = 0;
  // Around the camera wherever it goes, and behind everything: its shader gives it the largest depth.
  dome.scale.setScalar(4000);
  dome.renderOrder = 1;
  return dome;
}

// Sky, clouds, sun, moon and stars, with the light that comes from them.
export class Heavens extends Group {
  readonly lamp = new DirectionalLight();
  // The sky as surfaces see it.
  environment: Texture | null = null;
  inCity = false;
  #direction = new Vector3(0, 0, 1);
  #elevation = 0;
  #dome!: Dome;
  // What was asked for last.
  #shown: [Sky, View, Arc] | null = null;
  readonly #mirrored = new Scene();
  readonly #generator: PMREMGenerator;
  #target: WebGLRenderTarget | null = null;

  constructor(renderer: WebGLRenderer) {
    super();
    this.#generator = new PMREMGenerator(renderer);
    this.#raiseDome();
    // The browser took the graphics memory away and gives it back empty. What was drawn into it only once is lost: the
    // pattern of the clouds, which a dome makes at its first frame, and the environment. There is nothing left to free.
    renderer.domElement.addEventListener('webglcontextrestored', () => {
      const { value: drift } = this.#uniforms.uDrift;
      this.#dome.removeFromParent();
      this.#target = null;
      this.#raiseDome();
      this.#uniforms.uDrift.value = drift;
      if (this.#shown === null) return;
      this.paint(this.#shown[0]);
      this.place(...this.#shown);
    });
    this.lamp.castShadow = true;
    this.lamp.shadow.mapSize.set(2048, 1024);
    this.lamp.shadow.normalBias = 0.05;
    this.lamp.shadow.bias = -0.0003;
  }

  #raiseDome(): void {
    this.#dome = createDome();
    this.add(this.#dome);
    const dome = new Mesh(this.#dome.geometry, this.#dome.material);
    dome.scale.setScalar(10);
    this.#mirrored.clear().add(dome);
  }

  get #uniforms() {
    return (this.#dome.material as ShaderMaterial).uniforms;
  }

  paint(sky: Sky): void {
    const light = lightAt(sky);
    this.lamp.color.copy(light.lamp);
    this.lamp.intensity = light.power;
    this.#direction = light.direction;
    const u = this.#uniforms;
    u.rayleigh.value = light.rayleigh;
    u.mieCoefficient.value = 0.005 * light.dust;
    for (const [name, color] of [['uAir', light.air], ['uTop', light.top], ['uLow', light.low], ['uClouds', light.clouds], ['uDisc', light.disc], ['uGround', light.ground]] as const) {
      u[name].value.copy(color);
    }
    u.uStars.value = sky.stars;
    u.uPower.value = light.sky;
    this.#elevation = light.elevation;
  }

  // Sun and moon stand where scene.ts wants them. Clouds need to keep clear of nothing.
  place(sky: Sky, view: View, arc: Arc): { from: number; to: number } {
    this.#shown = [sky, view, arc];
    const { sun, moon, stars } = sky;
    const horizon = Math.min(view.middle, HORIZON);
    this.#uniforms.uRaise.value = (view.middle - horizon) / view.distance;
    for (const [name, { along, height, risen }] of [['uSun', sun], ['uMoon', moon]] as const) {
      const x = MathUtils.lerp(arc.left, arc.right, along);
      // The sun is gone before it gets dark, and does not shine between stars.
      const up = name === 'uSun' ? Math.min(risen, 1 - MathUtils.smoothstep(stars, 0, 0.4)) : risen;
      const y = MathUtils.lerp(view.bottom - 2 * arc.radius, MathUtils.lerp(arc.low, arc.high, height), up);
      this.#uniforms[`${name}Seen`].value = up;
      this.#uniforms[name].value.set(x - WIDTH / 2, y - horizon, -view.distance).normalize();
    }
    // The glow in the air is around the sun that is seen, but as low as the colours of the hour need it.
    const u = this.#uniforms;
    const { x, z } = u.uSun.value;
    u.sunPosition.value.copy(towards(MathUtils.radToDeg(Math.atan2(x, z)), this.#elevation));
    u.uMirrored.value = 1;
    const old = this.#target;
    this.#target = this.#generator.fromScene(this.#mirrored, 0, 0.1, 100, { size: 128 });
    u.uMirrored.value = 0;
    old?.dispose();
    this.environment = this.#target.texture;
    this.#fitShadow(view);
    return { from: 0, to: 0 };
  }

  watch(): void {}

  // For the water: where the clearer one of sun and moon is seen from the camera, and the tangent of the height at which the
  // sky begins. It is below 0 in a tall window.
  get body(): { direction: Vector3; seen: number; horizon: number } {
    const { uSun, uMoon, uSunSeen, uMoonSeen, uRaise } = this.#uniforms;
    const [place, seen] = uSunSeen.value > uMoonSeen.value ? [uSun, uSunSeen] : [uMoon, uMoonSeen];
    return { direction: place.value, seen: seen.value, horizon: -uRaise.value };
  }

  // Metres that the clouds move to the right.
  drift(metres: number): void {
    this.#uniforms.uDrift.value.x -= metres * CLOUD_PATTERN;
  }

  // The shadow map covers all that can be seen and nothing else, so that its shadows are as sharp as possible.
  #fitShadow(view: View): void {
    const { lamp } = this;
    const half = this.inCity ? Math.min(view.width, WIDTH + 60) / 2 : view.width / 2 + 10;
    const [low, high, back, front] = this.inCity ? [0, HEIGHT + 14, -DEPTH, 14] : [view.bottom, view.top, -130, 12];
    lamp.target.position.set(WIDTH / 2, (low + high) / 2, (back + front) / 2);
    lamp.position.copy(lamp.target.position).addScaledVector(this.#direction, 600);
    lamp.updateMatrixWorld();
    lamp.target.updateMatrixWorld();
    const { camera } = lamp.shadow;
    camera.position.copy(lamp.position);
    camera.lookAt(lamp.target.position);
    camera.updateMatrixWorld();
    const [from, to] = [new Vector3(Infinity, Infinity, Infinity), new Vector3(-Infinity, -Infinity, -Infinity)];
    for (const x of [WIDTH / 2 - half, WIDTH / 2 + half]) {
      for (const y of [low, high]) {
        for (const z of [back, front]) {
          const corner = new Vector3(x, y, z).applyMatrix4(camera.matrixWorldInverse);
          from.min(corner);
          to.max(corner);
        }
      }
    }
    Object.assign(camera, { left: from.x, right: to.x, bottom: from.y, top: to.y, near: 1, far: -from.z + 1 });
    camera.updateProjectionMatrix();
  }

  dispose(): void {
    this.#target?.dispose();
    this.#generator.dispose();
    this.#dome.dispose();
  }
}
