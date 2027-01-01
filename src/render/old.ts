import {
  BackSide, BoxGeometry, DodecahedronGeometry, Mesh, MeshBasicMaterial, MeshLambertMaterial, type WebGLRenderer,
} from 'three';
import { WIDTH } from '../sim.ts';
import { City, DEPTH } from './city.ts';
import { Debris } from './debris.ts';
import { edge, Gorilla } from './gorilla.ts';
import { createLights } from './lights.ts';
import { Heavens } from './sky.ts';
import { QUAY, Skyline } from './skyline.ts';
import type { Parts, Style } from './style.ts';
import { Weather } from './weather.ts';

// Pale with a dark rim, so that it can be seen against every sky, cloud and wall.
export function createStone(): Mesh {
  const stone = new Mesh(new DodecahedronGeometry(1.5), new MeshLambertMaterial({ color: '#d9d2c5', flatShading: true }));
  stone.add(new Mesh(new DodecahedronGeometry(2), new MeshBasicMaterial({ color: '#1c1310', side: BackSide })));
  return stone;
}

function create(renderer: WebGLRenderer): Parts {
  const figures = {
    gorillas: [new Gorilla(0), new Gorilla(1)],
    weather: new Weather(),
    debris: new Debris(),
    heavens: new Heavens(),
    skyline: new Skyline(),
    stone: createStone(),
  } as const;
  const street = new Mesh(new BoxGeometry(3000, 50, DEPTH + 12), new MeshLambertMaterial());
  street.position.set(WIDTH / 2, -25, 6 - DEPTH / 2);
  const { sky, sun } = createLights();
  return {
    ...figures,
    street,
    lights: [sky, sun],
    createCity: (round) => new City(round),
    paint({ colors: { top, middle, horizon, light, walls }, edge: clearness }) {
      const [from, by, to] = [top, middle, horizon].map((color) => `#${color.getHexString()}`);
      document.body.style.background = `linear-gradient(${from}, ${by} 38%, ${to} 70%)`;
      sun.color.copy(light);
      street.material.color.copy(QUAY).multiply(walls);
      edge.opacity = clearness;
      edge.visible = clearness > 0;
    },
    resize() {},
    render: (scene, camera) => renderer.render(scene, camera),
    dispose() {},
  };
}

// Old school: boxes in plain colours. The canvas is clear where the page shows the sky.
export const old: Style = { options: { antialias: true, alpha: true }, create };
