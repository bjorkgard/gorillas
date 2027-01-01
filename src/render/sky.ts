import { BufferGeometry, Color, Float32BufferAttribute, Group, MathUtils, Points, PointsMaterial } from 'three';
import { WIDTH } from '../sim.ts';
import { Face } from './face.ts';
import { behind, type View } from './view.ts';

const STARS = 220;
const STARS_Z = -1100;
const FACES_Z = -1000;
const STAY_SHOCKED = 20; // metres between the stone and the edge of the face

// walls and light are multiplied with the colours of what they fall on.
type Part = 'top' | 'middle' | 'horizon' | 'haze' | 'clouds' | 'walls' | 'light' | 'sun';
interface Look { colors: Record<Part, Color>; stars: number; lit: number }

// along goes from left to right and height from low to high. risen is 0 behind the skyline and 1 in full view.
// All are shares from 0 to 1.
export interface Body { along: number; height: number; risen: number }

// edge is how clearly the gorillas are outlined.
export interface Sky extends Look { sun: Body; moon: Body; edge: number }

function look(stars: number, lit: number, colors: Record<Part, string>): Look {
  const entries = Object.entries(colors).map(([part, color]) => [part, new Color(color)]);
  return { stars, lit, colors: Object.fromEntries(entries) as Record<Part, Color> };
}

const NIGHT = look(1, 0.72, {
  top: '#050a28', middle: '#0d1548', horizon: '#3a2c78', haze: '#1d1e56', clouds: '#2a3270', walls: '#4a5590', light: '#cfd8ff', sun: '#ff9a2e',
});
const DAWN = look(0, 0.3, {
  top: '#7fb4ee', middle: '#f7a6c0', horizon: '#ffd3a3', haze: '#c58fae', clouds: '#fff0ea', walls: '#e6bcc4', light: '#ffe6d4', sun: '#ff9a2e',
});
const DAY = look(0, 0.16, {
  top: '#0a3fc4', middle: '#2463da', horizon: '#64a2f2', haze: '#6fa6ea', clouds: '#ffffff', walls: '#ffffff', light: '#fff4dc', sun: '#ffd84a',
});
const DUSK = look(0, 0.5, {
  top: '#3b1a78', middle: '#f0702a', horizon: '#b3202e', haze: '#7d2250', clouds: '#c0508a', walls: '#a8708c', light: '#ffd9b8', sun: '#ffd84a',
});

const at = (hours: number, minutes = 0) => hours * 60 + minutes;
const LOOKS: [number, Look][] = [
  [at(0), NIGHT], [at(5), NIGHT], [at(6, 45), DAWN], [at(7, 15), DAWN], [at(8, 45), DAY],
  [at(17, 15), DAY], [at(18, 45), DUSK], [at(19, 15), DUSK], [at(21), NIGHT], [at(24), NIGHT],
];

// From 0 to 1 between two moments.
const passed = (minute: number, from: number, to: number) => MathUtils.clamp((minute - from) / (to - from), 0, 1);

// Blends the values that are on screen, so that dark colours do not change faster than light ones.
export function blend(from: Color, to: Color, share: number): Color {
  return from.clone().convertLinearToSRGB().lerp(to.clone().convertLinearToSRGB(), share).convertSRGBToLinear();
}

// Moves from left to right between start and end. Comes up in 40 minutes well before, and goes down an hour after.
function bodyAt(minute: number, start: number, end: number): Body {
  const along = passed(minute, start, end);
  const risen = Math.min(passed(minute, start - 80, start - 40), 1 - passed(minute, end + 60, end + 100));
  return { along, height: Math.sin(Math.PI * along), risen };
}

// What the sky looks like at a minute of the day, from 0 to 1439.
export function skyAt(minute: number): Sky {
  const next = LOOKS.findIndex(([time]) => time > minute);
  const [[start, from], [end, to]] = [LOOKS[next - 1], LOOKS[next]];
  const share = passed(minute, start, end);
  const colors = { ...from.colors };
  for (const part of Object.keys(colors) as Part[]) colors[part] = blend(from.colors[part], to.colors[part], share);
  const night = minute < at(12) ? minute + at(24) : minute;
  return {
    colors,
    stars: MathUtils.lerp(from.stars, to.stars, share),
    lit: MathUtils.lerp(from.lit, to.lit, share),
    // Only in the dark: against a bright morning sky a pale edge would hide them.
    edge: Math.max(passed(minute, at(18), at(19)), 1 - passed(minute, at(5, 30), at(6))),
    // One comes up before the other goes down, so that one of them is always in full view.
    sun: bodyAt(minute, at(7), at(19)),
    moon: bodyAt(night, at(20, 40), at(24 + 5, 20)),
  };
}

// Where sun and moon move, in metres of the play plane as seen on screen. radius includes the rays.
export interface Arc { left: number; right: number; low: number; high: number; radius: number }

// Stars, sun and moon: further away than everything else.
export class Heavens extends Group {
  readonly #stars: Points<BufferGeometry, PointsMaterial>;
  readonly #sun = new Face('sun');
  readonly #moon = new Face('moon');

  constructor() {
    super();
    const places = Array.from({ length: STARS }, () => [Math.random() - 0.5, Math.random() - 0.5, 0]).flat();
    const geometry = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(places, 3));
    this.#stars = new Points(geometry, new PointsMaterial({ size: 2.5, sizeAttenuation: false, color: '#fff6d8', transparent: true }));
    this.#stars.frustumCulled = false;
    this.add(this.#stars, this.#sun, this.#moon);
  }

  // Returns the heights that a face in full view covers, for the clouds.
  place(sky: Sky, view: View, arc: Arc): { from: number; to: number } {
    this.#stars.visible = sky.stars > 0;
    this.#stars.material.opacity = sky.stars;
    behind(this.#stars, view, WIDTH / 2, view.middle, STARS_Z);
    const metres = this.#stars.scale.x;
    this.#stars.scale.set(view.width * metres, 2 * (view.middle - view.bottom) * metres, 1);

    this.#sun.paint(sky.colors.sun);
    let covered = { from: 0, to: 0 };
    for (const [face, { along, height, risen }] of [[this.#sun, sky.sun], [this.#moon, sky.moon]] as const) {
      face.visible = risen > 0;
      const full = MathUtils.lerp(arc.low, arc.high, height);
      face.seen.set(MathUtils.lerp(arc.left, arc.right, along), MathUtils.lerp(view.bottom - arc.radius, full, risen));
      behind(face, view, face.seen.x, face.seen.y, FACES_Z);
      face.scale.multiplyScalar(arc.radius);
      if (risen === 1) covered = { from: full - arc.radius, to: full + arc.radius };
    }
    return covered;
  }

  // The faces look shocked while a stone is near.
  watch(stone: { x: number; y: number } | null, radius: number): void {
    for (const face of [this.#sun, this.#moon]) {
      face.shocked = stone !== null && Math.hypot(stone.x - face.seen.x, stone.y - face.seen.y) < radius + STAY_SHOCKED;
    }
  }
}
