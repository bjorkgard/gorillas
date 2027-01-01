import { MathUtils, type PerspectiveCamera, type WebGLRenderer } from 'three';
import type { Parts, Style } from '../style.ts';
import { Air } from './air.ts';
import { DustBlast } from './blast.ts';
import { City } from './city.ts';
import { GlowingFireworks } from './fireworks.ts';
import { FurryGorilla } from './gorilla.ts';
import { Look } from './kit/look.js';
import { MatterColor, Rubble } from './rubble.ts';
import { Heavens, lightAt } from './sky.ts';
import { HarbourSkyline } from './skyline.ts';
import { Flare } from './sparks.ts';
import { Rock } from './stone.ts';
import { Street } from './street.ts';
import { loadPhotos } from './textures.ts';
import { Breeze } from './wind.ts';

// More pixels than these only where the window itself has more: a sharper picture would cost the 60 frames per second.
const MAX_PIXELS = 2.3e6;
const CONTACT_SHADE = 5; // metres that it reaches in a match

function create(renderer: WebGLRenderer): Parts {
  const { photos, dispose: disposePhotos } = loadPhotos();
  const heavens = new Heavens(renderer);
  const look = new Look(renderer, { aoSize: CONTACT_SHADE, fogTop: 40, grain: 0.02, vignette: 0.18, saturation: 0.98 });
  const street = new Street(photos);
  const smoke = new Air();
  const flare = new Flare();
  const figures = {
    gorillas: [new FurryGorilla(0), new FurryGorilla(1)],
    weather: new Breeze(heavens, smoke),
    debris: new Rubble(smoke),
    skyline: new HarbourSkyline(new FurryGorilla(0), photos),
    stone: new Rock(),
    blast: new DustBlast(smoke, flare),
    fireworks: new GlowingFireworks(smoke, flare),
  } as const;
  renderer.domElement.addEventListener('webglcontextrestored', () => figures.skyline.forget());
  let ambient = 1;
  return {
    ...figures,
    heavens,
    street,
    lights: [heavens.lamp, heavens.lamp.target, flare],
    // Black, with a little of the silver back.
    hide: () => new MatterColor(Math.random() < 0.22 ? '#68686b' : '#2b2421', 'fur'),
    createCity: (round) => new City(round, photos),
    paint(sky) {
      const { exposure, haze, air, glow, lamps, ambient: share } = lightAt(sky);
      ambient = share;
      heavens.paint(sky);
      street.paint(sky);
      smoke.paint(sky);
      for (const gorilla of figures.gorillas) gorilla.paint(sky);
      // Any brighter and it glows, which hides its rim.
      figures.stone.shine(3.1 * MathUtils.smoothstep(lamps, 0.1, 0.67));
      Object.assign(look.o, { exposure, fog: haze, fogColor: air, bloom: glow });
    },
    resize(width, height) {
      renderer.setPixelRatio(Math.min(renderer.getPixelRatio(), Math.max(1, Math.sqrt(MAX_PIXELS / (width * height)))));
    },
    render(scene, camera) {
      scene.environment = heavens.environment;
      scene.environmentIntensity = ambient;
      // Haze starts behind the plane of play.
      look.o.fogStart = camera.position.z + 20;
      // Houses of the skyline are smaller than those of a match.
      look.o.aoSize = heavens.inCity ? CONTACT_SHADE : 1.6;
      figures.skyline.reflect(renderer, scene, camera as PerspectiveCamera, heavens.body);
      look.render(scene, camera);
    },
    dispose() {
      disposePhotos();
      heavens.dispose();
      smoke.dispose();
      look.dispose();
    },
  };
}

// Modern: like a photo, with the light of the hour. Its sky fills the whole canvas.
export const modern: Style = { options: { powerPreference: 'high-performance' }, create };
