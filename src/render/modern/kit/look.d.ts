import type { Camera, ColorRepresentation, Scene, WebGLRenderer } from 'three';

// All may change between two frames.
export interface LookOptions {
  // How far contact shade reaches, in metres.
  aoSize: number;
  // Haze: its share of each metre, its colour, the height in metres above which it thins out, and the distance from the
  // camera at which it starts.
  fog: number;
  fogColor: ColorRepresentation;
  fogTop: number;
  fogStart: number;
  // Glow of what is brighter than 2.
  bloom: number;
  exposure: number;
  saturation: number;
  vignette: number;
  grain: number;
  // For smooth edges, in each pixel. 0 is none.
  samples: number;
}

// Draws a scene with the camera pass. Turns the renderer's own tone mapping off and its shadows on.
export class Look {
  constructor(renderer: WebGLRenderer, options?: Partial<LookOptions>);
  readonly o: LookOptions;
  // Follows the size and the pixel ratio of the renderer.
  render(scene: Scene, camera: Camera): void;
  dispose(): void;
}
