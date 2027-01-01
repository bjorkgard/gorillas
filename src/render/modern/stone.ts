// The stone that is thrown: a rock with a dark rim.
import { BackSide, BufferAttribute, IcosahedronGeometry, MathUtils, Mesh, MeshBasicMaterial, MeshLambertMaterial, Vector3 } from 'three';
import { random } from '../../sim.ts';
import { patch } from './surface.ts';

const COLOR = '#e6dfd2';
const RADIUS = 1.5;
const CUTS = 17;
// In the evening the sky is often neither much darker than the stone nor much brighter than a thin rim.
const RIM = 1.7;

// A boulder: a ball from which planes have cut pieces off.
function createRock(): IcosahedronGeometry {
  const next = random(23);
  const cuts = Array.from({ length: CUTS }, (_, i) => {
    // Evenly around it, then moved a little.
    const up = 1 - (2 * i + 1) / CUTS;
    const around = i * 2.39996;
    const flat = Math.sqrt(1 - up * up);
    const normal = new Vector3(flat * Math.cos(around), up, flat * Math.sin(around));
    return { normal: normal.add(new Vector3(next(), next(), next()).subScalar(0.5).multiplyScalar(0.5)).normalize(), away: RADIUS * (0.755 + 0.12 * next()) };
  });
  const rock = new IcosahedronGeometry(1, 5);
  const { position } = rock.attributes;
  const shades = new Float32Array(position.count * 3);
  const point = new Vector3();
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i).normalize();
    const { x, y, z } = point;
    const bumps = Math.sin(x * 9 + y * 4) * Math.sin(y * 11 - z * 5) * Math.sin(z * 8 + x * 6);
    const far = Math.min(RADIUS, ...cuts.map(({ normal, away }) => away / Math.max(0.01, normal.dot(point)))) + bumps * 0.05;
    position.setXYZ(i, x * far, y * far, z * far);
    shades.fill(MathUtils.clamp(1 + bumps * 0.35 + 0.12 * Math.sin(y * 7 + x * 3), 0.6, 1.25), i * 3, i * 3 + 3);
  }
  rock.setAttribute('color', new BufferAttribute(shades, 3));
  rock.computeVertexNormals();
  return rock;
}

// Pale with a dark rim, like that of Old school, so that it can be seen against every sky and wall.
export class Rock extends Mesh<IcosahedronGeometry, MeshLambertMaterial> {
  constructor() {
    super(createRock(), new MeshLambertMaterial({ color: COLOR, vertexColors: true, flatShading: true }));
    // Its own light in the dark leaves the shape to be seen.
    patch(this.material, 'rock', {}, [], [['emissivemap_fragment', 'totalEmissiveRadiance *= (.86 + .16 * normal.y + .08 * normal.x) * (.7 + .3 * vColor.r);']]);
    this.castShadow = this.receiveShadow = true;
    const rim = new Mesh(this.geometry, new MeshBasicMaterial({ color: '#000000', side: BackSide }));
    rim.scale.setScalar(RIM);
    this.add(rim);
  }

  // Gives it light of its own in the dark, as a share of its colour.
  shine(share: number): void {
    this.material.emissive.set(COLOR).multiplyScalar(share);
  }
}
