import type { BufferGeometry } from 'three';

type Point = readonly [number, number, number];

export function clamp(x: number, from?: number, to?: number): number;
export function mix(a: number, b: number, share: number): number;
// Joins two distances softly, over k metres, and cuts softly: smax(body, -tool, k).
export function smin(a: number, b: number, k: number): number;
export function smax(a: number, b: number, k: number): number;
// Distances to a box with half sizes a, b, c and corner radius r, to a limb from A to B, and to an ellipsoid.
export function rbox(x: number, y: number, z: number, a: number, b: number, c: number, r: number): number;
export function caps(x: number, y: number, z: number, A: Point, B: Point, ra: number, rb: number): number;
export function ell(x: number, y: number, z: number, a: number, b: number, c: number): number;
// The surface where sdf is 0, between lo and hi, with one point in each cell that it passes. It is open where it leaves
// that space. Has positions, normals and an index.
export function sculpt(sdf: (x: number, y: number, z: number) => number, lo: Point, hi: Point, cell: number): BufferGeometry;
