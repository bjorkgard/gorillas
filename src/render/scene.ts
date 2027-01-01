import {
  type Color, DodecahedronGeometry, Group, MathUtils, Mesh, MeshBasicMaterial, type Object3D, PerspectiveCamera, Points,
  Scene, Texture, Vector3, WebGLRenderer,
} from 'three';
import type { Throw } from '../match.ts';
import { type Flight, GORILLA_HEIGHT, GORILLA_WIDTH, HEIGHT, type Player, type Round, type Standing, STEP, step, type Stone, WIDTH } from '../sim.ts';
import { between, choose, GRAVITY, type Piece } from './debris.ts';
import { Fireworks, type Space } from './fireworks.ts';
import { FUR, SKIN } from './gorilla.ts';
import { type Arc, skyAt } from './sky.ts';
import { LANDMARKS_HEIGHT, LANDMARKS_WIDTH, TOWERS_HEIGHT } from './skyline.ts';
import type { CityPart, Parts, Style } from './style.ts';
import { behind, type View } from './view.ts';

// Pixels at the top of the window covered by #bar, and by #bar and #throw together (index.html).
// 168 is the top of #throw (64) plus its height (100) plus 4 spare. The top of #marker (60) is BAR plus 4.
const BAR = 56;
const PANELS = 168;
// Pixels from the side to the end of #throw, and from left and top to the end of #menu.
const THROW_END = 346;
const MENU_END = { x: 384, y: 520 };
// Pixels that #victory takes from its side, at most.
const VICTORY_END = 458;
// Pixels at the bottom of the window covered by #version (index.html). Only street is there.
const VERSION_HEIGHT = 22;
// Metres around the city that always stay visible.
const SIDE = 2;
const BELOW = 4;
const ABOVE = 20;
const FIELD_OF_VIEW = 40;

const PACE = 2; // throws, falls and debris play at double speed
const MAX_FRAME = 0.25; // throws keep real time down to 4 frames per second
const WIND_UP = 0.25;
const PAUSE_AFTER_HIT = 1.5;
const PAUSE_AFTER_MISS = 0.7;
const COME_CLOSER = 1.4;
// Metres around the winner that stay visible, and the share of the window below the feet.
const CLOSE_HEIGHT = 52;
const CLOSE_WIDTH = 26;
const BELOW_FEET = 0.28;
const HOME_WIND = 2.5;
// The skyline behind a match, in metres of the play plane.
const FAR_Z = -170;
const FAR_BASE = 10;
const FAR_SCALE = 0.72;
const FLASH = 0.3;
const SHAKE = 0.4;

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

// The play plane is z = 0, in metres, with 0,0 at the bottom left of the city.
export class GameScene {
  readonly #renderer: WebGLRenderer;
  readonly #scene = new Scene();
  readonly #camera = new PerspectiveCamera(FIELD_OF_VIEW, 1, 10, 5000);
  readonly #marker: HTMLElement;
  readonly #parts: Parts;
  readonly #fireworks: Fireworks;
  readonly #flash: Mesh<DodecahedronGeometry, MeshBasicMaterial>;
  // What only a match shows.
  readonly #play: Group;
  // None on the home page.
  #city: CityPart | null = null;
  #winner: Player | null = null;
  #sinceVictory = 0;
  #minute = -1;
  #sky = skyAt(0);
  #arc: Arc = { left: 0, right: 0, low: 0, high: 0, radius: 0 };
  // Runs until the next frame each time; receives the seconds since the last one.
  #playing: Generator<void, void, number> | null = null;
  #sinceImpact = Infinity;
  #flashSize = 0;
  #view: View = { width: 0, bottom: 0, top: 0, middle: 0, distance: 0 };
  #pixelsPerMetre = 1;
  #below = BELOW;
  #fittedSize = '';
  #last = 0;

  constructor(marker: HTMLElement, style: Style) {
    this.#marker = marker;
    this.#renderer = new WebGLRenderer(style.options);
    try {
      this.#parts = style.create(this.#renderer);
    } catch (error) {
      this.#endRenderer();
      throw error;
    }
    // After the parts: with the same random numbers Old school then draws the same as before there were styles.
    this.#fireworks = new Fireworks();
    this.#flash = new Mesh(new DodecahedronGeometry(1, 1), new MeshBasicMaterial());
    this.#play = new Group();
    document.body.prepend(this.#renderer.domElement);
    const { gorillas, weather, debris, heavens, skyline, stone, street, lights } = this.#parts;
    this.#play.add(street, ...gorillas, debris.mesh, stone, this.#flash, this.#fireworks.mesh);
    this.#scene.add(...lights, heavens, skyline, weather, this.#play);
    this.showHome();
    this.#renderer.setAnimationLoop((time) => this.#draw(time));
  }

  // Ends the scene for good and frees its memory. Geometries and materials that files share between scenes are freed
  // too: the next scene loads them again.
  dispose(): void {
    this.#renderer.setAnimationLoop(null);
    this.#clear();
    this.#renderer.domElement.remove();
    this.#scene.traverse((object) => {
      if (object instanceof Mesh || object instanceof Points) {
        object.geometry.dispose();
        for (const material of [object.material].flat()) {
          for (const value of Object.values(material)) if (value instanceof Texture) value.dispose();
          material.dispose();
        }
      }
      // Instanced meshes and lights.
      if ('dispose' in object && typeof object.dispose === 'function') object.dispose();
    });
    this.#parts.dispose();
    this.#endRenderer();
  }

  // Browsers allow only a few WebGL contexts at a time, and do not free them at once by themselves.
  #endRenderer(): void {
    this.#renderer.dispose();
    this.#renderer.forceContextLoss();
  }

  // Shows a round as it is now and stops whatever was playing.
  show(round: Round): void {
    this.#clear();
    this.#city = this.#parts.createCity(round);
    this.#play.add(this.#city.mesh);
    this.#play.visible = this.#parts.weather.inCity = true;
    this.#parts.gorillas.forEach((gorilla, i) => {
      gorilla.position.set(round.gorillas[i].x, round.gorillas[i].y, 0);
      gorilla.reset();
      gorilla.visible = true;
    });
    this.#parts.weather.flag.position.set(round.flag.x, round.flag.y, 0);
    this.#parts.weather.wind = round.wind;
  }

  // Shows the skyline behind the forms.
  showHome(): void {
    this.#clear();
    this.#play.visible = this.#parts.weather.inCity = false;
    this.#parts.weather.wind = HOME_WIND;
  }

  // Comes closer to the winner, who dances under fireworks until something else is shown. May be called again.
  celebrate(winner: Player): void {
    if (this.#winner !== null) return;
    this.#winner = winner;
    this.#sinceVictory = 0;
    this.#parts.gorillas[winner].winning = true;
    this.#fireworks.start(this.#victoryView(winner));
  }

  // Ends everything that was going on, and makes the next frame paint again.
  #clear(): void {
    this.#playing = null;
    this.#winner = null;
    this.#fireworks.stop();
    this.#parts.debris.clear();
    this.#city?.mesh.removeFromParent();
    this.#city?.dispose();
    this.#city = null;
    this.#parts.stone.visible = false;
    this.#marker.hidden = true;
    this.#sinceImpact = Infinity;
    this.#minute = -1;
  }

  // Plays a throw. Calls onImpact when the stone lands and onEnd when all is quiet again.
  play(thrown: Throw, onImpact: () => void, onEnd: () => void): void {
    this.#playing = this.#throw(thrown, onImpact, onEnd);
    this.#playing.next();
  }

  *#throw(thrown: Throw, onImpact: () => void, onEnd: () => void): Generator<void, void, number> {
    const { player, wind, flight } = thrown;
    const thrower = this.#parts.gorillas[player];
    thrower.raised = true;
    // One clock for all phases: what a long frame overshoots counts for the next one.
    let time = 0;
    while (time < WIND_UP) time += yield;
    time -= WIND_UP;

    const stone = { ...thrown.stone };
    this.#parts.stone.visible = true;
    for (let steps = 0; ;) {
      for (; steps < Math.min(flight.steps, Math.floor((time * PACE) / STEP)); steps++) step(stone, wind);
      if (time > WIND_UP) thrower.raised = false;
      this.#parts.stone.position.set(stone.x, stone.y, 0);
      this.#parts.stone.rotation.set(time * 5, 0, time * -9 * Math.sign(stone.vx));
      this.#mark(stone);
      if (steps === flight.steps) break;
      time += yield;
    }
    time -= (flight.steps * STEP) / PACE;
    time += yield; // one frame with the stone exactly where it lands

    this.#parts.stone.visible = false;
    this.#marker.hidden = true;
    thrower.raised = false;
    this.#impact(thrown);
    onImpact();

    const { gorillas, weather } = this.#parts;
    const standing: [Object3D, Standing][] =
      [[gorillas[0], thrown.gorillas[0]], [gorillas[1], thrown.gorillas[1]], [weather.flag, thrown.flag]];
    const from = standing.map(([{ position }]) => position.y);
    const pause = thrown.point === null ? PAUSE_AFTER_MISS : PAUSE_AFTER_HIT;
    for (let falling = true; falling || time < pause;) {
      time += yield;
      const drop = (GRAVITY * (time * PACE) ** 2) / 2;
      standing.forEach(([{ position }, { y }], i) => (position.y = Math.max(y, from[i] - drop)));
      falling = standing.some(([{ position }, { y }]) => position.y > y);
    }
    onEnd();
  }

  #impact({ flight, blasted, fallen }: Throw): void {
    if (flight.hit === 'outside') return;
    this.#sinceImpact = 0;
    this.#flash.position.set(flight.x, flight.y, 0);
    if (typeof flight.hit === 'number') {
      this.#flashSize = 11;
      const gorilla = this.#parts.gorillas[flight.hit];
      gorilla.visible = false;
      const { x, y } = gorilla.position;
      this.#parts.debris.add(Array.from({ length: 160 }, () => {
        const position = new Vector3(
          x + between(-0.5, 0.5) * GORILLA_WIDTH, y + between(0, 1) * GORILLA_HEIGHT, between(-4, 0));
        return thrownFrom(flight, position, Math.random() < 0.3 ? SKIN : FUR, between(0.8, 1.8));
      }));
      return;
    }
    this.#flashSize = 6;
    const all = [...blasted, ...fallen];
    // Fewer pieces than cells: make them larger instead.
    const chosen = choose(all.map((cell, i) => ({ cell, falls: i >= blasted.length })));
    const size = MathUtils.clamp(Math.sqrt(all.length / chosen.length), 1, 2);
    this.#parts.debris.add(chosen.map(({ cell, falls }) => {
      const position = new Vector3((cell % WIDTH) + 0.5, Math.floor(cell / WIDTH) + 0.5, between(-6, -0.5));
      const color = this.#city!.colorOf(cell);
      return falls ? { position, velocity: new Vector3(), color, size } : thrownFrom(flight, position, color, size);
    }));
    this.#city!.remove(all);
  }

  // Shows where the stone is while it is above the visible part of the sky.
  #mark({ x, y }: Stone): void {
    this.#marker.hidden = y <= this.#view.top;
    if (this.#marker.hidden) return;
    this.#marker.textContent = `▲ ${Math.round(y)} m`;
    const half = this.#marker.offsetWidth / 2;
    const middle = window.innerWidth / 2 + (x - WIDTH / 2) * this.#pixelsPerMetre;
    this.#marker.style.left = `${MathUtils.clamp(middle, half, window.innerWidth - half) - half}px`;
  }

  #fitWindow(): void {
    const { innerWidth: width, innerHeight: height, devicePixelRatio: ratio } = window;
    const now = `${width} ${height} ${ratio}`;
    if (now === this.#fittedSize || width === 0 || height === 0) return;
    this.#fittedSize = now;
    this.#renderer.setPixelRatio(Math.min(ratio, 2));
    this.#renderer.setSize(width, height);
    this.#parts.resize(width, height);
    // The whole width fits, and the highest possible gorilla stays clear of the panels if the window is high enough.
    // The street is never lower than #version, which would hide a gorilla that has fallen to the ground.
    const free = height - Math.min(PANELS, height / 2);
    this.#pixelsPerMetre = Math.min(
      width / (WIDTH + 2 * SIDE), free / (BELOW + HEIGHT + ABOVE), (free - VERSION_HEIGHT) / (HEIGHT + ABOVE));
    this.#below = Math.max(BELOW, VERSION_HEIGHT / this.#pixelsPerMetre);
    const metres = height / this.#pixelsPerMetre;
    const distance = metres / 2 / Math.tan(MathUtils.degToRad(FIELD_OF_VIEW / 2));
    this.#view = {
      width: width / this.#pixelsPerMetre,
      bottom: -this.#below,
      top: (height - BAR) / this.#pixelsPerMetre - this.#below,
      middle: metres / 2 - this.#below,
      distance,
    };
    this.#camera.aspect = width / height;
    this.#camera.updateProjectionMatrix();
    this.#minute = -1;
  }

  // Pixels from the left and from the top to metres of the play plane.
  #across = (pixels: number) => WIDTH / 2 + (pixels - window.innerWidth / 2) / this.#pixelsPerMetre;
  #up = (pixels: number) => (window.innerHeight - pixels) / this.#pixelsPerMetre - this.#below;

  #composeMatch(): void {
    const radius = 12;
    const low = HEIGHT + 1 + radius;
    const under = this.#up(PANELS) - radius;
    // Sun and moon pass below the throw form if there is room, otherwise between its two places.
    const isRoomy = under - low > 20;
    const side = (isRoomy ? 0 : THROW_END) + 8;
    const high = isRoomy ? Math.min(under, low + 90) : this.#view.top - 2 - radius;
    const left = Math.min(this.#across(side) + radius, WIDTH / 2);
    this.#arc = { left, right: WIDTH - left, low, high, radius };
    behind(this.#parts.skyline, this.#view, WIDTH * 0.53, FAR_BASE, FAR_Z);
    this.#parts.skyline.scale.multiplyScalar(FAR_SCALE);
  }

  // The landmarks stand as large as possible, beside the menu or below it.
  #composeHome(): void {
    const { innerWidth: width, innerHeight: height } = window;
    const water = height * 0.1;
    const beside = Math.min((width - MENU_END.x) / LANDMARKS_WIDTH, (height * 0.97 - water) / LANDMARKS_HEIGHT);
    const below = Math.min(width / LANDMARKS_WIDTH, (height - MENU_END.y - water) / LANDMARKS_HEIGHT);
    const scale = Math.max(beside, below); // pixels per metre of the skyline
    const isBelow = below > beside;
    const middle = isBelow ? width / 2 : (MENU_END.x + width) / 2 + 4 * scale;
    const radius = (11 * scale) / this.#pixelsPerMetre;
    this.#arc = {
      left: this.#across((isBelow ? 0 : MENU_END.x) + 12) + radius,
      right: this.#across(width - 12) - radius,
      // The last row looks higher than it is, because it is further away.
      low: this.#up(height - water - (TOWERS_HEIGHT + 9) * scale) + radius,
      high: this.#up(isBelow ? MENU_END.y : 16) - radius,
      radius,
    };
    behind(this.#parts.skyline, this.#view, this.#across(middle), this.#up(height - water), 0);
    this.#parts.skyline.scale.setScalar(scale / this.#pixelsPerMetre);
  }

  // Once a minute, and at once when a hidden tab is drawn again or something else is shown.
  #updateSky(): void {
    const now = new Date();
    const minute = now.getHours() * 60 + now.getMinutes();
    if (minute === this.#minute) return;
    this.#minute = minute;
    this.#sky = skyAt(minute);
    if (this.#city === null) this.#composeHome();
    else this.#composeMatch();
    this.#parts.paint(this.#sky);
    this.#parts.weather.paint(this.#sky);
    this.#parts.weather.avoid = this.#parts.heavens.place(this.#sky, this.#view, this.#arc);
    this.#parts.skyline.paint(this.#sky, this.#city !== null);
    this.#city?.paint(this.#sky);
  }

  // What is on screen during the victory, and where: the winner is in the middle of what #victory leaves free. With
  // reduced motion the camera stays where it is.
  #victoryView(winner: Player): Space & { bottom: number; scale: number } {
    const { innerWidth: width, innerHeight: height } = window;
    const feet = this.#parts.gorillas[winner].position;
    const free = width - Math.min(VICTORY_END, width / 2);
    let scale = this.#pixelsPerMetre;
    let edge = this.#across(winner === 0 ? 0 : width); // the side of the window without the panel
    let bottom = this.#view.bottom;
    let low = HEIGHT; // fireworks are above this
    if (!reducedMotion.matches) {
      scale = Math.min(height / CLOSE_HEIGHT, free / CLOSE_WIDTH);
      edge = feet.x + ((winner === 0 ? -1 : 1) * free) / 2 / scale;
      bottom = feet.y - (BELOW_FEET * height) / scale;
      low = feet.y + 4;
    }
    const inner = edge + ((winner === 0 ? 1 : -1) * free) / scale;
    return {
      scale, feet, bottom, low, top: bottom + height / scale, size: Math.sqrt(height / scale / CLOSE_HEIGHT),
      left: Math.min(edge, inner), right: Math.max(edge, inner),
    };
  }

  #placeCamera(): void {
    const shake = reducedMotion.matches ? 0 : Math.max(0, 1 - this.#sinceImpact / SHAKE) * this.#flashSize * 0.2;
    const { middle, distance } = this.#view;
    this.#camera.position.set(WIDTH / 2 + between(-shake, shake), middle + between(-shake, shake), distance);
    if (this.#winner === null) return;
    const { left, right, bottom, top, scale } = this.#victoryView(this.#winner);
    const half = window.innerWidth / 2 / scale;
    const close = new Vector3(
      this.#winner === 0 ? left + half : right - half, (bottom + top) / 2, (distance * this.#pixelsPerMetre) / scale);
    this.#camera.position.lerp(close, MathUtils.smootherstep(this.#sinceVictory, 0, COME_CLOSER));
  }

  #draw(time: number): void {
    // A tab that was hidden, or a slow computer, must not make everything jump.
    const seconds = Math.min((time - this.#last) / 1000, MAX_FRAME);
    this.#last = time;
    this.#fitWindow();
    this.#sinceImpact += seconds;
    this.#sinceVictory += seconds;
    this.#playing?.next(seconds);
    this.#updateSky();
    this.#parts.weather.update(seconds, this.#view, reducedMotion.matches);
    if (this.#city === null) this.#parts.skyline.update(seconds, reducedMotion.matches);
    else {
      for (const gorilla of this.#parts.gorillas) gorilla.update(seconds, reducedMotion.matches);
      this.#parts.debris.update(seconds, PACE, this.#city.solid);
    }
    if (this.#winner !== null) this.#fireworks.update(seconds, this.#victoryView(this.#winner), reducedMotion.matches);
    this.#parts.heavens.watch(this.#parts.stone.visible ? this.#parts.stone.position : null, this.#arc.radius);

    const flash = this.#sinceImpact / FLASH;
    this.#flash.visible = flash < 1;
    this.#flash.scale.setScalar(this.#flashSize * Math.sqrt(Math.min(1, 0.2 + flash)));
    this.#flash.material.color.set(flash < 0.35 ? '#ffffff' : flash < 0.7 ? '#ffd84a' : '#ff8a2a');

    this.#placeCamera();
    this.#parts.render(this.#scene, this.#camera);
  }
}

// A piece that flies away from the impact and takes along part of the stone's speed.
function thrownFrom({ x, y, vx, vy }: Flight, position: Vector3, color: Color, size: number): Piece {
  const velocity = new Vector3(position.x - x, position.y - y, 0).normalize().multiplyScalar(between(6, 20));
  velocity.add(new Vector3(vx * 0.25, vy * 0.25 + between(0, 8), between(-2, 10)));
  return { position, velocity, color, size };
}
