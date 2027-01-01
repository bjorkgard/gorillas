// What shows the wind in a match: a flag of cloth, sheets of paper and a few leaves. Clouds belong to the sky.
import {
  Color, CylinderGeometry, DoubleSide, Euler, Group, InstancedMesh, Matrix4, Mesh, MeshLambertMaterial,
  PlaneGeometry, Quaternion, SphereGeometry, Vector3,
} from 'three';
import { WIDTH } from '../../sim.ts';
import { between } from '../debris.ts';
import type { Sky } from '../sky.ts';
import type { View } from '../view.ts';
import { CALM, CLOTH_HEIGHT, CLOTH_LENGTH, clothAngle, clothWave, FLAG, FULL_WIND, POLE } from '../weather.ts';
import type { Air } from './air.ts';
import { type Heavens, lightAt } from './sky.ts';
import { patch } from './surface.ts';

const COLUMNS = 36;
const ROWS = 10; // even, so that the colours meet on a row
const PAPERS = 22;
const LEAVES = 8;

const PAPER = ['#f4efe0', '#e9e4d6', '#dcd6c6', '#efe3c4'];
const LEAF = ['#8a5a22', '#a5692a', '#6d5426'];

// A flat cloth whose upper and lower half are groups of their own, because each has its colour. #shapeFlag gives it folds.
function createCloth(): PlaneGeometry {
  const cloth = new PlaneGeometry(1, 1, COLUMNS, ROWS);
  for (const half of [0, 1]) cloth.addGroup(half * 3 * COLUMNS * ROWS, 3 * COLUMNS * ROWS, half);
  return cloth;
}

export class Breeze extends Group {
  readonly flag = new Group();
  wind = 0;
  avoid = { from: 0, to: 0 };
  readonly #heavens: Heavens;
  readonly #air: Air;
  readonly #street = new Group();
  readonly #cloth = createCloth();
  readonly #bands = FLAG.map((color) => new MeshLambertMaterial({ color, side: DoubleSide }));
  readonly #sheets: InstancedMesh;
  readonly #bend = { value: 0 };
  readonly #glow = { value: 0 };
  // `along` and `up` are shares of the space they drift in, from 0 to 1.
  readonly #loose = Array.from({ length: PAPERS + LEAVES }, (_, i) => ({
    along: (i * 0.618 + Math.random() * 0.03) % 1, up: Math.random(), turn: between(0, 2 * Math.PI), pace: between(0.7, 1.3), size: i < PAPERS ? between(0.9, 1.1) : between(0.5, 0.7),
  }));
  #time = 0;

  constructor(heavens: Heavens, air: Air) {
    super();
    this.#heavens = heavens;
    this.#air = air;
    const metal = new MeshLambertMaterial({ color: '#e4e4e2' });
    const pole = new Mesh(new CylinderGeometry(0.16, 0.26, POLE, 12), metal);
    pole.position.set(0, POLE / 2, -0.25);
    const ball = new Mesh(new SphereGeometry(0.36, 14, 10), metal);
    ball.position.set(0, POLE + 0.2, -0.25);
    const cloth = new Mesh(this.#cloth, this.#bands);
    cloth.frustumCulled = false;
    this.flag.add(pole, cloth, ball);
    this.#sheets = this.#createSheets();
    for (const mesh of [pole, ball, cloth, this.#sheets]) mesh.castShadow = mesh.receiveShadow = true;
    this.#street.add(this.flag, this.#sheets);
    this.add(this.#street);
  }

  #createSheets(): InstancedMesh {
    const material = new MeshLambertMaterial({ side: DoubleSide, flatShading: true });
    patch(material, 'paper', { uBend: this.#bend, uGlow: this.#glow }, [
      ['common', 'uniform float uBend; varying vec3 vSheet;'],
      ['begin_vertex', /* glsl */`
        {
          // Rolled up a little, more and less, along a line that turns.
          float luck = float(gl_InstanceID) * 2.4, angle = luck + .4 * sin(uBend * .9 + luck);
          float curl = .5 + .9 * sin(uBend * 2.3 + luck * 3.) + .35 * sin(uBend * 5.1 + luck);
          vec2 line = vec2(cos(angle), sin(angle));
          float across = dot(position.xy, line), turn = across * curl;
          float flat_ = abs(curl) < .01 ? across : sin(turn) / curl;
          transformed.xy += line * (flat_ - across);
          transformed.z += abs(curl) < .01 ? 0. : (1. - cos(turn)) / curl;
          vSheet = vec3(uv, step(${PAPERS}., float(gl_InstanceID) + .5));
        }`],
    ], [
      ['common', 'uniform float uGlow; varying vec3 vSheet;'],
      // Leaves are pointed, with a pale rib. Papers have lines of print.
      ['color_fragment', /* glsl */`
        if (vSheet.z > .5) {
          float half_ = .5 * pow(max(0., sin(3.14 * vSheet.x)), .8);
          if (abs(vSheet.y - .5) > half_) discard;
          diffuseColor.rgb *= 1. + .5 * (1. - smoothstep(.0, .06, abs(vSheet.y - .5)));
        } else {
          vec2 page = abs(vSheet.xy - .5);
          diffuseColor.rgb *= 1. - .3 * step(page.x, .4) * step(page.y, .4) * step(.45, fract(vSheet.y * 9.));
        }`],
      ['emissivemap_fragment', 'totalEmissiveRadiance += diffuseColor.rgb * uGlow;'],
    ]);
    const sheets = new InstancedMesh(new PlaneGeometry(1.5, 1, 8, 6), material, PAPERS + LEAVES);
    sheets.frustumCulled = false;
    this.#loose.forEach((_, i) => {
      const colors = i < PAPERS ? PAPER : LEAF;
      sheets.setColorAt(i, new Color(colors[i % colors.length]));
    });
    return sheets;
  }

  set inCity(inCity: boolean) {
    this.#street.visible = this.#heavens.inCity = inCity;
  }

  // In the dark the flag shines a little, so that the wind can be read, and the papers as if the windows lit them.
  paint(sky: Sky): void {
    const { lamps } = lightAt(sky);
    for (const { color, emissive } of this.#bands) emissive.copy(color).multiplyScalar(1.06 * lamps);
    this.#glow.value = 0.22 * lamps;
  }

  update(seconds: number, view: View, reducedMotion: boolean): void {
    const pace = reducedMotion ? seconds * CALM : seconds;
    this.#time += pace;
    this.#bend.value = this.#time;
    this.#air.wind = this.wind;
    this.#heavens.drift(this.wind * pace);
    const width = view.width + 10;
    const [matrix, place, turned, angles, scale] = [new Matrix4(), new Vector3(), new Quaternion(), new Euler(), new Vector3()];
    this.#loose.forEach((sheet, i) => {
      sheet.along = (((sheet.along + (this.wind * 1.5 * pace) / width) % 1) + 1) % 1;
      const phase = sheet.turn + this.#time * 2 * sheet.pace;
      // Rises and sinks as it turns its face to the wind.
      place.set(WIDTH / 2 + (sheet.along - 0.5) * width, 5 + sheet.up * 120 + Math.sin(phase) * 2 + Math.sin(phase * 0.37) * 3, 4);
      angles.set(phase, phase * 0.7 + Math.sin(phase * 0.5), Math.sin(phase * 0.8));
      this.#sheets.setMatrixAt(i, matrix.compose(place, turned.setFromEuler(angles), scale.setScalar(sheet.size)));
    });
    this.#sheets.instanceMatrix.needsUpdate = true;
    this.#shapeFlag(reducedMotion ? 0 : this.#time);
  }

  // Hangs and streams as the flag of Old school does, with folds of its own across it.
  #shapeFlag(time: number): void {
    const strength = Math.min(1, Math.abs(this.wind) / FULL_WIND);
    const direction = this.wind < 0 ? -1 : 1;
    const position = this.#cloth.attributes.position;
    const length = CLOTH_LENGTH / COLUMNS;
    let x = 0;
    let y = POLE - 0.3;
    for (let column = 0; column <= COLUMNS; column++) {
      const along = column * length;
      const wave = clothWave(along, strength, time);
      const free = Math.min(1, along / 3);
      for (let row = 0; row <= ROWS; row++) {
        const down = row / ROWS;
        // Slanted folds from the upper corner at the pole, deeper when the wind is weak.
        const fold = Math.sin(along * 1.9 - down * 3.4 - time * (4 + 7 * strength)) * (0.16 + 0.12 * strength) + Math.sin(along * 3.3 + down * 5 - time * 5) * 0.09;
        position.setXYZ(
          row * (COLUMNS + 1) + column,
          x - direction * down * (1 - strength) * 0.5 * free, y - CLOTH_HEIGHT * down,
          (wave * strength + fold) * free + (1 - strength) * 0.5 * Math.sin(down * 7 + along) * free);
      }
      const below = clothAngle(wave, strength);
      x += direction * Math.cos(below) * length;
      y -= Math.sin(below) * length;
    }
    position.needsUpdate = true;
    this.#cloth.computeVertexNormals();
  }
}
