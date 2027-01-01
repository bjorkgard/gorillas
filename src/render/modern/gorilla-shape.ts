// The body of Modern's gorilla, sculpted, with what its fur needs to know at each place.
import { BufferAttribute, BufferGeometry, MathUtils } from 'three';
import { caps, clamp, ell, mix, rbox, sculpt, smax, smin } from './kit/sculpt.js';

// Where the arms turn, in metres from the feet.
export const SHOULDER = { x: 2.62, y: 7, z: -1.95 };

const ramp = (x: number, from: number, to: number) => MathUtils.smoothstep(x, from, to);

// Distances to the right half of the body with the arm held out level. That way arm and flank are apart and join only at
// the shoulder. Every number is a place or a size in metres.
function head(x: number, y: number, z: number): number {
  let d = ell(x, y - 8.5, z + 1.35, 1.14, 1.12, 1.3);
  d = smin(d, ell(x, y - 9.2, z + 1.65, 0.5, 0.66, 1.05), 0.45); // the crest
  d = smin(d, ell(x - 0.72, y - 7.9, z + 1.05, 0.62, 0.85, 0.75), 0.35); // the jaws' muscles
  d = smin(d, ell(x, y - 7.58, z + 0.45, 0.84, 0.64, 0.8), 0.3); // the muzzle
  d = smin(d, caps(x, y, z, [0, 8.6, -0.3], [0, 8.05, 0.02], 0.2, 0.26), 0.15);
  d = smin(d, caps(x, y, z, [0.1, 8.68, -0.16], [0.68, 8.66, -0.42], 0.22, 0.2), 0.3); // the brow
  d = smin(d, ell(x - 0.26, y - 7.93, z - 0.1, 0.3, 0.2, 0.24), 0.12); // a wide nose
  d = smax(d, -ell(x - 0.24, y - 7.82, z - 0.3, 0.17, 0.13, 0.17), 0.07); // a nostril
  d = smin(d, ell(x, y - 7.16, z + 0.2, 0.66, 0.3, 0.52), 0.12); // the lower lip and the chin
  d = smax(d, -caps(x, y, z, [0, 7.34, 0.4], [0.82, 7.2, -0.16], 0.05, 0.05), 0.06); // the mouth
  d = smax(d, -ell(x - 0.4, y - 8.4, z - 0.06, 0.25, 0.1, 0.34), 0.1); // an eye between its lids
  return smin(d, ell(x - 1.17, y - 8.45, z + 1.3, 0.15, 0.3, 0.24), 0.06);
}
function arm(x: number, y: number, z: number): number {
  const [u, v] = [x - SHOULDER.x, y - SHOULDER.y];
  let d = ell(u - 0.15, v, z - SHOULDER.z, 1.4, 1.14, 1.35);
  d = smin(d, caps(u, v, z, [0, -0.05, -1.95], [3, -0.08, -1.7], 1.08, 0.84), 0.4);
  d = smin(d, caps(u, v, z, [3, -0.08, -1.7], [5.6, -0.1, -0.45], 0.9, 0.58), 0.3);
  d = smin(d, ell(u - 3.9, v, z + 1.25, 1.35, 1.05, 0.95), 0.4);
  if (u < 5) return d;
  d = smin(d, rbox(u - 6, v + 0.1, z + 0.22, 0.5, 0.68, 0.36, 0.3), 0.3);
  for (const finger of [-0.57, -0.2, 0.17, 0.5]) {
    d = smin(d, caps(u, v, z, [6.25, finger - 0.05, -0.04], [6.68, finger - 0.05, -0.14], 0.2, 0.19), 0.06);
    d = smin(d, caps(u, v, z, [6.68, finger - 0.05, -0.14], [6.55, finger - 0.05, -0.8], 0.19, 0.16), 0.05);
  }
  return smin(d, caps(u, v, z, [5.8, -0.72, -0.27], [6.45, -0.92, -0.17], 0.19, 0.15), 0.08);
}
function leg(x: number, y: number, z: number): number {
  let d = caps(x, y, z, [1.1, 2.5, -2.7], [1.75, 1.95, -1.45], 1.2, 0.84);
  d = smin(d, caps(x, y, z, [1.75, 1.95, -1.45], [1.45, 0.55, -2], 0.8, 0.52), 0.4);
  d = smin(d, ell(x - 1.4, y - 0.3, z + 1.4, 0.54, 0.32, 1), 0.2);
  for (let toe = 0; toe < 4; toe++) d = smin(d, ell(x - 1.24 - toe * 0.24, y - 0.2, z + 0.45 + toe * 0.07, 0.15, 0.19, 0.3), 0.06);
  return smin(d, ell(x - 0.9, y - 0.22, z + 0.9, 0.18, 0.2, 0.4), 0.1);
}
function body(signed: number, y: number, z: number): number {
  const x = Math.abs(signed);
  // Places that are too far away to matter are left out.
  if (x > 4.6) return arm(x, y, z);
  let d = ell(x, y - 5.7, z + 2.25, 2.45, 2.1, 1.75);
  d = smin(d, ell(x, y - 3.75, z + 2.05, 2.3, 1.9, 1.85), 0.6);
  if (y < 4.8) d = smin(smin(d, ell(x, y - 2.3, z + 2.5, 1.85, 1.3, 1.5), 0.7), leg(x, y, z), 0.5);
  if (y > 4.5) {
    d = smin(d, ell(x, y - 7.1, z + 2.75, 2.5, 1.25, 1.45), 0.6);
    d = smin(d, ell(x - 0.95, y - 6.1, z + 1.1, 1.3, 0.95, 0.75), 0.5); // the chest
    d = smin(d, caps(x, y, z, [0, 8.2, -2.3], [2.3, 7.35, -2.2], 0.95, 0.85), 0.5); // from the head to the shoulders
    if (x > 0.5) d = smin(d, arm(x, y, z), 0.5);
  }
  if (y > 6) d = smin(smin(d, ell(x, y - 7.6, z + 1.9, 1.5, 1.3, 1.3), 0.6), head(x, y, z), 0.25);
  return d;
}

// The attribute `coat` is the share of the arm's turn that a place follows, the length of its fur in metres (0 is bare
// skin), how silver it is, and how much of the sky it sees.
export function createShape(): BufferGeometry {
  // Finer where there is more to see: head, hand and foot. They replace the coarse net there, but for a narrow seam.
  const fine = [
    { lo: [0, 6.95, -3.1], hi: [1.45, 10.1, 0.8], cell: 0.08 },
    { lo: [8, 5.7, -1.3], hi: [9.7, 8.2, 0.6], cell: 0.1 },
    { lo: [0.6, -0.3, -2.6], hi: [2.9, 0.85, 0.5], cell: 0.12 },
  ] as const;
  const coarse = { lo: [0, -0.3, -4.9], hi: [9.7, 10.2, 0.8], cell: 0.21 } as const;
  // Half a cell beyond the middle, so that the last points lie exactly in it and the halves meet there.
  const nets = [coarse, ...fine].map(({ lo: [x, y, z], hi, cell }) => sculpt(body, [x === 0 ? -cell / 2 : x, y, z], hi, cell));
  const count = nets.reduce((sum, { attributes }) => sum + attributes.position.count, 0);
  const [position, normal, coat] = [3, 3, 4].map((size) => new BufferAttribute(new Float32Array(2 * count * size), size));
  const index: number[] = [];
  let first = 0;
  for (const net of nets) {
    const { position: places, normal: normals } = net.attributes;
    for (let i = 0; i < places.count; i++) {
      const [x, y, z] = [places.getX(i), places.getY(i), places.getZ(i)];
      const [nx, ny, nz] = [normals.getX(i), normals.getY(i), normals.getZ(i)];
      const [u, v] = [x - SHOULDER.x, y - SHOULDER.y];
      const turn = ramp(u - 1.5 * Math.max(0, -v - 1.15), -1, 1.1);
      // Down from level.
      const [cos, sin] = [Math.cos(turn * Math.PI / 2), Math.sin(turn * Math.PI / 2)];
      const place = [SHOULDER.x + u * cos + v * sin, SHOULDER.y - u * sin + v * cos, z];
      const facing = [nx * cos + ny * sin, -nx * sin + ny * cos, nz];
      const openTo = (away: number) => clamp(body(x + nx * away, y + ny * away, z + nz * away) / away);
      const open = y > 7 && x < 1.5 ? openTo(0.5) * (0.25 + 0.75 * openTo(0.16)) : openTo(0.5);
      for (const [side, at] of [[1, first + i], [-1, first + i + count]]) {
        position.setXYZ(at, side * place[0], place[1], place[2]);
        normal.setXYZ(at, side * facing[0], facing[1], facing[2]);
        coat.setXYZW(at, turn, furLength(x, y, z), silver(x, y, z), open);
      }
    }
    const corners = net.index!.array;
    for (let i = 0; i < corners.length; i += 3) {
      const triangle = [corners[i], corners[i + 1], corners[i + 2]];
      if (net === nets[0] && fine.some(({ lo, hi }) => triangle.every((corner) =>
        [0, 1, 2].every((axis) => {
          const at = places.getComponent(corner, axis);
          return (lo[axis] === 0 || at > lo[axis] + 0.1) && at < hi[axis] - 0.1;
        })))) continue;
      const [a, b, c] = triangle.map((corner) => first + corner);
      index.push(a, b, c, a + count, c + count, b + count);
    }
    first += places.count;
  }
  return new BufferGeometry().setAttribute('position', position).setAttribute('normal', normal).setAttribute('coat', coat).setIndex(index);
}

function furLength(x: number, y: number, z: number): number {
  const face = ell(x, y - 7.98, z - 0.1, 1.02, 1.08, 0.72);
  const ear = ell(x - 1.25, y - 8.45, z + 1.25, 0.2, 0.3, 0.26);
  // Without a clear edge.
  const chest = ell(x, y - 6.1, z + 0.5, 1.1, 0.45, 0.9) * 0.35 + 0.07 * Math.sin(8 * x) * Math.sin(9 * y);
  const hand = SHOULDER.x + 5.75 - x;
  const foot = y - 0.62;
  const onHead = ramp(y, 7.4, 8.2) * (1 - ramp(x, 1.3, 1.7));
  const onArm = ramp(x, 4, 5.5);
  const length = mix(mix(0.42, 0.24, onHead), 0.5, onArm);
  return length * ramp(Math.min(face, ear, hand, foot, chest), 0, 0.3);
}

const silver = (x: number, y: number, z: number) =>
  ramp(-z, 2.1, 3.3) * ramp(y, 0.6, 3) * (1 - ramp(y, 4.8, 8.2)) * (1 - ramp(x, 1.9, 3));
