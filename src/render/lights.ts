import { DirectionalLight, HemisphereLight } from 'three';

// Share of these lights that the front of a wall gives back. Measure it again if they change.
export const FRONT = 0.85;

export function createLights(): { sky: HemisphereLight; sun: DirectionalLight } {
  const sun = new DirectionalLight('#ffffff', 2.4);
  sun.position.set(-0.5, 0.9, 1);
  return { sky: new HemisphereLight('#ffffff', '#8a8a9a', 1.5), sun };
}
