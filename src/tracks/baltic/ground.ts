import * as THREE from 'three';
import { mulberry32 } from '../../util/rng';
import { PLACES } from '../baltic';
import type { Projection, Track } from '../track';
import { flat } from '../track-mesh';
import data from './data.json';
import { breaking, landHeight, offshore, swell, type Sea, type Weather } from './sea';

/** A road as it is drawn: the lap, or the boardwalk (the detour). */
export interface Lane {
  n: number;
  px: Float64Array;
  py: Float64Array;
  pz: Float64Array;
  tx: Float64Array;
  tz: Float64Array;
}

/** What a stretch of the lap is built of. */
export type Kind = 'square' | 'pier' | 'quay' | 'pontoon' | 'landing' | 'sand' | 'path';

/** The kind of every sample of the lap. */
export function kinds(t: Track): Kind[] {
  const at = (p: readonly [number, number]) => t.project(p[0], 2, p[1]).index;
  const ends: [number, Kind][] = [
    [at(PLACES.pierFrom), 'square'],
    [at(PLACES.pierTo), 'pier'],
    [at(PLACES.pontoonFrom), 'quay'],
    [at(PLACES.pontoonTo), 'pontoon'],
    [at(PLACES.sandFrom), 'landing'],
    [at(PLACES.sandTo), 'sand'],
    [t.n, 'path'],
  ];
  return Array.from({ length: t.n }, (_, i) => ends.find(([to]) => i < to)![1]);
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
const side = (l: Lane, i: number, d: number, h = 0): number[] => [
  l.px[i] + l.tz[i] * d,
  l.py[i] + h,
  l.pz[i] - l.tx[i] * d,
];

/** Distance from (x, z) to the middle of the lane (m), and the sample there. */
export function laneTable(lanes: Lane[], reach: number) {
  const CELL = 12;
  const grid = new Map<string, [Lane, number][]>();
  for (const l of lanes)
    for (let i = 0; i < l.n; i++) {
      const [cx, cz] = [Math.floor(l.px[i] / CELL), Math.floor(l.pz[i] / CELL)];
      const r = Math.ceil(reach / CELL);
      for (let a = -r; a <= r; a++)
        for (let b = -r; b <= r; b++) {
          const key = `${cx + a},${cz + b}`;
          const list = grid.get(key);
          if (list) list.push([l, i]);
          else grid.set(key, [[l, i]]);
        }
    }
  return (x: number, z: number, only?: Lane): { d: number; lane: Lane | null; i: number } => {
    let best = { d: Infinity, lane: null as Lane | null, i: 0 };
    for (const [lane, i] of grid.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`) ?? []) {
      if (only && lane !== only) continue;
      const d = Math.hypot(lane.px[i] - x, lane.pz[i] - z);
      if (d < best.d) best = { d, lane, i };
    }
    return best;
  };
}

const PLANKS = [0xb58f68, 0xa9835e, 0xbd9872, 0xb18a62, 0xa57f5b];
const BOARDWALK = [0xcaa677, 0xc09b6c, 0xd0ae82, 0xb99365];
const SETTS = [0xb9b0a6, 0xb1a89d, 0xc0b7ad];
const CONCRETE = [0xb4b6b4, 0xaeb0ae, 0xbabcba];
const WET_SAND = [0xb79a6b, 0xb19466, 0xbca071];
const PONTOON = [0xdfe4e6, 0xd3d9dc];
/** Windbreaks (parawany), the pride of every Polish beach. */
const CLOTH = [
  [0xd7263d, 0xffffff, 0x1b7fbd, 0xffffff],
  [0xf6c026, 0xe8542f, 0xf6c026, 0x7a2f8a],
  [0x1f8a5b, 0xf6f1e4, 0xf39c1f, 0xf6f1e4],
  [0x2456a6, 0xf6c026, 0xd7263d, 0xf6f1e4],
];

/**
 * The road and its edges: paved on the square, planks on the pier, concrete on the breakwater,
 * wet sand between windbreaks on the beach. The pontoon is a mesh of its own (see Pontoon).
 */
export function roads(t: Track): THREE.Mesh {
  const s = new Soup();
  const what = kinds(t);
  const way = t.detour!;
  const hw = t.halfWidth;
  const wall = t.wallOffset;
  const near = laneTable([t, way], wall + 2);
  const white = 0xfafafa;
  /** Is this place on the other road's lanes (where the two part or meet)? */
  const open = (p: number[], own: Lane) => near(p[0], p[2], own === t ? way : t).d < wall - 0.15;

  const lane = (l: Lane, closed: boolean, kindAt: (i: number) => Kind | 'boards') => {
    const last = closed ? l.n : l.n - 1;
    for (let i = 0; i < last; i++) {
      const j = (i + 1) % l.n;
      const kind = kindAt(i);
      if (kind === 'pontoon') continue;
      const pick = (list: readonly number[], k = i) => list[(k * 7 + (k >> 2)) % list.length];
      const deck =
        kind === 'pier' || kind === 'landing'
          ? pick(PLANKS)
          : kind === 'boards'
            ? pick(BOARDWALK)
            : kind === 'quay'
              ? pick(CONCRETE, i >> 2)
              : kind === 'sand'
                ? pick(WET_SAND, i >> 1)
                : pick(SETTS);
      const lift = l === t ? 0.02 : 0.035;
      s.quad(
        side(l, i, wall, lift),
        side(l, i, -wall, lift),
        side(l, j, -wall, lift),
        side(l, j, wall, lift),
        deck,
      );
      // A line along each edge of the road proper.
      if (kind !== 'sand')
        for (const e of [hw, -hw]) {
          if (open(side(l, i, e), l)) continue;
          const h = lift + 0.02;
          s.quad(
            side(l, i, e + 0.09, h),
            side(l, i, e - 0.09, h),
            side(l, j, e - 0.09, h),
            side(l, j, e + 0.09, h),
            white,
          );
        }
      for (const e of [wall, -wall]) {
        const [a, b] = [side(l, i, e), side(l, j, e)];
        if (open(a, l) || open(b, l)) continue;
        const up = (p: number[], h: number) => [p[0], p[1] + h, p[2]];
        const out = e + Math.sign(e) * 0.12;
        // The edge of the deck or of the paving, down to the ground (or to below the lowest water).
        const foot = kind === 'pier' || kind === 'boards' || kind === 'landing' ? -0.45 : -2.2;
        s.quad(
          up(a, lift),
          up(b, lift),
          up(b, foot),
          up(a, foot),
          kind === 'quay' ? 0x8f918f : kind === 'sand' ? 0xc9ad7c : 0x8a6a49,
        );
        if (kind === 'sand') {
          // Windbreaks: cloth in stripes between wooden poles.
          const cloth = CLOTH[Math.floor(i / 12) % CLOTH.length];
          const k = i % 12;
          if (k === 11) continue;
          s.quad(up(a, 0.12), up(b, 0.12), up(b, 1.25), up(a, 1.25), cloth[k % 4]);
          if (k % 3 === 0)
            s.quad(
              up(a, -0.3),
              up(side(l, i, out), -0.3),
              up(side(l, i, out), 1.5),
              up(a, 1.5),
              0x9a7448,
            );
        } else if (kind === 'quay' || kind === 'path' || kind === 'square') {
          // A low white wall with red stripes: the race's own barrier.
          const hex = Math.floor(i / 4) % 4 === 0 ? 0xd7263d : white;
          s.quad(up(a, -0.1), up(b, -0.1), up(b, 0.95), up(a, 0.95), hex);
          s.quad(
            up(a, 0.95),
            up(b, 0.95),
            up(side(l, j, out), 0.95),
            up(side(l, i, out), 0.95),
            hex,
          );
        } else {
          // White railings, as along the pier.
          for (const [lo, hi] of [
            [0.98, 1.12],
            [0.52, 0.6],
            [0.18, 0.26],
          ])
            s.quad(up(a, lo), up(b, lo), up(b, hi), up(a, hi), white);
          s.quad(
            up(a, 1.12),
            up(b, 1.12),
            up(side(l, j, out), 1.12),
            up(side(l, i, out), 1.12),
            white,
          );
          if (i % 2 === 0) {
            const q = side(l, i, e);
            const w = 0.09;
            const [fx, fz] = [l.tx[i] * w, l.tz[i] * w];
            s.quad(
              [q[0] - fx, q[1], q[2] - fz],
              [q[0] + fx, q[1], q[2] + fz],
              [q[0] + fx, q[1] + 1.12, q[2] + fz],
              [q[0] - fx, q[1] + 1.12, q[2] - fz],
              white,
            );
          }
        }
      }
    }
  };
  lane(t, true, (i) => what[i]);
  lane(way, false, () => 'boards');
  return s.mesh('road');
}

/** The piles under the pier and under the boardwalk. */
export function piles(t: Track): THREE.InstancedMesh {
  const what = kinds(t);
  const spots: [x: number, z: number, top: number, r: number][] = [];
  const row = (l: Lane, i: number, r: number, ds: number[]) => {
    for (const d of ds) {
      const [x, y, z] = side(l, i, d, -0.4);
      spots.push([x, z, y, r]);
    }
  };
  for (let i = 0; i < t.n; i += 5) {
    const under = what[i] === 'pier' || what[i] === 'landing';
    // The pier starts on the square's level, on land.
    if (under && offshore(t.px[i], t.pz[i]) > -75) row(t, i, 0.24, [-5.6, -2, 2, 5.6]);
  }
  const way = t.detour!;
  for (let i = 4; i < way.n - 20; i += 5) row(way, i, 0.17, [-5.7, 5.7]);
  const im = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(1, 1, 1, 6).translate(0, -0.5, 0),
    new THREE.MeshStandardMaterial({ color: 0x4a3a2c, flatShading: true }),
    spots.length,
  );
  im.name = 'piles';
  const m = new THREE.Matrix4();
  spots.forEach(([x, z, top, r], k) => {
    const foot = Math.min(landHeight(offshore(x, z)), 0) - 1;
    im.setMatrixAt(k, m.makeScale(r, top - foot, r).setPosition(x, top, z));
  });
  im.castShadow = true;
  return im;
}

/** The beach and the town's ground behind it. */
export function land(t: Track): THREE.Mesh {
  const STEP = 9;
  const [x0, x1, z0, z1] = [-520, 500, -780, 780];
  const nx = Math.round((x1 - x0) / STEP);
  const nz = Math.round((z1 - z0) / STEP);
  const what = kinds(t);
  const wall = t.wallOffset;
  // Only roads that lie on the ground press it down.
  const near = laneTable([t], wall + STEP * 1.5);
  const rnd = mulberry32(71);
  const pts: { p: number[]; off: number }[] = [];
  for (let b = 0; b <= nz; b++)
    for (let a = 0; a <= nx; a++) {
      const inner = a > 0 && a < nx && b > 0 && b < nz;
      const x = x0 + a * STEP + (inner ? (rnd() - 0.5) * 3 : 0);
      const z = z0 + b * STEP + (inner ? (rnd() - 0.5) * 3 : 0);
      const off = offshore(x, z);
      let y = landHeight(off) + (off < -4 && off > -70 ? (rnd() - 0.5) * 0.12 : 0);
      const { d, i } = near(x, z);
      if (d < wall + STEP * 1.5 && !['pier', 'landing', 'pontoon', 'quay'].includes(what[i]))
        y = Math.min(y, t.py[i] - (d < wall + 1 ? 0.6 : 0.25));
      pts.push({ p: [x, y, z], off });
    }
  const s = new Soup();
  const at = (a: number, b: number) => pts[b * (nx + 1) + a];
  const sand = [0xecd9ac, 0xe8d4a5, 0xf0deb4, 0xe5d09f];
  const town = [0xcdc6ba, 0xc8c0b3, 0xd2cbc0];
  for (let b = 0; b < nz; b++)
    for (let a = 0; a < nx; a++) {
      const q = [at(a, b), at(a, b + 1), at(a + 1, b + 1), at(a + 1, b)];
      if (q.every((v) => v.off > 60)) continue;
      for (const [i, j, k] of [
        [0, 1, 2],
        [0, 2, 3],
      ]) {
        const off = (q[i].off + q[j].off + q[k].off) / 3;
        const hex =
          off > -3
            ? 0xc2a676
            : off > -10
              ? 0xd6bd8b
              : off > -94
                ? sand[Math.floor(rnd() * 4)]
                : town[Math.floor(rnd() * 3)];
        s.tri(q[i].p, q[j].p, q[k].p, hex);
      }
    }
  // Lawns, where the map has parks and gardens.
  for (const ring of data.greens) {
    const shape: THREE.Vector2[] = [];
    for (let i = 0; i < ring.length; i += 2) shape.push(new THREE.Vector2(ring[i], ring[i + 1]));
    for (const f of THREE.ShapeUtils.triangulateShape(shape, [])) {
      const [a, c, d] = f.map((k) => shape[k]);
      const mid = [(a.x + c.x + d.x) / 3, (a.y + c.y + d.y) / 3];
      if (offshore(mid[0], mid[1]) > -96) continue;
      // Big triangles are cut up, so that the road can press them down too.
      lawn(s, a, c, d, near, wall, 0);
    }
  }
  return s.mesh('ground');
}

type Near = ReturnType<typeof laneTable>;
function lawn(
  s: Soup,
  a: THREE.Vector2,
  b: THREE.Vector2,
  c: THREE.Vector2,
  near: Near,
  wall: number,
  deep: number,
) {
  const longest = Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a));
  if (longest > 14 && deep < 9) {
    // Split the longest side.
    const [p, q, r] =
      longest === a.distanceTo(b) ? [a, b, c] : longest === b.distanceTo(c) ? [b, c, a] : [c, a, b];
    const m = p.clone().add(q).multiplyScalar(0.5);
    lawn(s, p, m, r, near, wall, deep + 1);
    lawn(s, m, q, r, near, wall, deep + 1);
    return;
  }
  const pts = [a, b, c].map((p) => [p.x, 3.5, p.y]);
  if (pts.some((p) => near(p[0], p[2]).d < wall + 1.5 || offshore(p[0], p[2]) > -94)) return;
  const shade = [0x7fa65a, 0x779f54, 0x86ac60];
  s.tri(pts[0], pts[1], pts[2], shade[Math.abs(Math.round(a.x + b.y)) % 3]);
}

/** The quays round the marina, with the real outline of the pier's head. */
export function quays(): THREE.Mesh {
  const s = new Soup();
  const ring = data.quays.map(([x, z]) => new THREE.Vector2(x, z));
  const TOP = 2;
  for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(ring, []))
    s.tri(
      ...([a, b, c].map((k) => [ring[k].x, TOP, ring[k].y]) as [number[], number[], number[]]),
      0xa6a8a6,
    );
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length];
    s.quad(
      [p.x, TOP, p.y],
      [q.x, TOP, q.y],
      [q.x, TOP - 0.5, q.y],
      [p.x, TOP - 0.5, p.y],
      0xc7c9c7,
    );
    s.quad([p.x, TOP - 0.5, p.y], [q.x, TOP - 0.5, q.y], [q.x, -2, q.y], [p.x, -2, p.y], 0x6f7371);
  });
  return s.mesh('quays');
}

/** The floating pontoon: a chain of white modules that rides on the swell. */
export class Pontoon {
  readonly mesh: THREE.Mesh;
  private readonly base: Float32Array;
  /** For every vertex, the sample it moves with. */
  private readonly sample: Uint16Array;
  private readonly samples: number[] = [];

  constructor(
    private readonly t: Track,
    private readonly sea: Sea,
  ) {
    const s = new Soup();
    const what = kinds(t);
    const of: number[] = [];
    const wall = t.wallOffset;
    const mark = (from: number, i: number, j: number) => {
      // Soup.quad(a, b, c, d) writes a b c, a c d: here a, b lie at sample i and c, d at j.
      for (let v = from; v < s.pos.length / 3; v += 6) of.push(i, i, j, i, j, j);
    };
    for (let i = 0; i < t.n; i++) {
      if (what[i] !== 'pontoon') continue;
      const j = i + 1;
      this.samples.push(i, j);
      const from = s.pos.length / 3;
      const module = Math.floor(i / 5);
      const joint = i % 5 === 4;
      const deck = joint ? 0x9aa3a8 : PONTOON[module % 2];
      s.quad(
        side(t, i, -wall, 0.02),
        side(t, i, wall, 0.02),
        side(t, j, wall, 0.02),
        side(t, j, -wall, 0.02),
        deck,
      );
      for (const e of [wall, -wall]) {
        const out = e + Math.sign(e) * 0.55;
        // Fat floats along both edges, orange and white like buoys.
        const hex = module % 4 === 0 ? 0xf6f6f6 : 0xf07818;
        s.quad(side(t, i, e, 0), side(t, i, e, 0.62), side(t, j, e, 0.62), side(t, j, e, 0), hex);
        s.quad(
          side(t, i, e, 0.62),
          side(t, i, out, 0.62),
          side(t, j, out, 0.62),
          side(t, j, e, 0.62),
          hex,
        );
        s.quad(
          side(t, i, out, 0.62),
          side(t, i, out, -1),
          side(t, j, out, -1),
          side(t, j, out, 0.62),
          hex,
        );
      }
      mark(from, i, j);
    }
    this.mesh = s.mesh('pontoon');
    this.mesh.frustumCulled = false;
    this.base = Float32Array.from(this.mesh.geometry.getAttribute('position').array);
    this.sample = Uint16Array.from(of);
  }

  update(time: number): void {
    const lift = new Map<number, number>();
    for (const i of this.samples) {
      if (lift.has(i)) continue;
      const { t } = this;
      const p = t.project(t.px[i], t.py[i], t.pz[i], i);
      lift.set(i, this.sea.liftAt(p, time));
    }
    const pos = this.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let v = 0; v < this.sample.length; v++)
      pos.array[v * 3 + 1] = this.base[v * 3 + 1] + lift.get(this.sample[v])!;
    pos.needsUpdate = true;
  }
}

/** Inside the breakwater the water is calm. */
function shelter(x: number, z: number): number {
  const ring = data.quays;
  // The basin lies between the head of the pier and its two arms.
  const inside = x > 478 && x < 662 && z > -236 && z < -62 && ring.length > 0;
  if (!inside) return 1;
  // Which side of the outer breakwater, from (592, -240) to (662, -120)?
  const outer = (x - 592) * 120 - (z + 240) * 70;
  // …and of the inner arm, from (482, -179) to (537, -70)?
  const inner = (x - 482) * 109 - (z + 179) * 55;
  return outer < 0 && inner > 0 ? 0.22 : 1;
}

// The Baltic is green and grey rather than blue: brackish water, and never very clear.
const DEEP = new THREE.Color(0x2a6e90);
const SHALLOW = new THREE.Color(0x7db5a0);
const STORM_DEEP = new THREE.Color(0x3b5560);
const STORM_SHALLOW = new THREE.Color(0x73806f);

/** The bay: a grid of water that rises, falls and breaks as the sea of the race does. */
export class Bay {
  readonly group = new THREE.Group();
  private readonly near: THREE.Mesh;
  private readonly far: THREE.Mesh;
  private readonly cells: { x: number; z: number; off: number; keep: number; rim: number }[] = [];
  private readonly deep = new THREE.Color();
  private readonly shallow = new THREE.Color();

  /** Where the water passes under a road: it stays below the deck, which floats on it. */
  private readonly under: { v: number; p: Projection; deck: number }[] = [];

  constructor(
    private readonly sea: Sea,
    t: Track,
  ) {
    const STEP = 8;
    const [x0, x1, z0, z1] = [96, 880, -470, 410];
    const nx = Math.round((x1 - x0) / STEP);
    const nz = Math.round((z1 - z0) / STEP);
    const pos = new Float32Array((nx + 1) * (nz + 1) * 3);
    const idx: number[] = [];
    for (let b = 0; b <= nz; b++)
      for (let a = 0; a <= nx; a++) {
        const [x, z] = [x0 + a * STEP, z0 + b * STEP];
        const edge = Math.min(x1 - x, z - z0, z1 - z);
        const rim = Math.min(1, edge / 90);
        const keep = rim * shelter(x, z);
        this.cells.push({ x, z, off: offshore(x, z), keep, rim });
        pos.set([x, 0, z], (b * (nx + 1) + a) * 3);
      }
    const what = kinds(t);
    const near = laneTable([t], t.wallOffset + STEP * 1.5);
    this.cells.forEach(({ x, z }, v) => {
      const { d, i } = near(x, z);
      if (d > t.wallOffset + STEP * 1.45 || !['quay', 'pontoon', 'landing'].includes(what[i]))
        return;
      this.under.push({ v, p: t.projectionAt((i / t.n) * t.length), deck: t.py[i] - 0.3 });
    });
    for (let b = 0; b < nz; b++)
      for (let a = 0; a < nx; a++) {
        const v = b * (nx + 1) + a;
        const corners = [v, v + nx + 1, v + nx + 2, v + 1];
        // Far up the beach the water never comes.
        if (corners.every((c) => this.cells[c].off < -110)) continue;
        if ((a + b) % 2) idx.push(v, v + nx + 1, v + nx + 2, v, v + nx + 2, v + 1);
        else idx.push(v, v + nx + 1, v + 1, v + 1, v + nx + 1, v + nx + 2);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute(
      'color',
      new THREE.BufferAttribute(new Float32Array(pos.length), 3).setUsage(THREE.DynamicDrawUsage),
    );
    g.setIndex(idx);
    const material = flat({ roughness: 0.32, metalness: 0.05 });
    this.near = new THREE.Mesh(g, material);
    this.near.name = 'sea';
    this.near.frustumCulled = false;
    this.near.receiveShadow = true;
    // The rest of the bay, up to the horizon.
    const ring = new THREE.Shape([
      new THREE.Vector2(-900, 3200),
      new THREE.Vector2(-900, -3200),
      new THREE.Vector2(4200, -3200),
      new THREE.Vector2(4200, 3200),
    ]);
    ring.holes.push(
      new THREE.Path([
        new THREE.Vector2(x0, -z0),
        new THREE.Vector2(x1, -z0),
        new THREE.Vector2(x1, -z1),
        new THREE.Vector2(x0, -z1),
      ]),
    );
    this.far = new THREE.Mesh(
      new THREE.ShapeGeometry(ring).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ roughness: 0.5 }),
    );
    this.far.name = 'open sea';
    this.group.add(this.near, this.far);
  }

  update(time: number, w: Weather): void {
    const { sea, deep, shallow } = this;
    deep.lerpColors(DEEP, STORM_DEEP, w.clouds);
    shallow.lerpColors(SHALLOW, STORM_SHALLOW, w.clouds);
    const amp = sea.amp;
    const total = amp[0] + amp[1] + amp[2];
    const pos = this.near.geometry.getAttribute('position').array as Float32Array;
    const col = this.near.geometry.getAttribute('color').array as Float32Array;
    this.cells.forEach(({ x, z, off, keep, rim }, v) => {
      const bed = landHeight(off);
      const depth = w.level - bed;
      const surf = breaking(depth, total);
      const wave = keep > 0 ? swell(x, z, time, amp) * keep * surf : 0;
      const y = w.level + wave + (off < 25 ? sea.runUp(z, time) * (1 - Math.max(0, off) / 25) : 0);
      pos[v * 3 + 1] = y;
      // Foam: along the waterline, on breaking waves, and on the crests of a storm.
      const thin = y - bed;
      const edge = Math.max(0, 0.75 - Math.abs(thin - 0.02) * 5);
      const crest = Math.max(0, (wave / Math.max(0.35, total * surf) - 0.45) * 1.6);
      const foam = Math.min(1, edge + crest * (surf < 1 ? Math.min(1, w.waves) : w.storm * 0.75));
      const f = Math.max(1 - rim, Math.min(1, Math.max(0, depth) / 3.2));
      col[v * 3] = shallow.r + (deep.r - shallow.r) * f + (0.95 - deep.r) * foam;
      col[v * 3 + 1] = shallow.g + (deep.g - shallow.g) * f + (0.97 - deep.g) * foam;
      col[v * 3 + 2] = shallow.b + (deep.b - shallow.b) * f + (0.98 - deep.b) * foam;
    });
    for (const { v, p, deck } of this.under)
      pos[v * 3 + 1] = Math.min(pos[v * 3 + 1], deck + sea.liftAt(p, time));
    this.near.geometry.getAttribute('position').needsUpdate = true;
    this.near.geometry.getAttribute('color').needsUpdate = true;
    this.far.position.y = w.level - 0.05;
    (this.far.material as THREE.MeshStandardMaterial).color.copy(deep);
  }
}
