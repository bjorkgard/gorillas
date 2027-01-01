// How the boxes of a building are painted, in GLSL. Everything is drawn from the place of a point in its building, so
// that cells join without seams and take their part of a window or cornice along when they go.

import { HEIGHT, WIDTH } from '../../sim.ts';
import { DEPTH } from '../city.ts';

export const LOTS = 16; // no more buildings fit into the width of the city
export const TOP = 2.4; // metres of wall above the last storey

export const VARYINGS = /* glsl */`
  flat varying int vIndex;
`;
export const ATTRIBUTES = /* glsl */`
  attribute float building;
`;
export const VERTEX = /* glsl */`
  vIndex = int(building);
`;

export const HELPERS = /* glsl */`
  uniform sampler2D uBrick, uBrickRelief, uBrickFinish, uConcrete, uConcreteRelief, uConcreteFinish;
  uniform sampler2D uPlaster, uPlasterRelief, uPlasterFinish, uHarm;
  // Of each building: x, width, height and a random number; bay, storey, ground floor and margin; width, height and sill of
  // a window, and the kind.
  uniform vec4 uLots[${LOTS}], uGrids[${LOTS}], uPanes[${LOTS}];
  uniform vec3 uWalls[${LOTS}], uTrims[${LOTS}];
  #define LOT uLots[vIndex]
  #define GRID uGrids[vIndex]
  #define PANE uPanes[vIndex]
  #define WALL uWalls[vIndex]
  #define TRIM uTrims[vIndex]
  uniform vec3 uSun;
  uniform float uLit, uLamps;

  #define BRICK 0.
  #define PIERS 1.
  #define RIBBON 2.
  #define GLASS 3.
  #define LOFT 4.
  #define PLAIN 5.

  const float RECESS = .35;
  // Averages of the photos, which are divided by them so that only their pattern is left.
  const vec3 BRICKS = vec3(.147, .087, .072), CONCRETES = vec3(.266, .235, .162), PLASTERS = vec3(.407, .366, .352);

  // Plaster stands for stains on every material: at this size its spots are metres wide.
  float stains(vec2 p) {
    float seed = LOT.w * 190.;
    return photo(uPlaster, p + seed, 37.).g / PLASTERS.g * photo(uPlaster, p.yx + seed, 83.).g / PLASTERS.g;
  }

  void bend(vec3 normals, float strength) {
    vec2 slope = (normals.xy * 2. - 1.) * strength;
    vec3 side = abs(vFacing.x) > .5 ? vec3(0., 0., 1.) : vec3(1., 0., 0.);
    vec3 up = abs(vFacing.y) > .5 ? vec3(0., 0., -1.) : vec3(0., 1., 0.);
    relief = normalize(relief + side * slope.x + up * slope.y);
  }
  void brick(vec2 p, vec3 color) {
    albedo = color * mix(vec3(1.), photo(uBrick, p, 2.4, LEVEL) / BRICKS, .8);
    finish = photo(uBrickFinish, p, 2.4, LEVEL).g * .5 + .5;
    bend(photo(uBrickRelief, p, 2.4, LEVEL), .7);
  }
  void concrete(vec2 p, vec3 color) {
    albedo = color * photo(uConcrete, p, 6.) / CONCRETES;
    finish = photo(uConcreteFinish, p, 6.).g;
    bend(photo(uConcreteRelief, p, 6.), .8);
  }
  void plaster(vec2 p, vec3 color) {
    albedo = color * photo(uPlaster, p, 4.) / PLASTERS;
    finish = photo(uPlasterFinish, p, 4.).g;
    bend(photo(uPlasterRelief, p, 4.), .5);
  }

  // Rain and soot: streaks from the top, blotches, and dirt that grows towards the street.
  void age(vec2 p, float below) {
    float seed = LOT.w * 90.;
    float streaks = smoothstep(.42, .85, noise(vec2(p.x * 1.7 + seed, p.y * .05)) * .6 + noise(vec2(p.x * .45 + seed, p.y * .03 + 5.)) * .4);
    albedo *= 1. - .42 * streaks * (.3 + .7 * exp(-below / 16.));
    albedo *= clamp(pow(stains(p), 2.2), .55, 1.45);
    albedo *= mix(vec3(.58, .56, .55), vec3(1.), smoothstep(-2., 17., p.y + 7. * (noise(vec2(p.x * .3 + seed, 3.)) - .5)));
  }

  // A band that stands out: pale, with a lit upper edge and its shadow on the wall below.
  void ledge(vec2 p, float top, float high, float out_, vec2 slant) {
    float band = inside(p.y, top - high, top);
    albedo = mix(albedo, TRIM * (.86 + .28 * noise(p * vec2(.7, 2.))), band);
    metal *= 1. - band;
    albedo *= 1. + .25 * inside(p.y, top - .16, top);
    float below = top - high - p.y;
    sunlit *= 1. - .92 * inside(below, 0., out_ * slant.y);
    shade *= 1. - .35 * step(0., below) * exp(-max(below, 0.) / (out_ * 1.2));
  }

  // Light of a room: warm lamps, or the cold ones of offices.
  vec3 lampColor(float turn) {
    return turn < .55 ? vec3(1., .56, .22) : turn < .8 ? vec3(1., .76, .48) : vec3(.78, .92, 1.);
  }

  // One window, with p from its lower left corner. Sets all that paint() sets, also where the
  // edge of the wall hides the glass, which lies deeper.
  void window(vec2 p, vec2 size, vec2 slant, vec4 luck, float turn, float kind) {
    vec2 deeper = (vPlace - cameraPosition).xy / (cameraPosition.z - vPlace.z) * RECESS;
    vec2 q = p + deeper;
    float seen = inside(q, vec4(0., 0., size));
    vec3 jamb = albedo * .8;
    // The edge of the wall throws its shadow into the opening.
    float sun = inside(q + slant * RECESS, vec4(0., 0., size));
    // Bars: an edge all around, and what divides the glass.
    float bars = 1. - inside(q, vec4(.08, .08, size - .08));
    float wide = kind == LOFT ? .8 : kind == RIBBON ? 1.5 : kind == GLASS ? 9. : size.x * (kind == PLAIN ? .5 : 1.);
    float across = mod(q.x + .035, size.x / max(1., floor(size.x / wide + .5)));
    bars = max(bars, inside(across, 0., .07));
    if (kind == BRICK || kind == PLAIN || kind == PIERS) bars = max(bars, inside(q.y, size.y * .5 - .05, size.y * .5 + .05));
    if (kind == LOFT) bars = max(bars, inside(mod(q.y + .03, size.y / 3.), 0., .06));
    vec2 pane = vec2(floor(q.x / wide), kind == LOFT ? 0. : floor(q.y / size.y * 2.));
    vec4 tilt = hash4(pane + luck.xy * 900.);

    float drop = luck.x < .35 ? 0. : luck.x < .8 ? luck.y * .65 : luck.y;
    float blind = inside(q.y, size.y * (1. - drop), size.y);
    float curtain = kind == BRICK || kind == PLAIN ? step(luck.z, .4) * (1. - inside(q.x, size.x * .22, size.x * .78)) : 0.;
    float cloth = max(blind, curtain * .85) * (kind == GLASS ? .5 : 1.);

    // Glass reflects like a dark metal; cloth behind it is lit through it.
    vec3 glassColor = kind == GLASS ? TRIM : vec3(.13, .15, .17) * (.7 + .6 * luck.w);
    vec3 clothColor = mix(vec3(.40, .37, .32), vec3(.30, .32, .33), luck.w);
    albedo = mix(jamb, mix(glassColor, clothColor * .8, cloth), seen);
    metal = seen * (1. - cloth * .8);
    finish = mix(.9, .07 + .1 * tilt.w, seen);
    relief = normalize(mix(vFacing, vec3((tilt.x - .5) * .07, .03 + vPlace.y * .0013 + (tilt.y - .5) * .05, 1.), seen));
    sunlit = mix(.25, sun, seen);
    shade = mix(.55, .6 + .4 * smoothstep(0., .5, size.y - q.y), seen);
    mirror = .55 + .9 * tilt.z;

    vec3 barColor = kind == GLASS || kind == RIBBON ? vec3(.10, .105, .11) : luck.z > .5 || kind == LOFT ? vec3(.055, .06, .06) : vec3(.42, .41, .38);
    albedo = mix(albedo, barColor, bars * seen);
    metal *= 1. - bars * seen;

    // At night rooms are brighter at the ceiling, and cloth glows evenly.
    float on = step(turn, uLit);
    vec2 inRoom = clamp(q / size, 0., 1.);
    float room = .45 + .55 * smoothstep(.1, 1., inRoom.y) - .25 * step(inRoom.y, .15 + .25 * tilt.x) * step(.6, tilt.y);
    float power = (.14 + 1.9 * luck.y * luck.y * luck.y) * mix(room, .62, cloth);
    glow = lampColor(luck.w) * (on * power + (1. - on) * .006) * uLamps * seen * (1. - bars * .9);
  }

  // Shops: wide glass between piers, a sign above it, here and there an awning.
  void groundFloor(vec2 p, vec2 slant) {
    float high = GRID.z;
    float count = max(2., floor(LOT.y / 7. + .5));
    float wide = LOT.y / count;
    float shop = floor(p.x / wide);
    vec4 luck = hash4(vec2(shop + 3., LOT.w * 800.));
    float x = p.x - shop * wide;
    vec4 glass = vec4(.7, .45, wide - .7, high - 1.7);
    albedo = mix(TRIM, vec3(.16, .155, .15), step(.5, luck.y) * .8) * (.75 + .3 * noise(p * 1.3));
    finish = .7;
    float sign_ = inside(p.y, high - 1.5, high - .55) * inside(x, .5, wide - .5);
    vec3 paintColor = luck.x < .25 ? vec3(.20, .05, .045) : luck.x < .5 ? vec3(.045, .10, .075) : luck.x < .75 ? vec3(.05, .065, .11) : vec3(.26, .22, .14);
    albedo = mix(albedo, paintColor, sign_);
    glow = lampColor(luck.z) * sign_ * .25 * uLamps * step(.4, luck.w);
    if (inside(vec2(x, p.y), glass) > .5) {
      window(vec2(x, p.y) - glass.xy, glass.zw - glass.xy, slant, vec4(.1, .45 + .5 * luck.y, .9, luck.z), .02, RIBBON);
      glow *= .8 + 1.2 * noise(vec2(x * 1.4, p.y * .9) + luck.xy * 60.);
    }
    if (luck.w > .55) {
      float cloth = inside(p.y, high - 2.6, high - 1.5) * inside(x, .5, wide - .5);
      albedo = mix(albedo, mix(paintColor, vec3(.5, .48, .43), step(.5, fract(x * .7)) * step(.8, luck.w)) * 1.2, cloth);
      metal *= 1. - cloth;
      relief = normalize(mix(relief, vec3(0., .7, .7), cloth));
      glow *= 1. - cloth;
      float under = high - 2.6 - p.y;
      sunlit *= 1. - step(0., under) * step(under, 1.1 * slant.y);
    }
  }

  // A fire escape: a platform with a rail at each storey, and a stair to the next one. Returns how much of it is there.
  float irons(vec2 p, float left) {
    float storey = (p.y - GRID.z) / GRID.y, x = p.x - left, wide = GRID.x * 1.5;
    if (storey < .15 || p.y > LOT.z - 2.6 || x < 0. || x > wide) return 0.;
    float y = fract(storey) * GRID.y, up = fract(storey - .16);
    float way = mod(floor(storey - .16), 2.) < .5 ? up : 1. - up;
    float stair = inside(x - mix(.7, wide - .7, way), -.16, .16);
    float rail = inside(y, .68, 1.6) * .3 + inside(y, 1.55, 1.64) * .7;
    return max(inside(y, .5, .68), max(stair * .8, rail));
  }

  // What surrounds a window in its bay, with q from the lower left corner of the bay. pane is the window's place there.
  void bayWall(vec2 q, vec4 pane, vec2 slant, vec4 luck) {
    float kind = PANE.w;
    if (kind == PIERS) {
      // Between the piers the wall stands back, with a dark plate under each window.
      float column = inside(q.x, pane.x, pane.z);
      float back = column * (1. - inside(q.y, pane.y, pane.w));
      albedo = mix(albedo, TRIM * .32 * (.8 + .4 * luck.x), back);
      sunlit *= mix(1., inside(q.x + slant.x * .4, pane.x, pane.z), back);
      shade *= mix(1., .7, back);
      albedo *= 1. + .12 * (1. - column) * inside(q.x, pane.z, pane.z + .2);
    } else if (kind == RIBBON) {
      albedo *= 1. - .45 * inside(q.y, 0., .1) - .3 * inside(q.x, 0., .08);
    } else if (kind == GLASS) {
      // Plates of glass hide the floors.
      albedo = TRIM * (.55 + .2 * luck.x);
      metal = .9;
      finish = .22;
      relief = normalize(vec3((luck.x - .5) * .02, .02 + vPlace.y * .0013 + (luck.y - .5) * .02, 1.));
      albedo *= 1. - .6 * inside(q.y, 0., .12);
    } else {
      // Dirt runs down from both ends of each sill.
      float under = pane.y - q.y;
      float ends = exp(-abs(abs(q.x - GRID.x * .5) - PANE.x * .5) * 4.);
      albedo *= 1. - .3 * step(0., under) * ends * (.4 + .6 * luck.z);
      float sill = inside(q, vec4(pane.x - .15, pane.y - .22, pane.z + .15, pane.y));
      float lintel = inside(q, vec4(pane.x - .2, pane.w, pane.z + .2, pane.w + .32)) * (kind == PLAIN ? 0. : 1.);
      albedo = mix(albedo, TRIM * .95, max(sill, lintel));
      sunlit *= 1. - .85 * inside(q, vec4(pane.x - .15, pane.y - .22 - .22 * slant.y, pane.z + .15, pane.y - .22));
    }
  }

  // The window of a bay, blended with the wall around it.
  void bayWindow(vec2 q, vec4 pane, vec2 bay, vec2 slant, vec4 luck) {
    float kind = PANE.w, part = inside(q, pane);
    vec3 wallColor = albedo, wallRelief = relief;
    vec4 wallRest = vec4(finish, metal, sunlit, shade);
    // Offices light whole stretches of a floor, homes one room at a time.
    bool isOffice = kind == RIBBON || kind == GLASS || kind == PIERS;
    vec2 room = isOffice && hash(vec2(bay.y, LOT.w * 333.)) > .35 ? vec2(floor(bay.x / 4.), bay.y) : bay;
    window(q - pane.xy, PANE.xy, slant, luck, hash(room * 1.7 + LOT.w * vec2(510., 270.)), kind);
    albedo = mix(wallColor, albedo, part);
    relief = mix(wallRelief, relief, part);
    glow *= part;
    vec4 rest = mix(wallRest, vec4(finish, metal, sunlit, shade), part);
    finish = rest.x; metal = rest.y; sunlit = rest.z; shade = rest.w;
  }

  // Hangs in some windows, with a from its lower left corner.
  void airConditioner(vec2 a) {
    float machine = inside(a, vec4(0., 0., .8, .5));
    albedo = mix(albedo, vec3(.24, .235, .22) * (.75 + .5 * step(.5, fract(a.y * 8.))), machine);
    metal *= 1. - machine;
    finish = mix(finish, .7, machine);
    sunlit = mix(sunlit, 1., machine);
    glow *= 1. - .8 * machine;
  }

  // A narrow yard that reaches from the roof to the shops, so that the rooms behind get light.
  void yard(vec2 p, float from, vec2 slant) {
    float to = from + GRID.x + .4;
    float part = inside(p.x, from, to);
    sunlit *= mix(1., inside(p.x + slant.x * 5., from, to), part);
    shade *= mix(1., .55, part);
    albedo *= mix(1., .8, part);
  }

  void fireEscape(vec2 p, float left, vec2 slant) {
    float iron = irons(p, left);
    sunlit *= 1. - .7 * irons(p + slant * .9, left);
    albedo = mix(albedo, vec3(.035, .03, .028), iron);
    metal *= 1. - iron;
    glow *= 1. - iron;
    shade *= 1. - .3 * iron;
  }

  // Cornices, and bands above the shops and below the last storey.
  void ledges(vec2 p, float storeys, vec2 slant) {
    float kind = PANE.w, high = LOT.z;
    if (kind == BRICK || kind == PIERS || kind == LOFT) {
      ledge(p, GRID.z + .3, .5, .4, slant);
      ledge(p, GRID.z + GRID.y * (storeys - 1.) + .1, .4, .35, slant);
      ledge(p, high - .7, 1.1, .9, slant);
      // Blocks that carry the cornice.
      float blocks = inside(p.y, high - 2.5, high - 1.8) * step(.5, fract(p.x / 1.1));
      albedo = mix(albedo, TRIM * .8, blocks * .7);
      ledge(p, high, .28, .15, slant);
    } else {
      ledge(p, GRID.z + .1, .35, .3, slant);
      ledge(p, high, .5, .25, slant);
    }
  }

  void front(vec2 p) {
    float kind = PANE.w, width = LOT.y, high = LOT.z;
    vec2 slant = uSun.xy / max(uSun.z, .25);
    if (kind == BRICK || kind == LOFT) brick(p, WALL);
    else if (kind == RIBBON) concrete(p, WALL);
    else plaster(p, WALL);
    age(p, high - p.y);

    vec2 bays = vec2(floor((width - 2. * GRID.w) / GRID.x + .5), floor((high - GRID.z - ${TOP}) / GRID.y + .5));
    vec2 start = vec2(GRID.w, GRID.z);
    vec2 bay = floor((p - start) / GRID.xy);
    vec2 q = p - start - bay * GRID.xy;
    bool isHome = kind == BRICK || kind == PLAIN;
    if (p.y < GRID.z) {
      groundFloor(p, slant);
    } else if (bay.x >= 0. && bay.y >= 0. && bay.x < bays.x && bay.y < bays.y) {
      vec4 pane = vec4((GRID.x - PANE.x) * .5, PANE.z, (GRID.x + PANE.x) * .5, PANE.z + PANE.y);
      vec4 luck = hash4(bay + LOT.w * vec2(700., 900.));
      bayWall(q, pane, slant, luck);
      if (inside(q, pane) > .02) {
        bayWindow(q, pane, bay, slant, luck);
        if (isHome && luck.z > .9) airConditioner(q - vec2(GRID.x * .5 - .4, pane.y - .05));
      }
    }
    if (isHome && width > 25. && p.y > GRID.z) yard(p, start.x + floor(bays.x * .5) * GRID.x - .2, slant);
    if (kind == BRICK) fireEscape(p, start.x + GRID.x * .75, slant);
    ledges(p, bays.y, slant);

    // Where two houses meet.
    shade *= .55 + .45 * smoothstep(0., .5, min(p.x, width - p.x));
    albedo *= .7 + .3 * smoothstep(0., .3, min(p.x, width - p.x));
    glow += albedo * (1. - metal) * LAMP * uLamps * .55 * exp(-p.y / 7.) * (.1 + .9 * lampsAt(vPlace.x));
  }

  // The bare wall of a neighbour that is gone: another brick, few windows, old outlines.
  void side(vec2 p, float below) {
    float kind = PANE.w;
    if (kind == RIBBON || kind == GLASS) concrete(p, vec3(.24, .235, .22));
    else brick(p, mix(WALL, vec3(.24, .17, .13), .6));
    age(p, below);
    float old = LOT.z * (.35 + .4 * LOT.w);
    albedo *= 1. + .22 * inside(p, vec4(-1., 0., 15., old)) - .25 * inside(p.y, old, old + .35) * inside(p.x, 0., 15.);
    vec2 cell = vec2(floor(p.x / 6.5), floor((p.y - GRID.z) / GRID.y));
    vec2 q = vec2(p.x - cell.x * 6.5, p.y - GRID.z - cell.y * GRID.y);
    vec4 luck = hash4(cell + LOT.w * vec2(210., 830.));
    if (cell.y >= 0. && below > 4. && luck.x > .45) {
      float opening = inside(q, vec4(2.6, 1., 3.9, 2.7));
      albedo = mix(albedo, vec3(.05, .055, .06), opening);
      finish = mix(finish, .2, opening);
      glow = lampColor(luck.y) * opening * step(luck.z, uLit) * .8 * uLamps;
      albedo = mix(albedo, TRIM * .8, inside(q, vec4(2.4, .8, 4.1, 1.)));
    }
    ledge(p, LOT.z, .35, .2, vec2(0., 1.));
  }

  // Tar and gravel inside a low wall, with patches, puddles that dried, and a hatch.
  void roof(vec2 p) {
    float width = LOT.y, edge = min(min(p.x, width - p.x), min(p.y, ${DEPTH}. - p.y));
    plaster(p, mix(vec3(.13, .125, .12), vec3(.27, .26, .245), step(.45, fract(LOT.w * 7.))));
    albedo *= .7 + .6 * rough(p * .5 + LOT.w * 50.);
    vec4 luck = hash4(floor(p / vec2(5., 4.)) + LOT.w * 400.);
    albedo *= 1. - .3 * step(.8, luck.x);
    albedo *= 1. - .25 * inside(mod(p.y, 2.), 0., .1);
    albedo = mix(albedo, TRIM * .95, step(edge, .6));
    shade *= step(edge, .6) > .5 ? 1. : .6 + .4 * smoothstep(.6, 2.2, edge);
    finish = .95;
  }

  // What a hole lays open: floors, torn walls and dust, and no light further in.
  void broken(vec2 p, float deep) {
    float isLevel = step(.5, abs(vFacing.y));
    vec2 q = isLevel > .5 ? vec2(p.x, deep) : vec2(deep, p.y);
    concrete(q, vec3(.25, .235, .215));
    float crumbs = rough(q * 1.9 + 7.);
    albedo *= .45 + 1.1 * crumbs;
    if (isLevel < .5) {
      float storey = mod(p.y - GRID.z, GRID.y);
      vec4 luck = hash4(vec2(floor(deep / 4.5), floor((p.y - GRID.z) / GRID.y)) + LOT.w * 77.);
      vec3 paper = mix(vec3(.24, .21, .17), luck.x < .4 ? vec3(.17, .10, .075) : vec3(.15, .17, .16), .7);
      albedo = mix(paper * (.6 + .7 * crumbs), albedo, max(inside(storey, 0., .5), 1. - smoothstep(.6, 1.6, deep + 2. * crumbs)));
      albedo *= 1. - .6 * inside(storey, .5, .8);
    }
    albedo *= vFacing.y > .5 ? 1.25 : 1.;
    finish = 1.;
    relief = normalize(relief + .5 * (vec3(noise(q * 3.), noise(q * 3. + 20.), noise(q * 3. + 40.)) - .5));
    float gone = smoothstep(0., 9., deep);
    shade *= mix(.85, .05, gone);
    sunlit *= 1. - gone;
  }

  // Around a hole the front is torn off, unevenly, and the rest is cracked and white with dust.
  void wound(vec2 p) {
    float harm = texture2D(uHarm, vPlace.xy / vec2(${WIDTH}., ${HEIGHT}.)).r;
    if (harm < .01) return;
    float crumbs = rough(p * 1.3 + LOT.w * 30.);
    float torn = smoothstep(.70, .76, harm + (crumbs - .5) * .75);
    vec3 dust = vec3(.36, .34, .31);
    albedo = mix(albedo, dust * (.6 + .6 * crumbs), smoothstep(.15, 1., harm) * .6);
    metal *= 1. - smoothstep(.1, .5, harm);
    finish = mix(finish, .95, smoothstep(.1, .5, harm));
    glow *= 1. - smoothstep(.15, .4, harm);
    float pits = rough(p * 2.3 + 90.);
    vec3 core = vec3(.23, .215, .195) * (.35 + 1.2 * pits) * mix(.25, 1., smoothstep(.36, .52, pits));
    float storey = mod(p.y - GRID.z, GRID.y);
    core = mix(core, vec3(.30, .285, .26), inside(storey, 0., .45) * .7);
    albedo = mix(albedo, core, torn);
    relief = normalize(mix(relief, vec3((noise(p * 2.) - .5) * 1.6, (noise(p * 2. + 33.) - .5) * 1.6, 1.), torn));
    shade *= 1. - .35 * torn;
    albedo *= 1. - .45 * smoothstep(.5, .8, noise(vec2(p.x * 1.3, p.y * .25) + 11.)) * smoothstep(.2, .7, harm) * (1. - torn);
  }
`;

export const PAINT = /* glsl */`
  vec2 p = vec2(vPlace.x - LOT.x, vPlace.y);
  float deep = -vPlace.z;
  bool isLevel = abs(vFacing.y) > .5, isFront = vFacing.z > .5;
  vec2 plane = isLevel ? vec2(p.x, deep) : isFront ? p : vec2(deep, p.y);
  placeX = dFdx(plane);
  placeY = dFdy(plane);
  pixel = max(length(vec2(placeX.x, placeY.x)), length(vec2(placeX.y, placeY.y))) + 1e-4;
  if (isFront) {
    front(p);
    wound(p);
  } else if (vFacing.y > .5 && p.y > LOT.z - .5) roof(plane);
  else if (!isLevel && (p.x < .5 || p.x > LOT.y - .5)) side(plane, LOT.z - p.y);
  else broken(p, deep);
`;
