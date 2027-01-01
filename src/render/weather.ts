import { BoxGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshLambertMaterial, PlaneGeometry } from 'three';
import { HEIGHT, WIDTH } from '../sim.ts';
import { between } from './debris.ts';
import type { Sky } from './sky.ts';
import { behind, enlarged, type View } from './view.ts';

const CLOUDS = 9;
const CLOUD_Z = -130;
const CLOUD_BASE = HEIGHT + 8; // above the highest roofs
const CLOUD_HEIGHT = 7;
const CLOUD_SCALE = 0.8;
const PAPERS = 26;
export const POLE = 13;
export const CLOTH_LENGTH = 9;
export const CLOTH_HEIGHT = 4;
// Two bands, pale above dark, so that one of them stands out against the sky at every hour.
export const FLAG = ['#fff1c9', '#0b1a4a'];
export const FULL_WIND = 10; // m/s at which the flag is stretched

const STREAMING = 0.15; // radians below level
const HANGING = 1.35;
export const CALM = 0.2; // share of the normal pace with reduced motion

// How a flag streams, for both looks, so that the wind is read in the same way: the wave at so many metres from the pole,
// and how many radians below level the cloth goes on from there. strength is 1 when the flag is stretched.
export const clothWave = (along: number, strength: number, time: number) => Math.sin(along * 0.9 - time * (3 + 9 * strength));
export const clothAngle = (wave: number, strength: number) => HANGING + (STREAMING - HANGING) * strength + wave * 0.35 * strength;

const box = new BoxGeometry();
const cloudMaterial = new MeshBasicMaterial({ color: '#ffffff' });
const paperMaterial = new MeshLambertMaterial({ color: '#fff8e0' });

function createCloud(): Group {
  const cloud = new Group();
  for (const [width, height, x, y] of [[34, 5, 0, 0], [20, 5, -3, 4], [10, 4, 7, 3]]) {
    const mesh = new Mesh(box, cloudMaterial);
    mesh.scale.set(width, height, 6);
    mesh.position.set(x, y, 0);
    cloud.add(mesh);
  }
  return cloud;
}

function createPaper(): Mesh {
  const paper = new Mesh(box, paperMaterial);
  paper.scale.set(1.5, 1, 0.1);
  return paper;
}

// Everything that shows the wind: clouds behind the city, paper in front of it and the flag.
export class Weather extends Group {
  readonly flag = new Group();
  wind = 0;
  // The heights of sun or moon, where clouds would hide the face.
  avoid = { from: 0, to: 0 };
  // `along` and `up` are shares of the space they drift in, from 0 to 1.
  readonly #clouds = Array.from({ length: CLOUDS }, (_, i) => (
    { mesh: createCloud(), size: between(0.6, 1.2), along: (i + Math.random()) / CLOUDS, up: ((i * 4) % CLOUDS) / (CLOUDS - 1) }
  ));
  readonly #papers = Array.from({ length: PAPERS }, (_, i) => (
    { mesh: createPaper(), along: (i + Math.random()) / PAPERS, up: Math.random() }
  ));
  readonly #street = new Group();
  readonly #cloth = new PlaneGeometry(1, 1, CLOTH_LENGTH, 2);
  #time = 0;

  constructor() {
    super();
    const pole = new Mesh(box, new MeshLambertMaterial({ color: '#f4f4f4' }));
    pole.scale.set(0.5, POLE, 0.5);
    pole.position.set(0, POLE / 2, -0.25);
    // The first row of the plane's triangles is the upper one.
    const bands = FLAG.map((color, i) => {
      this.#cloth.addGroup(i * 6 * CLOTH_LENGTH, 6 * CLOTH_LENGTH, i);
      return new MeshLambertMaterial({ color, side: DoubleSide });
    });
    const cloth = new Mesh(this.#cloth, bands);
    cloth.frustumCulled = false;
    this.flag.add(pole, cloth);
    this.#street.add(this.flag, ...this.#papers.map(({ mesh }) => mesh));
    this.add(this.#street, ...this.#clouds.map(({ mesh }) => mesh));
  }

  // Paper and flag belong to a city; clouds are always there.
  set inCity(inCity: boolean) {
    this.#street.visible = inCity;
  }

  paint({ colors }: Sky): void {
    cloudMaterial.color.copy(colors.clouds);
  }

  update(seconds: number, view: View, reducedMotion: boolean): void {
    const pace = reducedMotion ? seconds * CALM : seconds;
    this.#time += pace;
    const drift = (along: number, metres: number, span: number) => (((along + metres / span) % 1) + 1) % 1;
    const left = (span: number) => WIDTH / 2 - span / 2;

    const span = view.width + 50;
    const below = Math.max(0, this.avoid.from - CLOUD_HEIGHT - CLOUD_BASE);
    const above = Math.max(0, view.top - CLOUD_HEIGHT - Math.max(CLOUD_BASE, this.avoid.to));
    for (const cloud of this.#clouds) {
      cloud.along = drift(cloud.along, (this.wind * pace) / enlarged(view, CLOUD_Z), span);
      const up = cloud.up * (below + above);
      const height = up < below ? CLOUD_BASE + up : Math.max(CLOUD_BASE, this.avoid.to) + up - below;
      behind(cloud.mesh, view, left(span) + cloud.along * span, height, CLOUD_Z);
      cloud.mesh.scale.multiplyScalar(cloud.size * CLOUD_SCALE);
    }
    const street = view.width + 10;
    for (const paper of this.#papers) {
      paper.along = drift(paper.along, this.wind * 1.5 * pace, street);
      const phase = paper.up * 50 + this.#time * 2;
      paper.mesh.position.set(left(street) + paper.along * street, 5 + paper.up * 120 + Math.sin(phase) * 2, 4);
      paper.mesh.rotation.set(phase, phase * 0.7, Math.sin(phase));
    }
    this.#shapeFlag(reducedMotion ? 0 : this.#time);
  }

  #shapeFlag(time: number): void {
    const strength = Math.min(1, Math.abs(this.wind) / FULL_WIND);
    const direction = this.wind < 0 ? -1 : 1;
    const position = this.#cloth.attributes.position;
    let x = 0;
    let y = POLE - 0.3;
    for (let i = 0; i <= CLOTH_LENGTH; i++) {
      const wave = clothWave(i, strength, time);
      const z = wave * strength * Math.min(1, i / 3);
      position.setXYZ(i, x, y, z);
      position.setXYZ(i + CLOTH_LENGTH + 1, x, y - CLOTH_HEIGHT / 2, z);
      position.setXYZ(i + 2 * (CLOTH_LENGTH + 1), x, y - CLOTH_HEIGHT, z);
      const below = clothAngle(wave, strength);
      x += direction * Math.cos(below);
      y -= Math.sin(below);
    }
    position.needsUpdate = true;
    this.#cloth.computeVertexNormals();
  }
}
