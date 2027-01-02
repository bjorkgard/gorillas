import type { Camera, Color, Object3D, Scene, WebGLRenderer, WebGLRendererParameters } from 'three';
import type { Flight, Round } from '../sim.ts';
import type { City } from './city.ts';
import type { Debris } from './debris.ts';
import type { Fireworks } from './fireworks.ts';
import type { Gorilla } from './gorilla.ts';
import type { Heavens, Sky } from './sky.ts';
import type { Skyline } from './skyline.ts';
import type { Weather } from './weather.ts';

// What GameScene uses of a class. A style may bring its own class with the same members.
type Drawn<Part, Members extends keyof Part> = Object3D & Pick<Part, Members>;
type Meshed<Part, Members extends keyof Part> = Pick<Part, Members> & { readonly mesh: Object3D };

type GorillaPart = Drawn<Gorilla, 'raised' | 'winning' | 'reset' | 'update'>;
export type CityPart = Meshed<City, 'solid' | 'paint' | 'colorOf' | 'remove' | 'dispose'>;

// What a hit leaves in the air for a moment.
export interface Blast {
  readonly mesh: Object3D;
  // power is 11 for a gorilla and 6 for anything else, hole the cells that were blown away. The city has lost them already.
  hit(flight: Flight, power: number, hole: readonly number[], city: CityPart, reducedMotion: boolean): void;
  // Ends at once what is still going on.
  clear(): void;
  // Seconds since the last frame and since the last hit.
  update(seconds: number, since: number): void;
}

// One of the looks of the game: what GameScene shows, which itself decides where and when.
export interface Style {
  readonly options: WebGLRendererParameters;
  // Called once for each GameScene. The renderer has no size yet.
  create(renderer: WebGLRenderer): Parts;
}

// All that a style draws in one GameScene, which frees the geometries, materials and textures of what it was given.
export interface Parts {
  readonly gorillas: readonly [GorillaPart, GorillaPart];
  readonly weather: Drawn<Weather, 'flag' | 'wind' | 'avoid' | 'inCity' | 'paint' | 'update'>;
  readonly debris: Meshed<Debris, 'add' | 'clear' | 'update'>;
  readonly heavens: Drawn<Heavens, 'place' | 'watch'>;
  readonly skyline: Drawn<Skyline, 'paint' | 'update'>;
  readonly stone: Object3D;
  readonly blast: Blast;
  readonly fireworks: Meshed<Fireworks, 'start' | 'stop' | 'update'>;
  // The colour of a piece of a gorilla that was hit.
  hide(): Color;
  // Stands where it belongs.
  readonly street: Object3D;
  // And anything else that is always there.
  readonly lights: readonly Object3D[];
  // A new one for each round.
  createCity(round: Round): CityPart;
  // The hour, for lights, street and the sky behind everything. The other parts have a paint of their own.
  paint(sky: Sky): void;
  // The window has another size, in CSS pixels. The renderer already has it, and the pixel ratio.
  resize(width: number, height: number): void;
  // Draws the finished frame. turnBegins: this is the first one of a turn or round, when a change of sharpness is not noticed.
  render(scene: Scene, camera: Camera, turnBegins: boolean): void;
  // Frees what GameScene does not know of. Comes before the end of the renderer.
  dispose(): void;
}
