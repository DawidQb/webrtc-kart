import * as THREE from 'three';
import { flat } from './track-mesh';

/** A road as it is drawn: the lap, or the boardwalk (the detour). */
export interface Lane {
  n: number;
  px: Float64Array;
  py: Float64Array;
  pz: Float64Array;
  tx: Float64Array;
  tz: Float64Array;
}

/** Triangles with a colour each, gathered into one mesh. */
export class Soup {
  readonly pos: number[] = [];
  readonly col: number[] = [];
  private readonly c = new THREE.Color();

  tri(a: number[], b: number[], c: number[], hex: number): void {
    this.c.setHex(hex);
    for (const p of [a, b, c]) {
      this.pos.push(p[0], p[1], p[2]);
      this.col.push(this.c.r, this.c.g, this.c.b);
    }
  }

  /** A quad a-b-c-d (in order round its edge). */
  quad(a: number[], b: number[], c: number[], d: number[], hex: number): void {
    this.tri(a, b, c, hex);
    this.tri(a, c, d, hex);
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.computeVertexNormals();
    return g;
  }

  mesh(name: string, material: THREE.Material = flat({ side: THREE.DoubleSide })): THREE.Mesh {
    const m = new THREE.Mesh(this.geometry(), material);
    m.name = name;
    m.receiveShadow = true;
    return m;
  }
}

/** The point `d` metres to the left of sample i, `h` above the road. */
export const side = (l: Lane, i: number, d: number, h = 0): number[] => [
  l.px[i] + l.tz[i] * d,
  l.py[i] + h,
  l.pz[i] - l.tx[i] * d,
];

/** Distance from (x, z) to the middle of the lane (m), and the sample there. */
export function laneTable(lanes: Lane[], reach: number) {
  const CELL = 12;
  // (Numbers in pairs, which lane and which sample: a pair of its own for each takes far more room.)
  const grid = new Map<string, number[]>();
  lanes.forEach((l, lane) => {
    for (let i = 0; i < l.n; i++) {
      const [cx, cz] = [Math.floor(l.px[i] / CELL), Math.floor(l.pz[i] / CELL)];
      const r = Math.ceil(reach / CELL);
      for (let a = -r; a <= r; a++)
        for (let b = -r; b <= r; b++) {
          const key = `${cx + a},${cz + b}`;
          const list = grid.get(key);
          if (list) list.push(lane, i);
          else grid.set(key, [lane, i]);
        }
    }
  });
  return (x: number, z: number, only?: Lane): { d: number; lane: Lane | null; i: number } => {
    let best = { d: Infinity, lane: null as Lane | null, i: 0 };
    const here = grid.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`) ?? [];
    for (let k = 0; k < here.length; k += 2) {
      const lane = lanes[here[k]];
      if (only && lane !== only) continue;
      const i = here[k + 1];
      const d = Math.hypot(lane.px[i] - x, lane.pz[i] - z);
      if (d < best.d) best = { d, lane, i };
    }
    return best;
  };
}
