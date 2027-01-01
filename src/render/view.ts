import type { Object3D } from 'three';
import { WIDTH } from '../sim.ts';

// The part of the play plane that is on screen, in metres, and how far away the camera is.
export interface View { width: number; bottom: number; top: number; middle: number; distance: number }

// How much larger something at this z must be to look as large as in the play plane.
export const enlarged = ({ distance }: View, z: number): number => (distance - z) / distance;

// Puts something behind the play plane so that it looks as if it stood at x, y in it, and as large.
export function behind(object: Object3D, view: View, x: number, y: number, z: number): void {
  const further = enlarged(view, z);
  object.position.set(WIDTH / 2 + (x - WIDTH / 2) * further, view.middle + (y - view.middle) * further, z);
  object.scale.setScalar(further);
}
