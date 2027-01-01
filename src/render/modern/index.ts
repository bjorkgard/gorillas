import { MathUtils, type PerspectiveCamera, type WebGLRenderer } from 'three';
import { Debris } from '../debris.ts';
import type { Parts, Style } from '../style.ts';
import { CloudlessWeather, createVisibleStone, shine, takeShadows } from './borrowed.ts';
import { City } from './city.ts';
import { FurryGorilla } from './gorilla.ts';
import { Look } from './kit/look.js';
import { Heavens, lightAt } from './sky.ts';
import { HarbourSkyline } from './skyline.ts';
import { Street } from './street.ts';
import { loadPhotos } from './textures.ts';

// More pixels than these only where the window itself has more: a sharper picture would cost the 60 frames per second.
const MAX_PIXELS = 2.3e6;
const CONTACT_SHADE = 5; // metres that it reaches in a match

function create(renderer: WebGLRenderer): Parts {
  const { photos, dispose: disposePhotos } = loadPhotos();
  const heavens = new Heavens(renderer);
  const look = new Look(renderer, { aoSize: CONTACT_SHADE, fogTop: 40, grain: 0.02, vignette: 0.18, saturation: 0.98 });
  const street = new Street(photos);
  const figures = {
    gorillas: [new FurryGorilla(0), new FurryGorilla(1)],
    weather: new CloudlessWeather(heavens),
    debris: new Debris(),
    skyline: new HarbourSkyline(new FurryGorilla(0), photos),
    stone: createVisibleStone(),
  } as const;
  takeShadows(figures.debris.mesh);
  renderer.domElement.addEventListener('webglcontextrestored', () => figures.skyline.forget());
  let ambient = 1;
  return {
    ...figures,
    heavens,
    street,
    lights: [heavens.lamp, heavens.lamp.target],
    createCity: (round) => new City(round, photos),
    paint(sky) {
      const { exposure, haze, air, glow, lamps, ambient: share } = lightAt(sky);
      ambient = share;
      heavens.paint(sky);
      street.paint(sky);
      for (const gorilla of figures.gorillas) gorilla.paint(sky);
      // Any brighter and it glows, which hides its rim.
      shine(figures.stone, 3 * MathUtils.smoothstep(lamps, 0.2, 0.6));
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
      look.dispose();
    },
  };
}

// Modern: like a photo, with the light of the hour. Its sky fills the whole canvas.
export const modern: Style = { options: { powerPreference: 'high-performance' }, create };
