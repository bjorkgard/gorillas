import { type IUniform, type Material, MeshStandardMaterial, type Texture } from 'three';

// A photo as a uniform. Its value changes once, when the photo is decoded.
export type Photo = IUniform<Texture>;
type Kinds<Name extends string> = Record<Name | `${Name}Relief` | `${Name}Finish`, Photo>;
export type WallPhotos = Kinds<'brick' | 'concrete' | 'plaster'>;
export type StreetPhotos = Kinds<'asphalt'>;

// The colour of the lamps along the street, in GLSL.
export const LAMP = 'vec3(1., .66, .36)';

// For every surface that is painted by its place in the world, in metres.
const HELPERS = /* glsl */`
  varying vec3 vPlace;
  varying vec3 vFacing;
  // What paint() sets. sunlit is the share of the sun that arrives, shade that of the sky, mirror that of reflections.
  vec3 albedo, glow, relief;
  float finish, metal, sunlit, shade, mirror;
  // Metres in one pixel, and how fast the place on the wall changes.
  float pixel;
  vec2 placeX, placeY;

  // Averages of the photos, which are divided by them so that only their pattern is left.
  const vec3 BRICKS = vec3(.147, .087, .072), CONCRETES = vec3(.266, .235, .162), PLASTERS = vec3(.407, .366, .352);

  float hash(vec2 p) {
    uvec2 q = uvec2(ivec2(floor(p)) + 4096) * uvec2(1597334673u, 3812015801u);
    uint n = (q.x ^ q.y) * 1597334673u;
    n ^= n >> 15u;
    return float(n * 2246822519u >> 8u) / 16777216.;
  }
  vec4 hash4(vec2 p) {
    return vec4(hash(p), hash(p + vec2(311., 73.)), hash(p + vec2(97., 541.)), hash(p + vec2(733., 389.)));
  }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3. - 2. * f);
    return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + 1.), f.x), f.y);
  }
  float rough(vec2 p) {
    return noise(p) * .5 + noise(p * 2.1 + 17.) * .3 + noise(p * 4.3 + 41.) * .2;
  }
  // The lamps along the street: their colour, and how near one is.
  const vec3 LAMP = ${LAMP};
  float lampsAt(float x) {
    return .5 + .5 * cos(x * .26);
  }
  // The share of a pixel at x that lies between from and to.
  float inside(float x, float from, float to) {
    return clamp((x - from) / pixel + .5, 0., 1.) * clamp((to - x) / pixel + .5, 0., 1.);
  }
  // area is left, bottom, right, top.
  float inside(vec2 p, vec4 area) {
    return inside(p.x, area.x, area.z) * inside(p.y, area.y, area.w);
  }
  // One photo that repeats after so many metres, mixed with itself at another size and angle, so that no repeat shows.
  // Courses of bricks stay level.
  const mat2 LEVEL = mat2(.77), TURNED = mat2(.8, -.6, .6, .8) * .37;
  vec3 photo(sampler2D image, vec2 p, float metres, mat2 turn) {
    vec3 near = textureGrad(image, p / metres, placeX / metres, placeY / metres).rgb;
    vec3 far = textureGrad(image, turn * p / metres + 3.7, turn * placeX / metres, turn * placeY / metres).rgb;
    return mix(near, far, smoothstep(.3, .7, noise(p * .31)) * .7);
  }
  vec3 photo(sampler2D image, vec2 p, float metres) {
    return photo(image, p, metres, TURNED);
  }
`;

// Adds code after the parts of three.js' shaders that it names. The key stands for the code.
export function patch(
  material: Material, key: string, uniforms: Record<string, IUniform>, vertex: [string, string][], fragment: [string, string][],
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

// A material whose colour, roughness, relief and own light come from `paint`, a GLSL function void paint().
export function createSurface(
  uniforms: Record<string, IUniform>,
  // varyings are declared for both stages and set in vertex, which may read what attributes declares.
  { helpers, paint, varyings = '', attributes = '', vertex = '' }: { helpers: string; paint: string; varyings?: string; attributes?: string; vertex?: string },
): MeshStandardMaterial {
  const material = new MeshStandardMaterial();
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vPlace;\nvarying vec3 vFacing;\n${varyings}\n${attributes}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          mat4 world = modelMatrix;
          #ifdef USE_INSTANCING
            world = world * instanceMatrix;
          #endif
          vPlace = (world * vec4(transformed, 1.)).xyz;
          vFacing = mat3(world) * objectNormal;
          ${vertex}
        }`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${HELPERS}\n${varyings}\n${helpers}\nvoid paint() {\n${paint}\n}`)
      .replace('#include <map_fragment>', `
        glow = vec3(0.);
        relief = normalize(vFacing);
        metal = 0.;
        finish = sunlit = shade = mirror = 1.;
        paint();
        diffuseColor.rgb = albedo;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = finish;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metal;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(relief, 0.)).xyz);')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += glow;')
      .replace('#include <aomap_fragment>', `
        reflectedLight.directDiffuse *= sunlit;
        reflectedLight.directSpecular *= sunlit;
        reflectedLight.indirectDiffuse *= shade;
        reflectedLight.indirectSpecular *= shade * mirror;`);
  };
  // Every material has its own text, and three.js would otherwise tell them apart by onBeforeCompile, which is the same.
  material.customProgramCacheKey = () => paint;
  return material;
}
