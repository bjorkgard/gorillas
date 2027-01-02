// The camera pass: contact shade, haze, glow and film look. Maintained by hand.
// It began as the class Look in look.js of the graphics guide "make it realistic" (2027-01-01), whose licence says: "the
// text and the code in this file are free to use and change in your own games, also commercial ones".
// Changed since: everything that loads files is gone, and so are light shafts, mirrors, speed blur, lens flare and options
// that this game does not use. Haze starts at a distance. The glow is new: UnrealBloomPass creates objects of three.js while it loads, which uses up random numbers
// and so moves the clouds of Old school. Colour fringes are a tenth as wide.
import {
  Color, DepthTexture, HalfFloatType, LinearFilter, Matrix4, Mesh, NearestFilter, NoToneMapping,
  OrthographicCamera, PCFShadowMap, PlaneGeometry, RedFormat, ShaderMaterial, UnsignedByteType, UnsignedIntType,
  Vector2, Vector3, Vector4, WebGLRenderTarget,
} from 'three';

export class Look {
  constructor(renderer, o = {}) {
    this.smaller = []; this.larger = [];
    this.renderer = renderer; this.o = { aoSize: .7, fog: .004, fogColor: '#9fb0c0', fogTop: 12, fogStart: 0, bloom: .12, exposure: 1, saturation: 1.12, vignette: .25, grain: .035, samples: 4, ...o };
    renderer.toneMapping = NoToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = PCFShadowMap; this.q = new Mesh(new PlaneGeometry(2, 2)); this.q.frustumCulled = false; this.cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const U = this.u = { tC: { value: null }, tD: { value: null }, tH: { value: null }, uPI: { value: new Matrix4() }, uVI: { value: new Matrix4() }, uFC: { value: new Color() }, uPx: { value: new Vector2() }, uA: { value: new Vector4() }, uB: { value: new Vector3() }, uT: { value: 0 }, tI: { value: null }, tJ: { value: null }, uI: { value: new Vector2() }, uCut: { value: 0 }, uGlow: { value: 0 }, toneMappingExposure: { value: 1 } };
    const vs = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', head = `precision highp float; varying vec2 vUv; uniform sampler2D tC, tD, tH; uniform mat4 uPI, uVI; uniform vec3 uFC; uniform vec2 uPx; uniform vec4 uA; uniform vec3 uB; uniform float uT;
      vec3 vp(vec2 u){ u = (floor(u / uPx) + .5) * uPx; vec4 p = uPI * vec4(vec3(u, texture2D(tD, u).r) * 2. - 1., 1.); return p.xyz / p.w; } float ign(vec2 p){ ivec2 i = ivec2(p) & 3; int x = i.x ^ i.y, y = i.y; return (float((x & 1) * 8 + (y & 1) * 4 + (x >> 1) * 2 + (y >> 1)) + .5) / 16.; }`;
    const mk = (f) => new ShaderMaterial({ uniforms: U, vertexShader: vs, fragmentShader: head + f, depthTest: false, depthWrite: false });
    this.mHalf = mk(`void main(){ vec2 U = vUv - .5 * uPx; vec3 P = vp(U); float sky = step(.99999, texture2D(tD, U).r), an = ign(gl_FragCoord.xy), ao = 0.;
      if (sky < .5) { vec3 a = vp(U + vec2(uPx.x, 0.)) - P, b = P - vp(U - vec2(uPx.x, 0.)), c = vp(U + vec2(0., uPx.y)) - P, e = P - vp(U - vec2(0., uPx.y)), N = normalize(cross(abs(a.z) < abs(b.z) ? a : b, abs(c.z) < abs(e.z) ? c : e));
        for (int i = 0; i < 12; i++) { float f = (float(i) + an) / 12., t = float(i) * 2.39996 + an * 6.2832; vec2 q = U + vec2(cos(t), sin(t)) * f * uA.y * vec2(uPx.x / uPx.y, 1.) * .8 / max(-P.z, .4); vec3 v = vp(q) - P; float l = length(v) + 1e-4; ao += max(0., dot(N, v) / l - .12) * smoothstep(uA.y * 2., uA.y * .5, l); } }
      gl_FragColor = vec4(clamp(1. - ao * 2.2 / 12., 0., 1.)); }`);
    this.mMix = mk(`
      void main(){ float z = -vp(vUv).z, w = 0., ao = 0.; for (int y = -1; y <= 2; y++) for (int x = -1; x <= 2; x++) { vec2 q = vUv + (vec2(x, y) - .5) * uPx * 2.; vec4 h = texture2D(tH, q); float k = 1. / (.02 + abs(-vp(q).z - z) / z * 12.); ao += h.r * k; w += k; }
      ao /= w; vec3 c = texture2D(tC, vUv).rgb; float lum = dot(c, vec3(.33)); c *= mix(pow(ao, 1.6), 1., smoothstep(.6, 2.5, lum) * .7); float y = max((uVI * vec4(vp(vUv), 1.)).y, 0.), T = exp(-uA.z * max(z - uA.x, 0.) * (1. + 1.5 * exp(-y / uA.w))); if (texture2D(tD, vUv).r > .99999) T = 1.; gl_FragColor = vec4(min(mix(uFC, c, T), vec3(18.)), 1.); }`);
    this.mOut = mk(`\n#include <tonemapping_pars_fragment>
uniform sampler2D tI; uniform float uGlow; void main(){ vec2 d = vUv - .5; float r = dot(d, d); vec3 c = vec3(texture2D(tC, vUv - d * r * .0006).r, texture2D(tC, vUv).g, texture2D(tC, vUv + d * r * .0006).b) + texture2D(tI, vUv).rgb * uGlow;
      c *= 1. - uB.y * smoothstep(.08, .6, r) * 1.6;
      c = AgXToneMapping(c); c = pow(max(c, 0.), vec3(1.15)) * 1.012; c = mix(vec3(dot(c, vec3(.2126, .7152, .0722))), c, uB.x * 1.12); c = sRGBTransferOETF(vec4(clamp(c, 0., 1.), 1.)).rgb; float lg = dot(c, vec3(.33)); c += vec3(-.016, .002, .020) * (1. - lg) * (1. - lg) * smoothstep(0., .12, lg) + vec3(.012, .002, -.012) * lg * lg; float n = fract(sin(dot(gl_FragCoord.xy + fract(uT) * 91.7, vec2(12.9898, 78.233))) * 43758.5453) - .5; c += n * uB.z * (1. - .6 * dot(c, vec3(.33))); gl_FragColor = vec4(c, 1.); }`);
    this.mDown = mk(`uniform sampler2D tI; uniform vec2 uI; uniform float uCut; void main(){ vec3 s = vec3(0.); for (int i = 0; i < 4; i++) { vec3 c = texture2D(tI, vUv + (vec2(i & 1, i >> 1) * 2. - 1.) * uI).rgb; s += c * (uCut > 0. ? smoothstep(uCut, uCut + .5, dot(c, vec3(.2126, .7152, .0722))) : 1.) / 4.; } gl_FragColor = vec4(s, 1.); }`);
    this.mUp = mk(`uniform sampler2D tI, tJ; uniform vec2 uI; void main(){ vec3 s = vec3(0.); for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) s += texture2D(tI, vUv + vec2(x, y) * uI).rgb * float((2 - abs(x)) * (2 - abs(y))) / 16.; gl_FragColor = vec4(texture2D(tJ, vUv).rgb + s, 1.); }`); this.size();
  }
  size() { const r = this.renderer, v = r.getDrawingBufferSize(new Vector2()), w = v.x, h = v.y, s = this.o.samples; if (this.w === w && this.h === h && this.s === s) return; this.w = w; this.h = h; this.s = s; for (const t of [this.a, this.b, this.hf]) t && t.dispose(); const o = { type: HalfFloatType, magFilter: LinearFilter, minFilter: LinearFilter };
    this.a = new WebGLRenderTarget(w, h, { ...o, samples: s, depthTexture: new DepthTexture(w, h, UnsignedIntType) }); this.b = new WebGLRenderTarget(w, h, o); this.hf = new WebGLRenderTarget(w >> 1, h >> 1, { ...o, type: UnsignedByteType, format: RedFormat, depthBuffer: false, minFilter: NearestFilter, magFilter: NearestFilter }); this.u.uPx.value.set(1 / w, 1 / h);
    for (const t of [...this.smaller, ...this.larger]) t.dispose();
    const halved = (_, i) => new WebGLRenderTarget(Math.max(1, w >> i + 1), Math.max(1, h >> i + 1), { ...o, depthBuffer: false });
    this.smaller = Array.from({ length: 5 }, halved);
    this.larger = Array.from({ length: 4 }, halved);
  }
  pass(m, to) { this.q.material = m; this.renderer.setRenderTarget(to); this.renderer.render(this.q, this.cam); }
  render(scene, c) { const { renderer: r, u, o } = this; this.size(); r.setRenderTarget(this.a); r.render(scene, c);
    u.tD.value = this.a.depthTexture; u.uPI.value.copy(c.projectionMatrixInverse); u.uVI.value.copy(c.matrixWorld); u.uFC.value.set(o.fogColor); u.uT.value = performance.now() * .001;
    u.uA.value.set(o.fogStart, o.aoSize, o.fog, o.fogTop); u.uB.value.set(o.saturation, o.vignette, o.grain); u.toneMappingExposure.value = o.exposure;
    this.pass(this.mHalf, this.hf); u.tH.value = this.hf.texture; u.tC.value = this.a.texture; this.pass(this.mMix, this.b);
    // Halves the picture again and again, so that a narrow blur reaches far. The first step keeps only what glows.
    let from = this.b;
    const read = () => { u.tI.value = from.texture; u.uI.value.set(1 / from.width, 1 / from.height); };
    this.smaller.forEach((to, i) => { read(); u.uCut.value = i === 0 ? 2 : 0; this.pass(this.mDown, to); from = to; });
    // Adds the sizes up again, each blurred onto the next larger one, so that light is strong near its source and fades out.
    for (let i = this.larger.length - 1; i >= 0; i--) { read(); u.tJ.value = this.smaller[i].texture; this.pass(this.mUp, this.larger[i]); from = this.larger[i]; }
    u.tI.value = from.texture; u.uGlow.value = o.bloom * .6; u.tC.value = this.b.texture;
    this.pass(this.mOut, null); }
  dispose() { for (const t of [this.a, this.b, this.hf, ...this.smaller, ...this.larger, this.q.geometry, this.mHalf, this.mMix, this.mDown, this.mUp, this.mOut]) t.dispose(); }
}
