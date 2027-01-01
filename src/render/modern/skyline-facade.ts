// How the skyline is painted, in GLSL. Its houses are far away: a window is two or three pixels wide, so that only what
// survives at that size is drawn. facade.ts is for houses near by.
import { LAMP_GAP, PAVEMENT, ROW_BACK } from './houses.ts';
import { KIND } from './masonry.ts';

// Always with a point: GLSL takes 7 for a whole number.
const glsl = (value: number) => value.toFixed(2);
const kinds = Object.entries(KIND).map(([name, number]) => `#define ${name.toUpperCase()} ${number}`).join('\n');

export const VARYINGS = /* glsl */`
  varying vec4 vSpot;
  varying vec3 vHome;
  flat varying vec4 vSkin;
  flat varying vec3 vTone;
  flat varying vec2 vAir;
`;
export const ATTRIBUTES = /* glsl */`
  attribute vec4 spot, skin;
  attribute vec3 tone;
  attribute vec2 air;
`;
export const VERTEX = /* glsl */`
  vSpot = spot;
  vHome = position;
  vSkin = skin;
  vTone = tone;
  vAir = air;
`;

export const HELPERS = /* glsl */`
  ${kinds}
  uniform sampler2D uPlaster, uConcrete, uConcreteRelief;
  uniform vec3 uAir;
  uniform float uLit, uLamps, uFar, uFarShade;

  float stains(vec2 p) {
    float seed = vSkin.w * 190.;
    return photo(uPlaster, p + seed, 23.).g / PLASTERS.g * photo(uPlaster, p.yx + seed, 51.).g / PLASTERS.g;
  }
  vec3 lampColor(float turn) {
    return turn < .5 ? vec3(1., .58, .25) : turn < .8 ? vec3(1., .78, .50) : vec3(.76, .90, 1.);
  }

  // The glass of one window: it mirrors the sky like a dark metal, with a blind here and there. share is how much of the
  // pixel it covers, room the place that decides whether there is light.
  void glassAt(float share, vec2 cell, vec2 room, float up, vec3 color, float busy, float calm) {
    float seed = vSkin.w * 700.;
    vec4 luck = hash4(cell + vec2(seed, seed * 1.7));
    float cloth = step(1. - luck.x * .9, up) * step(luck.y, calm > .5 ? .07 : .6);
    albedo = mix(albedo, mix(color * mix(.6 + .8 * luck.w, .92 + .12 * luck.w, calm), vec3(.34, .33, .30), cloth * .8), share);
    metal = mix(metal, 1. - cloth * .8, share);
    finish = mix(finish, .12, share);
    mirror = mix(mirror, mix(.5 + .9 * luck.z, .92 + .14 * luck.z, calm), share);
    relief = normalize(mix(relief, normalize(vFacing + vec3((luck.x - .5) * .08, .14 + .0022 * vHome.y + (luck.y - .5) * .06, 0.) * mix(1., .22, calm) + vec3(0., .12 * calm, 0.)), share));
    vec4 life = hash4(room * 1.31 + vec2(seed * 2.3, seed * .9));
    float on = step(life.x, uLit * busy);
    // Not every window of a lit floor is.
    on *= step(.18, luck.z);
    glow += share * on * lampColor(life.y) * (.08 + 1.3 * life.z * life.z * (.25 + .75 * luck.w)) * uLamps * (.55 + .45 * clamp(up, 0., 1.));
  }

  // Rows of windows from the top of the wall down.
  void windows(vec2 p, vec2 size, int kind) {
    vec2 grid = vSkin.yz;
    float edge = kind == GLASS ? .1 : .8, top = kind == GLASS ? .9 : 1.5;
    vec2 count = vec2(max(1., floor((size.x - 2. * edge) / grid.x)), floor((size.y - top) / grid.y));
    // The bays are stretched a little to fill the wall.
    grid.x = (size.x - 2. * edge) / count.x;
    vec2 from = vec2(p.x - edge, size.y - top - p.y);
    vec2 cell = floor(from / grid);
    vec2 q = vec2(from.x - cell.x * grid.x, (cell.y + 1.) * grid.y - from.y);
    if (size.x < 1.5 || cell.x < 0. || cell.x >= count.x || cell.y < 0. || cell.y >= count.y) return;
    vec2 office = vec2(floor(cell.x / (3. + floor(vSkin.w * 4.))), cell.y);
    bool isOpen = hash(vec2(cell.y, vSkin.w * 333.)) > .4;
    if (kind == BRICK) {
      vec4 hole = vec4(grid.x * .29, grid.y * .22, grid.x * .71, grid.y * .82);
      albedo *= 1. + .35 * inside(q, vec4(hole.x - .1, hole.y - .22, hole.z + .1, hole.y));
      albedo *= 1. - .25 * inside(q.y, hole.w, hole.w + .15) * inside(q.x, hole.x, hole.z);
      glassAt(inside(q, hole), cell, cell, (q.y - hole.y) / (hole.w - hole.y), vec3(.10, .115, .13), .62, 0.);
    } else if (kind == PIERS || kind == DECO) {
      // Windows and dark plates between them make upright bands.
      float wide = kind == DECO ? .30 : .26;
      float band = inside(q.x, grid.x * wide, grid.x * (1. - wide * .6));
      float pair = kind == DECO ? 1. - .8 * inside(q.x, grid.x * (.5 + wide * .2) - .07, grid.x * (.5 + wide * .2) + .07) : 1.;
      albedo = mix(albedo, vTone * .20, band);
      sunlit *= 1. - .35 * band;
      shade *= 1. - .25 * band;
      // The edge of each pier throws a thin shadow.
      albedo *= 1. - .22 * inside(q.x, grid.x * wide - .18, grid.x * wide);
      float pane = kind == DECO ? floor((q.x / grid.x - wide) / (.5 - wide * .8)) : 0.;
      float glass = band * pair * inside(q.y, grid.y * .30, grid.y * .88);
      glassAt(glass, cell * vec2(2., 1.) + vec2(pane, 0.), isOpen ? office : cell * vec2(2., 1.) + vec2(pane, 0.), q.y / grid.y, vec3(.09, .105, .12), .52, 0.);
    } else if (kind == RIBBON) {
      float ribbon = inside(q.y, grid.y * .34, grid.y * .86);
      albedo *= 1. - .3 * inside(q.y, grid.y * .24, grid.y * .34);
      float bar = 1. - inside(mod(q.x, grid.x * .5), 0., .1) * .7;
      glassAt(ribbon * bar, vec2(floor(from.x / grid.x * 2.), cell.y), isOpen ? office : cell, (q.y / grid.y - .34) / .5, vec3(.10, .12, .135), .5, 0.);
    } else {
      // Glass from floor to floor, darker where the floors are.
      float plate = inside(q.y, 0., grid.y * .26);
      float bar = max(inside(q.x, 0., .1), .7 * inside(q.x, grid.x * .5, grid.x * .5 + .08));
      vec3 color = vTone * .85;
      glassAt(1., cell, isOpen ? office : cell, q.y / grid.y - .2, color, .48, 1.);
      glow *= 1. - plate;
      albedo *= 1. - .35 * plate;
      albedo = mix(albedo, vec3(.10, .105, .11), bar * .7);
      metal *= 1. - bar * .6;
    }
  }

  // One of the eight triangles of One World Trade Center. size.x is half its width, and below 0 if it stands on its tip.
  void facet(vec2 p, vec2 size) {
    float wide = abs(size.x) * (size.x > 0. ? 1. - p.y / size.y : p.y / size.y);
    vec2 cell = floor(p / vSkin.yz), q = p - cell * vSkin.yz;
    vec4 luck = hash4(cell + vSkin.w * 500.);
    float high = vHome.y / 120.;
    albedo = vTone * (.80 + .14 * luck.x) * (.72 + .55 * smoothstep(.2, .8, noise(vec2(p.x * .09 + vSkin.w * 60., p.y * .035)) * .65 + noise(vec2(p.x * .2, p.y * .11) + 9.) * .35));
    metal = 1.;
    finish = .10;
    // Each pane is set a little differently. Higher up the glass shows more of the sky.
    relief = normalize(vFacing + vec3((luck.y - .5) * .014, .20 + .16 * high + (luck.z - .5) * .012, 0.));
    albedo *= 1. - .34 * inside(q.y, 0., .28) - .10 * inside(q.x, 0., .09);
    // Floors with machines instead of rooms.
    float machines = inside(p.y, 99., 104.5) + inside(p.y, 48., 50.4);
    albedo *= 1. - .35 * machines;
    float line = 1. - smoothstep(.12, .30 + pixel, wide - abs(p.x));
    albedo = mix(albedo, vec3(.62, .66, .70), line * .8);
    finish = mix(finish, .35, line);
    vec2 room = vec2(floor(cell.x / 5. + hash(vec2(cell.y, 5.)) * 4.), cell.y);
    vec4 life = hash4(room + vSkin.w * 300.);
    float busy = .18 + .5 * step(.62, hash(vec2(floor(cell.y / 3.), vSkin.w * 90.)));
    float on = step(life.x, uLit * busy) * inside(q.y, .28, vSkin.z) * (1. - machines) * (1. - line);
    glow += on * mix(vec3(1., .80, .54), vec3(.80, .92, 1.), step(.45, life.y)) * (.08 + .75 * life.z * luck.w) * uLamps;
    glow += line * vec3(.55, .70, 1.) * .05 * uLamps;
  }

  // An arch of the Chrysler Building: steel in rays, with pointed windows along its edge. size is half width and height.
  void crown(vec2 p, vec2 size) {
    vec2 q = p / size;
    float away = p.y > 0. ? length(q) : abs(q.x);
    float turn = p.y > 0. ? atan(q.y, q.x) / 3.14159 : q.x > 0. ? 0. : 1.;
    float soft = pixel / min(size.x, size.y);
    albedo = vTone;
    metal = 1.;
    finish = .36;
    sunlit = .55;
    float rays = cos(turn * 3.14159 * 2. * vSkin.y * 2.);
    relief = normalize(vFacing + vec3(rays * .10, .14 + .05 * sin(away * 40.), 0.));
    // The seam along the edge of each arch.
    albedo *= 1. - .45 * smoothstep(.93 - soft, .94 + soft, away) * (1. - smoothstep(.965, .975 + soft, away));
    float at = turn * vSkin.y, beside = abs(fract(at) - .5);
    float up = (away - .60) / .31;
    float window = smoothstep(-soft * 3., soft * 3., .40 * (1. - up) - beside) * smoothstep(-soft * 2., soft * 2., up) * step(0., p.y);
    albedo = mix(albedo, vec3(.07, .08, .09), window);
    finish = mix(finish, .15, window);
    glow += window * vec3(1., .90, .70) * 2.1 * uLamps * smoothstep(.1, .5, uLamps);
  }

  // Shops and doors along the quay, with signs and here and there an awning. y is the height above the pavement.
  void shops(float x, float y, float width) {
    float wide = width / max(1., floor(width / 4.2)), shop = floor(x / wide), q = x - shop * wide;
    vec4 luck = hash4(vec2(shop + 5., vSkin.w * 610.));
    vec3 paint_ = mix(vec3(.10, .095, .09), luck.x < .3 ? vec3(.16, .05, .04) : luck.x < .6 ? vec3(.05, .09, .07) : vTone * .7, .8);
    albedo = paint_;
    metal = 0.;
    glow = vec3(0.);
    relief = normalize(vFacing);
    float glass = inside(vec2(q, y), vec4(.35, .5, wide - .35, 2.1)) * (1. - inside(mod(q, 1.3), 0., .12));
    albedo = mix(albedo, vec3(.07, .08, .09), glass);
    finish = mix(.8, .2, glass);
    glow += glass * lampColor(luck.y) * uLamps * (.12 + .7 * luck.z * luck.z) * (.5 + .9 * noise(vec2(x * 2.3, y * 1.4)));
    float awning = inside(vec2(q, y), vec4(.2, 2.05, wide - .2, 2.7)) * step(.55, luck.w);
    albedo = mix(albedo, paint_ * 2.2 + .04, awning);
    albedo = mix(albedo, vTone * 1.1, inside(y, 2.95, 3.25));
  }

  // A tree, drawn on a flat panel: its crown is made of tufts that are lit from above.
  void tree(vec2 p, vec2 size) {
    float seed = vSkin.w * 90.;
    vec2 q = vec2(p.x / size.x, (p.y / size.y - .60) / .40);
    float tufts = noise(p * 1.5 + seed) * .6 + noise(p * 3.7 + seed) * .4;
    float crown_ = 1.02 - length(q) + (tufts - .5) * 1.1;
    float trunk = inside(p.x + .12 * sin(p.y * 2. + seed), -.11, .11) * step(p.y, size.y * .6);
    bool isLeaf = crown_ > .22 + .25 * step(.7, noise(p * 2.6 + seed + 40.));
    if (!isLeaf && trunk < .5) discard;
    float light = smoothstep(.25, .8, noise(p * 2.9 + seed + vec2(.12, -.2)));
    albedo = isLeaf ? vTone * (.35 + .9 * light) * (.7 + .4 * q.y) : vec3(.07, .06, .05);
    relief = normalize(vec3(q.x * .7 + (tufts - .5), .5 + q.y * .5, .8));
    mirror = .2;
    finish = 1.;
  }

  void quay(vec2 p) {
    vec2 grid = vSkin.yz;
    float row = floor(p.y / grid.y);
    vec2 stone = vec2(floor(p.x / grid.x + .5 * mod(row, 2.)), row);
    vec2 q = vec2(p.x + .5 * mod(row, 2.) * grid.x - stone.x * grid.x, p.y - row * grid.y);
    albedo = vTone * photo(uConcrete, p, 5.) / CONCRETES * (.75 + .5 * hash(stone));
    albedo *= 1. - .5 * max(inside(q.x, 0., .09), inside(q.y, 0., .09));
    vec2 slope = (photo(uConcreteRelief, p, 5.).xy * 2. - 1.);
    relief = normalize(vFacing + vec3(slope, 0.));
    // The tide leaves it wet, dark and green.
    float wet = 1. - smoothstep(.55, 1.5, vHome.y + .5 * (noise(vec2(p.x * .35, 2.)) - .5) + .3 * (noise(vec2(p.x * 1.7, 7.)) - .5));
    albedo *= mix(vec3(1.), vec3(.20, .23, .17), wet);
    finish = mix(.9, .25, wet);
    albedo *= 1. - .35 * smoothstep(.5, .9, noise(vec2(p.x * .8, p.y * .12)));
  }
`;

export const PAINT = /* glsl */`
  vec2 p = vSpot.xy, size = vSpot.zw;
  int kind = int(vSkin.x + .5);
  placeX = dFdx(p);
  placeY = dFdy(p);
  pixel = max(length(vec2(placeX.x, placeY.x)), length(vec2(placeX.y, placeY.y))) + 1e-4;
  bool isLevel = vFacing.y > .9 * length(vFacing);
  relief = normalize(vFacing);
  albedo = vTone;
  finish = .88;
  if (kind == FACET) facet(p, size);
  else if (kind == CROWN) crown(p, size);
  else if (kind == QUAY) quay(p);
  else if (kind == TREE) tree(p, size);
  else if (kind == BULB) glow = vTone * 3.2 * uLamps;
  else if (kind == STEEL || kind == MAST) {
    metal = 1.;
    finish = .36;
    relief = normalize(vFacing + vec3(0., .12, 0.));
    // Struts, and dark between them.
    if (kind == MAST) albedo *= 1. - .45 * step(.5, fract(p.x / size.x * 8.)) - .3 * inside(mod(p.y, 1.1), 0., .2);
  } else {
    float dirt = clamp(pow(stains(p), 1.6), .6, 1.4);
    float streaks = noise(vec2(p.x * 1.1 + vSkin.w * 90., p.y * .06));
    albedo *= dirt * (1. - .22 * streaks);
    if (!isLevel) windows(p, size, kind);
    // Only the first row stands at the quay.
    if (kind != PLAIN && !isLevel && vAir.x < .05 && vHome.y < ${glsl(PAVEMENT + 3.25)}) shops(p.x, vHome.y - ${glsl(PAVEMENT)}, size.x);
  }

  // Shops and lamps light the lowest storeys along the quay, and floodlight the top of the landmarks.
  float beside = (fract(vHome.x / ${LAMP_GAP}. + .5) - .5) * ${LAMP_GAP}., lamps = exp(-beside * beside / 13.);
  float low = vHome.z > ${glsl(ROW_BACK)} ? exp(-max(vHome.y - ${glsl(PAVEMENT - 0.05)}, 0.) / 2.2) : 0.;
  glow += vTone * LAMP * uLamps * low * (.05 + .55 * lamps) * (kind == QUAY ? .12 : 1.);
  // Below the lamps of a landmark, where flood is negative, only a little light comes down.
  float flood = vAir.y > 0. ? vAir.y * (.3 + 1.3 * exp(-p.y / 3.2)) * (kind == CROWN ? .5 : 1.) : -vAir.y * exp((p.y - size.y) / 5.);
  glow += albedo * vec3(1., .92, .80) * flood * uLamps * (1. - .93 * uFar);

  // The air in between hides contrast, and in a match almost all of it.
  float veil = mix(vAir.x, .82 + .18 * vAir.x, uFar);
  albedo *= 1. - veil;
  glow = glow * (1. - veil * .85) * (1. - .5 * uFar) + uAir * veil * (1. - uFar * uFarShade);
`;
