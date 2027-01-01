// A silverback with fur, in the place and with the moves of the gorilla of boxes.
import {
  type BufferGeometry, Color, Group, InstancedMesh, type Material, MathUtils, Matrix4, Mesh, MeshDepthMaterial,
  MeshStandardMaterial, type Object3D, SphereGeometry, Vector2, Vector3,
} from 'three';
import type { Player } from '../../sim.ts';
import { Gorilla } from '../gorilla.ts';
import type { Sky } from '../sky.ts';
import { createShape, SHOULDER } from './gorilla-shape.ts';
import { lightAt } from './sky.ts';

const EYE = { x: 0.39, y: 8.4, z: -0.24, radius: 0.15 };

// Layers of fur, and how many of them each pixel of a metre is worth: a small gorilla needs few.
const LAYERS = 20;
const LAYERS_PER_PIXEL = 1.1;
const FEWEST_LAYERS = 5;

// How strong fur shines in the dark, in shares of the light of the hour: at least 3 : 1 against the sky, see paint().
const DUSK_SHEEN = 2.45;
const NIGHT_SHEEN = 1.2;
const FILL = 1.4;

// How hair leaves the skin: out along the normal at first, then down along the surface. In shares of its length.
const RISE = 0.45;
const FALL = 0.8;
// It also lies backwards a little.
const BACK = 0.35;

// Where a hair at a vertex of the fur is at a share of its length, with the arms down.
export function furAt({ attributes: { position, normal, coat } }: BufferGeometry, vertex: number, height: number): Vector3 {
  const out = new Vector3().fromBufferAttribute(normal, vertex);
  const along = new Vector3(0, -1, -BACK);
  along.addScaledVector(out, -along.dot(out));
  const length = coat.getY(vertex);
  return new Vector3().fromBufferAttribute(position, vertex)
    .addScaledVector(out, length * height * (1 - RISE * height)).addScaledVector(along, length * FALL * height * height);
}

// Always with a point: GLSL takes 7 for a whole number.
const glsl = (value: number) => value.toFixed(2);

const TURN = /* glsl */`
  attribute vec4 coat;
  uniform vec3 uLeft, uRight;
  // Turns with the arm. Around the shoulder each place turns by its own share, so that the skin stretches there.
  float armTurn() {
    return position.x < 0. ? uLeft.z : uRight.z;
  }
  vec3 turned(vec3 v) {
    float angle = coat.x * armTurn(), s = sin(angle), c = cos(angle);
    return vec3(v.x * c - v.y * s, v.x * s + v.y * c, v.z);
  }
  vec3 placed(vec3 v) {
    vec3 shoulder = vec3(sign(position.x) * ${glsl(SHOULDER.x)}, ${glsl(SHOULDER.y)}, 0.);
    return turned(v - shoulder) + shoulder;
  }
  // How much a place faces the gap between body and arm: the inside of the arm, and the flank while the arm hangs there.
  float inward(vec3 normal) {
    float outward = normal.x * sign(position.x);
    float flank = step(1.5, position.y) * step(position.y, 6.6) * (1. - min(1., abs(armTurn())));
    return mix(outward * flank, -outward, coat.x);
  }
  // The same as furAt().
  vec3 hair(vec3 root, vec3 normal, float height) {
    // A little as it was combed, otherwise where it hangs.
    vec3 along = .15 * turned(vec3(0., -1., -${glsl(BACK)})) + .85 * vec3(0., -1., -${glsl(BACK)});
    along -= normal * dot(normal, along);
    return root + coat.y * (normal * height * (1. - ${glsl(RISE)} * height) + along * ${glsl(FALL)} * height * height);
  }
`;
const NOISE = /* glsl */`
  float hash(vec3 p) {
    uvec3 q = uvec3(ivec3(p) + 4096) * uvec3(1597334673u, 3812015801u, 2798796415u);
    uint n = (q.x ^ q.y ^ q.z) * 1597334673u;
    n ^= n >> 15u;
    return float(n * 2246822519u >> 8u) / 16777216.;
  }
  float noise(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f * f * (3. - 2. * f);
    vec2 o = vec2(0., 1.);
    return mix(mix(mix(hash(i), hash(i + o.yxx), f.x), mix(hash(i + o.xyx), hash(i + o.yyx), f.x), f.y),
      mix(mix(hash(i + o.xxy), hash(i + o.yxy), f.x), mix(hash(i + o.xyy), hash(i + 1.), f.x), f.y), f.z);
  }
`;
const VARYINGS = 'varying vec3 vRoot; varying vec4 vCoat; varying float vHeight; varying float vInner; varying float vTop; varying vec3 vLean;';
const LOOKS = /* glsl */`
  ${VARYINGS}
  ${NOISE}
  // Light of its own: that from behind and where it comes from, the sheen of moon and night sky on fur, and that which the
  // night gives all dark things.
  uniform vec3 uRim, uBehind, uSheen, uFill;
  // 1 in the evening, when the sky is so bright still that only a strong sheen can be seen, 0 at night.
  uniform float uDusk;
  uniform float uPixel;
  // 1 in the close-up of the victory, 0 in a match, where strands are finer than a pixel and would flicker.
  float closeness() {
    return 1. - smoothstep(.08, .13, uPixel);
  }
`;
const RIM = /* glsl */`
  // Set before this: near, from closeness(); rim, how much hair a place has that catches light from behind; shine, how
  // much sheen it has; and fill, the share of its own colour that it gives back at night.
  {
    vec3 facing = normalize(vNormal);
    float grazing = max(0., 1. - abs(dot(facing, normalize(vViewPosition))));
    float behind = .5 + .5 * dot(facing, uBehind);
    // Neither between body and arm nor in folds.
    float open = (1. - .85 * smoothstep(0., .6, vInner)) * smoothstep(.2, .7, vCoat.w);
    // In a match the edge is as narrow as two pixels.
    float edge = open * mix(smoothstep(.15, .75, grazing), pow(grazing, 3.) * .7, near);
    // Broad and from above, so that the figure looks round: strongest on head and shoulders, it fades into the body. Only
    // a small gorilla in the evening needs it all around. from and to are places on a round part: 0 its middle, 1 its edge.
    float above = smoothstep(-.7, .9, facing.y), around = uDusk * (1. - near);
    float from = mix(.3, mix(.6, .4, above), around), to = mix(1., .94, around);
    float sheen = smoothstep(from, to, sqrt(1. - pow(1. - grazing, 2.)));
    sheen = sheen * mix(.15 + .85 * above, min(1., .5 + 1.6 * above), around) + .1 * pow(above, 3.);
    sheen *= open * (1. - .9 * smoothstep(0., .25, vInner));
    totalEmissiveRadiance += uRim * rim * (edge * (1.3 + .15 * behind) + .05 * behind * near) + uSheen * shine * sheen
      + uFill * (diffuseColor.rgb * fill + .03 * behind * rim);
  }
`;

// Adds code after the parts of three.js' shaders that it names. The key stands for the code.
function patch(
  material: Material, key: string, uniforms: Uniforms, vertex: [string, string][], fragment: [string, string][],
): void {
  const patched = (code: string, parts: [string, string][]) => parts.reduce((text, [name, now]) => {
    const part = `#include <${name}>`;
    if (!text.includes(part)) throw new Error(`The shaders of three.js have changed: ${part}`);
    return text.replace(part, `${part}\n${now}`);
  }, code);
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = patched(shader.vertexShader, vertex);
    shader.fragmentShader = patched(shader.fragmentShader, fragment);
  };
  material.customProgramCacheKey = () => key;
}

// What all shaders of one gorilla share. They read the turn of the arms from the arms themselves.
const createUniforms = (left: Object3D, right: Object3D) => ({
  uLeft: { value: left.rotation }, uRight: { value: right.rotation },
  uRim: { value: new Color() }, uBehind: { value: new Vector3() },
  uSheen: { value: new Color() }, uDusk: { value: 1 }, uFill: { value: new Color() }, uGlint: { value: new Color() },
  uLayers: { value: 1 }, uPixel: { value: 1 },
});
type Uniforms = ReturnType<typeof createUniforms>;

// Bare skin, and what is seen between the hairs.
function createSkin(uniforms: Uniforms): MeshStandardMaterial {
  const skin = new MeshStandardMaterial({ color: '#241f1e', roughness: 0.48 });
  patch(skin, 'gorilla skin', uniforms, [
    ['common', `${VARYINGS}\n${TURN}`],
    ['beginnormal_vertex', 'objectNormal = turned(objectNormal);'],
    ['begin_vertex', /* glsl */`
      transformed = placed(transformed);
      vRoot = position;
      vCoat = coat;
      vInner = inward(objectNormal);`],
  ], [
    ['common', LOOKS],
    ['color_fragment', /* glsl */`
      float near = closeness();
      float bare = 1. - smoothstep(0., .12, vCoat.y);
      float chest = step(2., vRoot.y) * step(vRoot.y, 7.1);
      float folds = mix(.5, noise(vRoot * vec3(7., 12., 7.)) * .6 + noise(vRoot * 23.) * .4, near);
      diffuseColor.rgb *= mix(.25, .6 + .8 * folds, bare) * mix(.12, 1.2, vCoat.w);`],
    // The chest is dull, face and hands shine a little.
    ['roughnessmap_fragment', 'roughnessFactor = mix(roughnessFactor, .85, chest);'],
    ['emissivemap_fragment', /* glsl */`
      float rim = bare * (vRoot.y < 2. ? .9 : .12);
      float shine = bare * mix(vRoot.y < 2. ? .9 : .15, 1.8, vCoat.x) * mix(1., .4, near);
      float fill = bare * (.4 + 1.6 * max(normalize(vNormal).y + .2, 0.)) * mix(1.3, .6, chest);
      ${RIM}`],
  ]);
  return skin;
}

function createFur(uniforms: Uniforms): MeshStandardMaterial {
  const fur = new MeshStandardMaterial({ color: '#ffffff', roughness: 0.85, alphaToCoverage: true });
  patch(fur, 'gorilla fur', uniforms, [
    ['common', `uniform float uLayers;\n${VARYINGS}\n${NOISE}\n${TURN}`],
    ['beginnormal_vertex', 'objectNormal = turned(objectNormal);'],
    ['begin_vertex', /* glsl */`
      vHeight = (float(gl_InstanceID) + 1.) / uLayers;
      transformed = hair(placed(transformed), objectNormal, vHeight);
      vRoot = position;
      vCoat = coat;
      vInner = inward(objectNormal);
      vTop = smoothstep(.45, .8, normal.y);
      // Tufts lean their own way.
      vLean = vec3(noise(position * vec3(1.7, .8, 1.7)), .5, noise(position * vec3(1.7, .8, 1.7) + 31.)) - .5;`],
  ], [
    ['common', `${LOOKS}
      // Hair lies downward, and on top of head and shoulders backward.
      float lying(vec3 p, float across, float along) {
        float down = vTop < 1. ? noise(p * vec3(across, along, across)) : 0.;
        return vTop > 0. ? mix(down, noise(p * vec3(across, across, along)), vTop) : down;
      }`],
    ['color_fragment', /* glsl */`
      // Tufts with strands in them.
      float near = closeness();
      vec3 root = vRoot + vLean * .5 * vHeight;
      float tuft = mix(.5, noise(root * vec3(3.4, 1.3, 3.4) + 7.), .5 + .5 * near);
      float strand = near > 0. ? mix(.5, lying(root, 12., 2.), near) : .5;
      float thin = near > 0. ? mix(.5, lying(root + 51., 27., 3.5), near) : .5;
      float hairs = tuft * .3 + strand * .35 + thin * .35;
      // Short hair at the edge of bare skin is sparse too.
      float there = hairs * 1.5 - vHeight * .95 - .02 - (1. - smoothstep(0., .3, vCoat.y)) * .9 * (1. - strand);
      diffuseColor.a = clamp(there / max(fwidth(there), .02) + .5, 0., 1.);
      if (diffuseColor.a < .05 || vCoat.y < .03) discard;
      vec3 dark = mix(vec3(.012, .010, .009), vec3(.032, .026, .022), pow(strand * .6 + thin * .4, 2.) * 1.6);
      vec3 grey = mix(vec3(.09, .09, .092), vec3(.34, .34, .35), strand * .6 + thin * .4);
      float silver = clamp(vCoat.z * 1.25 - (1. - vCoat.z) * tuft * .6, 0., 1.);
      diffuseColor.rgb = mix(dark, grey, silver) * mix(.18, 1.15, vHeight)
        * (.7 + .6 * tuft) * (.4 + 1.2 * smoothstep(.3, .7, strand * .45 + thin * .55)) * mix(.35, 1., vCoat.w);`],
    ['normal_fragment_maps', 'normal = normalize(normal + (vec3(strand, tuft, .5) - .5) * .9 * near);'],
    ['emissivemap_fragment', /* glsl */`
      float rim = smoothstep(.1, .8, vHeight) * mix(1.3, .15 + .5 * strand + .3 * thin, near) * smoothstep(.05, .25, vCoat.y);
      float shine = rim * mix(1., .6 - .2 * uDusk, near);
      float fill = 1. - .45 * silver;
      ${RIM}`],
    // No sky is mirrored in folds.
    ['aomap_fragment', 'reflectedLight.indirectSpecular *= vCoat.w; reflectedLight.directSpecular *= vCoat.w;'],
  ]);
  return fur;
}

// The layers of fur, as many as it needs for its size on screen.
function createCoat(shape: BufferGeometry, uniforms: Uniforms): InstancedMesh {
  const coat = new InstancedMesh(shape, createFur(uniforms), LAYERS);
  const identity = new Matrix4();
  for (let i = 0; i < LAYERS; i++) coat.setMatrixAt(i, identity);
  coat.receiveShadow = true;
  const size = new Vector2();
  const vector = new Vector3();
  coat.onBeforeRender = (renderer, _, camera) => {
    // How many pixels a metre of it has.
    const away = -vector.setFromMatrixPosition(coat.matrixWorld).applyMatrix4(camera.matrixWorldInverse).z;
    const scale = vector.setFromMatrixScale(coat.matrixWorld).y;
    const pixels = (camera.projectionMatrix.elements[5] * renderer.getDrawingBufferSize(size).y * scale) / 2 / away;
    coat.count = uniforms.uLayers.value = Math.round(MathUtils.clamp(pixels * LAYERS_PER_PIXEL, FEWEST_LAYERS, LAYERS));
    uniforms.uPixel.value = 1 / pixels;
  };
  return coat;
}

function createEyes(uniforms: Uniforms): Mesh[] {
  const ball = new SphereGeometry(EYE.radius, 16, 12);
  const wet = new MeshStandardMaterial({ color: '#1c0e07', roughness: 0.2, envMapIntensity: 0.15 });
  patch(wet, 'gorilla eye', uniforms, [], [
    ['common', 'uniform vec3 uGlint;'],
    ['emissivemap_fragment', 'totalEmissiveRadiance += uGlint * pow(max(dot(normal, vec3(.22, .36, .906)), 0.), 110.);'],
  ]);
  return [-1, 1].map((side) => {
    const eye = new Mesh(ball, wet);
    eye.position.set(side * EYE.x, EYE.y, EYE.z);
    return eye;
  });
}

// Made once for all gorillas.
let shape: BufferGeometry | null = null;

export class FurryGorilla extends Gorilla {
  readonly #uniforms: Uniforms;
  readonly #shadow: MeshDepthMaterial;

  constructor(player: Player) {
    shape ??= createShape();
    const arms = [new Group(), new Group()] as const;
    const uniforms = createUniforms(...arms);
    const hide = new Mesh(shape, createSkin(uniforms));
    hide.castShadow = hide.receiveShadow = true;
    const shadow = new MeshDepthMaterial();
    patch(shadow, 'gorilla shadow', uniforms, [
      ['common', TURN], ['begin_vertex', 'transformed = hair(placed(transformed), turned(normal), .5);'],
    ], []);
    hide.customDepthMaterial = shadow;
    const coat = createCoat(shape, uniforms);
    // Arms go beyond the space of the shape.
    hide.frustumCulled = coat.frustumCulled = false;
    super(player, { arms, parts: [hide, coat, ...createEyes(uniforms)] });
    this.#uniforms = uniforms;
    this.#shadow = shadow;
  }

  paint(sky: Sky): void {
    const { lamp } = lightAt(sky);
    const { along } = sky.stars > 0.5 ? sky.moon : sky.sun;
    const { uBehind, uRim, uSheen, uDusk, uFill, uGlint } = this.#uniforms;
    uBehind.value.set(along * 2 - 1, 0.7, -0.5).normalize();
    uRim.value.copy(lamp).multiplyScalar(0.12);
    uGlint.value.copy(lamp).multiplyScalar(0.5);
    // By day the fur is dark against the sky, at night it must be brighter. In between the sky is bright still, so that the
    // sheen has to be strongest then.
    const [dusk, night] = [MathUtils.smoothstep(sky.stars, 0.15, 0.42), MathUtils.smoothstep(sky.stars, 0.45, 0.85)];
    uSheen.value.copy(lamp).multiplyScalar(MathUtils.lerp(DUSK_SHEEN * dusk, NIGHT_SHEEN, night));
    uDusk.value = 1 - night;
    uFill.value.copy(lamp).multiplyScalar(FILL * dusk);
  }

  // The scene is searched for materials to free, but this one is only a property of a mesh.
  dispose(): void {
    this.#shadow.dispose();
  }
}
