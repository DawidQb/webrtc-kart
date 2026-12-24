import * as THREE from 'three';
import { laneTable, side, Soup } from '../soup';
import {
  buildRoadTerrain,
  gridAxis,
  smooth,
  terrainMesh,
  type GridSpec,
  type Terrain,
} from '../terrain';
import type { Track } from '../track';

type Ring = readonly (readonly [number, number])[];

/** Coastlines (x, z). The road leaves them only over bridges, causeways and the ferry. */
export const ISLANDS: Record<string, Ring> = {
  malta: [
    // Valletta's peninsula, between its two harbours.
    [18, -112],
    [20, -66],
    [70, -56],
    [140, -56],
    [220, -50],
    [282, -34],
    [286, 20],
    [262, 46],
    [262, 118],
    [288, 140],
    [310, 168],
    [309, 215],
    [303, 250],
    [310, 280],
    // Marsaxlokk's bay.
    [327, 308],
    [331, 352],
    [315, 394],
    [282, 416],
    [244, 419],
    // The Blue Grotto.
    [214, 428],
    [196, 438],
    [178, 434],
    [160, 440],
    [140, 443],
    [112, 440],
    [90, 452],
    [72, 455],
    // The south-western cliffs.
    [40, 440],
    [8, 438],
    [-26, 447],
    [-60, 462],
    [-98, 468],
    [-142, 461],
    [-184, 438],
    [-226, 412],
    [-300, 404],
    [-382, 330],
    [-402, 230],
    [-366, 130],
    [-334, 62],
    [-304, 20],
    [-300, -20],
    // Anchor Bay, below Popeye Village.
    [-304, -52],
    [-314, -80],
    [-334, -95],
    [-362, -97],
    [-400, -112],
    [-426, -142],
    [-428, -192],
    [-410, -228],
    [-392, -254],
    [-382, -282],
    [-384, -306],
    [-387, -344],
    [-354, -348],
    [-338, -300],
    [-326, -262],
    [-324, -210],
    [-318, -160],
    [-290, -134],
    [-240, -110],
    [-190, -80],
    [-150, -96],
    [-128, -160],
    [-110, -240],
    [-104, -330],
    [-116, -400],
    [-122, -462],
    [-104, -492],
    // St Julian's and Sliema.
    [-80, -480],
    [-46, -456],
    [-13, -418],
    [-7, -384],
    [6, -356],
    [34, -343],
    [74, -328],
    [106, -292],
    [118, -248],
    [123, -206],
    [123, -166],
    [112, -146],
    [84, -148],
    [40, -166],
    [0, -164],
    [-40, -146],
    [-52, -122],
    [-28, -108],
  ],
  angelo: [
    [366, 196],
    [392, 172],
    [452, 178],
    [474, 214],
    [456, 262],
    [400, 268],
    [368, 240],
  ],
  gozo: [
    [-376, -424],
    [-418, -422],
    [-444, -452],
    [-484, -442],
    [-546, -430],
    [-616, -440],
    [-690, -462],
    [-742, -494],
    [-742, -556],
    [-742, -594],
    [-735, -632],
    [-716, -668],
    [-680, -688],
    [-640, -712],
    [-598, -716],
    [-556, -712],
    [-512, -712],
    [-466, -704],
    [-420, -682],
    [-372, -654],
    [-356, -622],
    [-372, -588],
    [-374, -540],
    [-372, -480],
  ],
  comino: [
    [-262, -584],
    [-216, -548],
    [-176, -526],
    [-134, -540],
    [-140, -596],
    [-190, -636],
    [-246, -632],
  ],
  cominotto: [
    [-300, -548],
    [-262, -512],
    [-240, -486],
    [-262, -462],
    [-300, -482],
    [-318, -520],
  ],
};

/** The Blue Lagoon: white sand under shallow water. */
export const LAGOON = { x: -243, z: -538, r: 84 };

/** Metres from the coast: positive on land. */
export function inland(x: number, z: number): number {
  let best = -Infinity;
  for (const ring of Object.values(ISLANDS)) {
    let inside = false;
    let d = Infinity;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, zi] = ring[i];
      const [xj, zj] = ring[j];
      if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
      const [ex, ez] = [xj - xi, zj - zi];
      const f = Math.min(1, Math.max(0, ((x - xi) * ex + (z - zi) * ez) / (ex * ex + ez * ez)));
      d = Math.min(d, Math.hypot(xi + ex * f - x, zi + ez * f - z));
    }
    best = Math.max(best, inside ? d : -d);
  }
  return best;
}

/** Heights that the road does not tell: hills, headlands, the citadel's rock (x, z, height). */
const HILLS: readonly (readonly [number, number, number, number])[] = [
  // Mdina's hill, seen from afar, and the ridge behind Dingli.
  [-160, 235, 37, 3],
  [-300, 250, 30, 2],
  [-310, 340, 30, 2],
  [-120, 330, 27, 2],
  [0, 330, 15, 2],
  [120, 300, 9, 2],
  [120, 120, 13, 2],
  [0, 120, 16, 2],
  [-60, 230, 24, 2],
  // The Red Tower's ridge.
  [-372, -178, 21, 3],
  // The citadel's rock.
  [-537, -521, 35, 9],
  [-650, -480, 20, 2],
  [-440, -480, 11, 2],
  // Cliffs behind the Window and the inland sea.
  [-690, -590, 16, 4],
  [-600, -620, 13, 2],
  [-470, -610, 11, 2],
  // Rocks above the Grotto.
  [140, 410, 17, 3],
  [180, 400, 13, 2],
  // Fort St Angelo's rock, Comino, Cominotto.
  [420, 220, 7, 8],
  [-190, -590, 15, 6],
  [-285, -500, 9, 5],
  // Behind St Julian's and Sliema.
  [-60, -350, 9, 2],
  [40, -250, 9, 2],
];

export const GRID: GridSpec = {
  minX: -1900,
  minZ: -1800,
  size: 3400,
  step: 7,
  grow: 1.45,
  maxStep: 260,
  inner: { minX: -770, maxX: 490, minZ: -735, maxZ: 490 },
};

export type Kind =
  'street' | 'quay' | 'causeway' | 'country' | 'cliff' | 'bridge' | 'ferry' | 'lagoon' | 'prom';

/** What the lap runs over, by lap distance: up to each fraction, this. */
const STRETCHES: readonly (readonly [number, Kind])[] = [
  [0.075, 'street'],
  [0.17, 'quay'],
  [0.206, 'causeway'],
  [0.285, 'cliff'],
  [0.4, 'street'],
  [0.425, 'country'],
  [0.445, 'quay'],
  [0.499, 'country'],
  [0.5095, 'quay'],
  [0.5222, 'ferry'],
  [0.535, 'causeway'],
  [0.63, 'country'],
  [0.7, 'cliff'],
  [0.753, 'country'],
  [0.7775, 'causeway'],
  [0.812, 'lagoon'],
  [0.832, 'causeway'],
  [0.925, 'prom'],
  [0.975, 'bridge'],
  [1, 'street'],
];

export function kindAt(t: Track, s: number): Kind {
  const f = t.wrapS(s) / t.length;
  return STRETCHES.find(([to]) => f < to)![1];
}

/** Is the road at this sample carried over the water? */
export function afloat(t: Track, i: number): boolean {
  return inland(t.px[i], t.pz[i]) < t.wallOffset + 1.5;
}

/** The ground as nature (and the builders of Malta) left it, before the road was laid. */
export function landscape(t: Track): (x: number, z: number) => number {
  const pts: [number, number, number, number][] = HILLS.map((h) => [...h]);
  for (let i = 0; i < t.n; i += 24) if (!afloat(t, i)) pts.push([t.px[i], t.pz[i], t.py[i], 1]);
  const near = laneTable([t], 26);
  /** Beside a causeway or a bridge the cliffs keep clear of the road. */
  const cap = (x: number, z: number, h: number) => {
    const { d, i, lane } = near(x, z);
    if (!lane || !afloat(t, i)) return h;
    return Math.min(h, t.py[i] - 0.9 + Math.max(0, d - t.wallOffset - 4.5) * 1.8);
  };
  return (x, z) => {
    const e = inland(x, z);
    // The sea bed: a shelf, then ever deeper; white sand in the lagoon.
    const bed = -1.3 + Math.max(-15, e * 0.16);
    const near = Math.hypot(x - LAGOON.x, z - LAGOON.z);
    const shelf = near < LAGOON.r + 50 ? smooth(LAGOON.r + 50, LAGOON.r - 20, near) : 0;
    const sea = bed + (-0.95 - bed) * shelf;
    if (e < -3) return sea;
    let sum = 0;
    let weight = 0;
    for (const [px, pz, h, w] of pts) {
      const d2 = (px - x) ** 2 + (pz - z) ** 2 + 30;
      const k = w / (d2 * d2);
      sum += h * k;
      weight += k;
    }
    // Rolling ground, more so far from the coast.
    const roll = Math.sin(x * 0.041 + 1) * Math.cos(z * 0.037) * smooth(12, 60, e);
    const top = sum / weight + roll * 1.6;
    // Low shores run into the water, high ones break off as cliffs.
    return cap(x, z, sea + (top - sea) * smooth(-3, Math.max(3, 9 - top * 0.12), e));
  };
}

export function buildLand(t: Track): Terrain {
  return buildRoadTerrain(t, GRID, landscape(t), {
    keep: (i) => afloat(t, i),
    flat: 1.2,
    blend: 14,
    reach: 30,
  });
}

/** Honey-coloured limestone, dry grass and garrigue, terraced fields, sand under water. */
export function landMesh(t: Track, terrain: Terrain): THREE.Mesh {
  const near = laneTable([t], 26);
  const [rock, cliff, dry, green, field, sand, deep, town] = [
    0xdcc596, 0xcbb07c, 0xc9b471, 0x9aa35c, 0xc79f63, 0xe2d2a4, 0x5f8fa0, 0xd9c8a2,
  ].map((h) => new THREE.Color(h));
  const mesh = terrainMesh(terrain, (x, y, z, out) => {
    const e = inland(x, z);
    if (y < -0.4) {
      out.copy(sand).lerp(deep, smooth(-1.6, -7, y));
      return;
    }
    if (e < 9) {
      out.copy(rock).lerp(cliff, smooth(3, 16, y));
      return;
    }
    const { d, i } = near(x, z);
    const kind = d < 26 ? kindAt(t, t.sAt(i)) : null;
    if (kind === 'street' || kind === 'prom' || kind === 'quay') {
      out.copy(town);
      return;
    }
    const patch = Math.sin(x * 0.053 + Math.sin(z * 0.031) * 2) + Math.cos(z * 0.061 + x * 0.017);
    if (patch > 0.75) out.copy(green);
    else if (patch < -0.9) out.copy(field);
    else out.copy(dry).lerp(rock, smooth(0.2, -0.6, patch));
  });
  return mesh;
}

/** The sea: clear, so that the bed shows through where it is shallow. */
export class Water {
  readonly mesh: THREE.Mesh;
  private readonly base: Float32Array;
  /** How much each vertex moves: not at all in the shallows. */
  private readonly swell: Float32Array;

  constructor(terrain: Terrain) {
    const spec = { ...GRID, step: 17 };
    const xs = gridAxis(spec, GRID.minX, GRID.minX + GRID.size, GRID.inner.minX, GRID.inner.maxX);
    const zs = gridAxis(spec, GRID.minZ, GRID.minZ + GRID.size, GRID.inner.minZ, GRID.inner.maxZ);
    const n = xs.length;
    const pos = new Float32Array(n * zs.length * 3);
    const col = new Float32Array(n * zs.length * 4);
    this.swell = new Float32Array(n * zs.length);
    const deepOf = new Float32Array(n * zs.length);
    const c = new THREE.Color();
    const [shallow, mid, deep] = [0x22c2cc, 0x1a9fc0, 0x0d5e97].map((h) => new THREE.Color(h));
    for (let a = 0; a < zs.length; a++)
      for (let b = 0; b < n; b++) {
        const v = a * n + b;
        const depth = -terrain.heightAt(xs[b], zs[a]);
        deepOf[v] = depth;
        pos.set([xs[b], 0, zs[a]], v * 3);
        c.copy(shallow)
          .lerp(mid, smooth(0.8, 3.6, depth))
          .lerp(deep, smooth(3, 13, depth));
        col.set([c.r, c.g, c.b, 0.58 + 0.34 * smooth(0.3, 7, depth)], v * 4);
        this.swell[v] = 0.24 * smooth(1.2, 5, depth);
      }
    const idx: number[] = [];
    for (let a = 0; a < zs.length - 1; a++)
      for (let b = 0; b < n - 1; b++) {
        const v = a * n + b;
        // No water inside the land.
        if ([v, v + 1, v + n, v + n + 1].every((q) => deepOf[q] < -2)) continue;
        idx.push(v, v + n, v + 1, v + 1, v + n, v + n + 1);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 4));
    g.setIndex(idx);
    this.base = pos.slice();
    this.mesh = new THREE.Mesh(
      g,
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        flatShading: true,
        transparent: true,
        depthWrite: false,
        roughness: 0.32,
        metalness: 0.05,
      }),
    );
    this.mesh.name = 'sea';
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1;
  }

  update(time: number): void {
    const at = this.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const p = at.array;
    for (let v = 0, i = 0; v < this.swell.length; v++, i += 3) {
      const a = this.swell[v];
      if (a === 0) continue;
      const [x, z] = [this.base[i], this.base[i + 2]];
      p[i + 1] = a * (Math.sin(x * 0.09 + time * 1.1) + Math.sin(z * 0.11 - time * 0.9 + x * 0.03));
    }
    at.needsUpdate = true;
  }
}

const LOOK: Record<Kind, { deck: readonly number[]; line: number | null; shoulder: number }> = {
  street: { deck: [0xb9ab90, 0xb1a388, 0xc0b297], line: null, shoulder: 0xd6c6a0 },
  quay: { deck: [0x8d8a84, 0x898680], line: 0xffffff, shoulder: 0xc9bda2 },
  causeway: { deck: [0xb2ab9c, 0xaaa394], line: 0xffffff, shoulder: 0xc6bda9 },
  country: { deck: [0x86817a, 0x827d76], line: 0xffffff, shoulder: 0xcfb884 },
  cliff: { deck: [0x928a7d, 0x8d8578], line: 0xffffff, shoulder: 0xd8c491 },
  bridge: { deck: [0x96918a, 0x918c85], line: 0xffffff, shoulder: 0xd9c9a4 },
  ferry: { deck: [0x3f7d6b, 0x3b7665], line: 0xf6c026, shoulder: 0x2f6354 },
  lagoon: { deck: [0xdccb9c, 0xd6c492, 0xe0d0a4], line: null, shoulder: 0xe0d0a4 },
  prom: { deck: [0x7f7d7a, 0x7b7976], line: 0xffffff, shoulder: 0xc9bfae },
};

/** The road, its edges and what stands along them: dry stone walls, railings, buoys, bulwarks. */
export function roads(t: Track): THREE.Mesh {
  const s = new Soup();
  const hw = t.halfWidth;
  const wall = t.wallOffset;
  const stone = [0xe0cb98, 0xd4bd88, 0xe6d3a5, 0xccb47e];
  const up = (p: number[], h: number) => [p[0], p[1] + h, p[2]];
  for (let i = 0; i < t.n; i++) {
    const j = (i + 1) % t.n;
    const kind = kindAt(t, t.sAt(i));
    const look = LOOK[kind];
    const over = afloat(t, i);
    s.quad(
      side(t, i, hw, 0.02),
      side(t, i, -hw, 0.02),
      side(t, j, -hw, 0.02),
      side(t, j, hw, 0.02),
      look.deck[(i * 7 + (i >> 2)) % look.deck.length],
    );
    // Centre dashes.
    if (look.line !== null && Math.floor(i / 3) % 2 === 0)
      s.quad(
        side(t, i, 0.14, 0.035),
        side(t, i, -0.14, 0.035),
        side(t, j, -0.14, 0.035),
        side(t, j, 0.14, 0.035),
        look.line,
      );
    const bend = t.curvatureRadius(i, 6) < 45 && kind !== 'lagoon' && kind !== 'street';
    for (const e of [1, -1]) {
      s.quad(
        side(t, i, e * hw, 0.02),
        side(t, i, e * wall, 0.02),
        side(t, j, e * wall, 0.02),
        side(t, j, e * hw, 0.02),
        look.shoulder,
      );
      if (bend) {
        const hex = Math.floor(i / 2) % 2 ? 0xcf142b : 0xffffff;
        s.quad(
          side(t, i, e * (hw - 0.45), 0.045),
          side(t, i, e * (hw + 0.1), 0.045),
          side(t, j, e * (hw + 0.1), 0.045),
          side(t, j, e * (hw - 0.45), 0.045),
          hex,
        );
      }
      const [a, b] = [side(t, i, e * wall), side(t, j, e * wall)];
      const out = (k: number, by: number, h = 0) => side(t, k, e * (wall + by), h);
      // The road's own flank, down into the ground or below the deck.
      const foot = kind === 'ferry' ? -3 : over ? -1.1 : -1.4;
      s.quad(
        up(a, 0.02),
        up(b, 0.02),
        up(b, foot),
        up(a, foot),
        kind === 'ferry' ? 0xf4f6f7 : 0xbca878,
      );
      if (kind === 'lagoon') {
        // A line of floats, red and white.
        if (i % 2) continue;
        const hex = Math.floor(i / 2) % 2 ? 0xffffff : 0xe2382d;
        const w = 0.32;
        const top = 0.42 - t.py[i];
        const [fx, fz] = [t.tx[i] * 0.55, t.tz[i] * 0.55];
        const [sx, sz] = [t.tz[i] * w, -t.tx[i] * w];
        const ring = [
          [a[0] - fx, a[2] - fz],
          [a[0] + sx, a[2] + sz],
          [a[0] + fx, a[2] + fz],
          [a[0] - sx, a[2] - sz],
        ];
        ring.forEach(([x, z], q) => {
          const [x2, z2] = ring[(q + 1) % 4];
          s.tri([x, 0.02, z], [x2, 0.02, z2], [a[0], a[1] + top, a[2]], hex);
        });
        continue;
      }
      if (kind === 'prom' || kind === 'causeway' || kind === 'quay') {
        // Railings: white by the harbours, blue in Sliema.
        const hex = kind === 'prom' ? 0x2f77b5 : 0xf5f5f0;
        for (const [lo, hi] of [
          [0.92, 1.08],
          [0.46, 0.56],
        ])
          s.quad(up(a, lo), up(b, lo), up(b, hi), up(a, hi), hex);
        s.quad(up(a, 1.08), up(b, 1.08), out(j, 0.12, 1.08), out(i, 0.12, 1.08), hex);
        if (i % 3 === 0) {
          const [fx, fz] = [t.tx[i] * 0.09, t.tz[i] * 0.09];
          s.quad(
            [a[0] - fx, a[1], a[2] - fz],
            [a[0] + fx, a[1], a[2] + fz],
            [a[0] + fx, a[1] + 1.08, a[2] + fz],
            [a[0] - fx, a[1] + 1.08, a[2] - fz],
            hex,
          );
        }
        continue;
      }
      if (kind === 'ferry') {
        const hex = 0xf4f6f7;
        s.quad(up(a, 0), up(b, 0), up(b, 1.5), up(a, 1.5), hex);
        s.quad(up(a, 1.5), up(b, 1.5), out(j, 0.3, 1.5), out(i, 0.3, 1.5), 0x1d4f91);
        continue;
      }
      // Walls of rough stone; the race's red and white on the outside of bends.
      const outer = t.curvatureRadius(i, 8) < 60 && kind !== 'street';
      const h = kind === 'street' ? 0.85 : 0.95 + 0.12 * Math.sin(i * 1.7) * Math.sin(i * 0.6);
      const h2 =
        kind === 'street' ? 0.85 : 0.95 + 0.12 * Math.sin((i + 1) * 1.7) * Math.sin((i + 1) * 0.6);
      const hex =
        outer && Math.floor(i / 4) % 2
          ? Math.floor(i / 8) % 2
            ? 0xcf142b
            : 0xffffff
          : stone[(i * 5 + (e > 0 ? 1 : 0)) % 4];
      s.quad(up(a, -0.1), up(b, -0.1), up(b, h2), up(a, h), hex);
      s.quad(up(a, h), up(b, h2), out(j, 0.45, h2), out(i, 0.45, h), hex);
      s.quad(out(i, 0.45, h), out(j, 0.45, h2), out(j, 0.45, -1.2), out(i, 0.45, -1.2), hex);
    }
  }
  return s.mesh('road');
}
