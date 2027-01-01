/// <reference types="vite/client" />
// The only file that loads the photos, so that tests in Node never do.
import {
  DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, SRGBColorSpace, Texture,
} from 'three';
import type { Photo, StreetPhotos, WallPhotos } from './surface.ts';
import asphaltFinish from './textures/asphalt_02_arm.jpg';
import asphalt from './textures/asphalt_02_diff.jpg';
import asphaltRelief from './textures/asphalt_02_nor_gl.jpg';
import concreteFinish from './textures/concrete_wall_008_arm.jpg';
import concrete from './textures/concrete_wall_008_diff.jpg';
import concreteRelief from './textures/concrete_wall_008_nor_gl.jpg';
import plasterFinish from './textures/painted_plaster_wall_arm.jpg';
import plaster from './textures/painted_plaster_wall_diff.jpg';
import plasterRelief from './textures/painted_plaster_wall_nor_gl.jpg';
import brickFinish from './textures/red_brick_03_arm.jpg';
import brick from './textures/red_brick_03_diff.jpg';
import brickRelief from './textures/red_brick_03_nor_gl.jpg';

// Each with its average, which stands in for it until it is decoded, and for good if it cannot be read.
const FILES = {
  brick: [brick, 107, 83, 76], brickRelief: [brickRelief, 128, 128, 255], brickFinish: [brickFinish, 199, 136, 3],
  concrete: [concrete, 141, 133, 112], concreteRelief: [concreteRelief, 128, 128, 255], concreteFinish: [concreteFinish, 247, 188, 2],
  plaster: [plaster, 171, 163, 160], plasterRelief: [plasterRelief, 128, 128, 255], plasterFinish: [plasterFinish, 244, 234, 1],
  asphalt: [asphalt, 91, 90, 85], asphaltRelief: [asphaltRelief, 128, 128, 255], asphaltFinish: [asphaltFinish, 184, 196, 5],
} as const;
type Name = keyof typeof FILES;

export interface Photos { readonly photos: WallPhotos & StreetPhotos; dispose(): void }

// Starts to decode all photos. Each replaces its plain colour when it is ready, unless dispose came first.
export function loadPhotos(): Photos {
  let isAlive = true;
  const load = (name: Name): Photo => {
    const [url, ...average] = FILES[name];
    const colorSpace = /Relief|Finish/.test(name) ? NoColorSpace : SRGBColorSpace;
    const plain = new DataTexture(new Uint8Array([...average, 255]), 1, 1);
    plain.colorSpace = colorSpace;
    plain.needsUpdate = true;
    const photo: Photo = { value: plain };
    const image = new Image();
    image.src = url;
    image.decode().then(() => {
      if (!isAlive) return;
      const texture = new Texture(image);
      texture.colorSpace = colorSpace;
      texture.wrapS = texture.wrapT = RepeatWrapping;
      texture.minFilter = LinearMipmapLinearFilter;
      texture.magFilter = LinearFilter;
      texture.anisotropy = 8;
      texture.needsUpdate = true;
      plain.dispose();
      photo.value = texture;
    }, () => {});
    return photo;
  };
  const photos = Object.fromEntries((Object.keys(FILES) as Name[]).map((name) => [name, load(name)])) as Record<Name, Photo>;
  return {
    photos,
    dispose() {
      isAlive = false;
      for (const { value } of Object.values(photos)) value.dispose();
    },
  };
}
