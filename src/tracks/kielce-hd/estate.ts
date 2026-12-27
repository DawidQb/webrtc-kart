import * as THREE from 'three';
import { mulberry32 } from '../../util/rng';
import { KIELCE } from '../kielce-real/town';
import { sideRoads } from '../real-town/life';
import type { TownMap, TreeKind } from '../real-town/map';
import { beam } from '../real-town/masonry';
import { bounds, freeGround, squares } from '../real-town/place';
import { contains, type P2 } from '../real-town/roof';
import type { Town } from '../real-town/spec';
import type { RealTerrain } from '../real-town/terrain';
import type { Track } from '../track';
import { lapFinder, type HdMasonry } from './masonry';
import { hash } from './relief';
import { shrub } from './trees';

/**
 * What stands between the blocks of Słoneczne Wzgórze: lawns, trees, shrubs under the windows,
 * benches at the doors, frames to beat carpets on, and the playgrounds that the map knows.
 */

/** The estate on both sides of ulica Orzeszkowej, and the gardens beside it. */
const ESTATE: P2[] = [
  [1225, -1700],
  [1225, -1880],
  [1300, -2028],
  [1900, -2028],
  [1900, -1640],
  [1850, -1540],
  [1640, -1480],
  [1500, -1500],
  [1400, -1600],
];

/** From the bend by the school one sees the church's tower: nothing invented stands in between. */
const VIEW: P2[] = [
  [1728, -1966],
  [1505, -1846],
  [1531, -1768],
];

const ringOf = (o: Float32Array): P2[] =>
  Array.from({ length: o.length / 2 }, (_, i): P2 => [o[i * 2], o[i * 2 + 1]]);

/** The map's areas, and lawns under all that is on the estate. */
export const estateGround = (): ReturnType<TownMap['ground']> => [
  { kind: 'g', ring: Float32Array.from(ESTATE.flat()) },
  ...KIELCE.map.ground(),
];

/** No tree or shrub grows here: car parks, squares, playgrounds, pitches. */
function hardGround(): (x: number, z: number) => boolean {
  const find = squares(
    KIELCE.map
      .ground()
      .filter((g) => 'zaystib'.includes(g.kind))
      .map((g) => ({ ring: ringOf(g.ring), box: bounds(ringOf(g.ring)) }))
      .filter(({ ring }) => ring.some((p) => contains(ESTATE, p))),
  );
  return (x, z) => find(x, z, 1.5, ({ ring }) => contains(ring, [x, z]));
}

type Line = { width: number; p: P2[] };
const streets = (): Line[] =>
  KIELCE.map.roads().map(({ width, line }) => ({ width, p: ringOf(line) }));
/** The lap with its pavements and the cars behind them (m wide). */
const lap = (width: number): Line => {
  const p = KIELCE.map.lap.map(([x, , z]): P2 => [x, z]);
  return { width, p: [...p, p[0]] };
};

/** Is the point on one of the lines, or not `more` metres beside it? */
function trodden(lines: Line[]): (x: number, z: number, more: number) => boolean {
  const widest = Math.max(...lines.map((l) => l.width)) / 2;
  const find = squares(
    lines.flatMap(({ width, p }) =>
      p.slice(1).map((b, i) => ({ a: p[i], b, w: width / 2, box: bounds([p[i], b]) })),
    ),
  );
  return (x, z, more) =>
    find(x, z, widest + more, ({ a, b, w }) => {
      const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
      const k = ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1);
      const f = Math.max(0, Math.min(1, k));
      return Math.hypot(a[0] + dx * f - x, a[1] + dz * f - z) < w + more;
    });
}

/** What people plant between blocks of flats, and how tall it gets (hundredths of the usual). */
const PLANTED: [kind: TreeKind, from: number, to: number][] = [
  ['birch', 45, 75],
  ['park', 40, 70],
  ['birch', 35, 60],
  ['lime', 30, 55],
  ['conifer', 30, 60],
  ['broadleaf', 35, 65],
  ['park', 30, 50],
];

let planted: Town['trees'] | null = null;

/** The map's trees come from the air and miss the young ones: more of them on the lawns. */
export function estateTrees(): Town['trees'] {
  if (planted) return planted;
  const { map } = KIELCE;
  const [hard, path] = [hardGround(), trodden([...streets(), lap(24)])];
  const near = map.buildings().map((b) => ({ ...b, dist: 0 }));
  const free = freeGround(Object.create(map, { buildings: { value: () => near } }) as TownMap);
  const { count, pos } = map.trees();
  const others = new Set<string>();
  const key = (x: number, z: number) => `${Math.floor(x / 5)},${Math.floor(z / 5)}`;
  for (let i = 0; i < count; i++) others.add(key(pos[i * 2], pos[i * 2 + 1]));
  const crowded = (x: number, z: number) =>
    [-5, 0, 5].some((a) => [-5, 0, 5].some((b) => others.has(key(x + a, z + b))));
  const rnd = mulberry32(5601);
  const [x0, x1, z0, z1] = bounds(ESTATE);
  planted = [];
  for (let u = x0; u < x1; u += 9)
    for (let v = z0; v < z1; v += 9) {
      const [a, b, c, d] = [rnd(), rnd(), rnd(), rnd()];
      const [x, z] = [u + a * 7, v + b * 7];
      if (c > 0.42 || !contains(ESTATE, [x, z]) || hard(x, z) || path(x, z, 2)) continue;
      if (contains(VIEW, [x, z]) || crowded(x, z) || !free(x, z, 5)) continue;
      const [kind, from, to] = PLANTED[Math.floor(d * PLANTED.length)];
      planted.push([x, z, kind, Math.round(from + (to - from) * (c / 0.42))]);
    }
  return planted;
}

const STEEL = 0x6f7678;
const PLANK = 0x9a6b42;

/** Benches and bins at the doors, carpet frames, playgrounds; gives where shrubs grow. */
export function buildEstate(m: HdMasonry, t: Track, town: Town, terrain: RealTerrain): Shrub[] {
  const road = sideRoads(town, t);
  const [hard, path] = [hardGround(), trodden(streets())];
  const find = lapFinder(t, 130);
  const ground = (x: number, z: number) => terrain.heightAt(x, z);
  /** Off the lap, its pavement and the cars there, and out of the way of everybody else. */
  const open = (x: number, z: number, r: number) => {
    const lap = find(x, z);
    return !!lap && lap.d > t.wallOffset + 4 + r && !m.blocked(x, z, r) && !road([x, z], r);
  };
  const shrubs: Shrub[] = [];
  m.lacquer = true;
  for (const { kind, x, z, nx, nz } of m.yards) {
    const [ex, ez] = [nz, -nx];
    const at = (u: number, out: number): P2 => [x + ex * u + nx * out, z + ez * u + nz * out];
    const luck = hash(Math.round(x * 3), Math.round(z * 3));
    if (kind === 's') {
      const a = Math.atan2(ez, ex);
      const [bx, bz] = at(2.9, 1.5);
      if (!open(bx, bz, 0.9)) continue;
      m.goto(bx, bz, true);
      bench(m, [bx, ground(bx, bz), bz], a);
      const [cx, cz] = at(4.3, 1.4);
      m.box(cx, ground(cx, cz), cz, [0.36, 0.85, 0.36], a, 'plaster', 0x4c5a50);
      m.busy.push([bx, bz, 1], [cx, cz, 0.4]);
      // Every third staircase has its frame for beating carpets, off on the lawn.
      const [fx, fz] = at(-7, 9);
      if (luck > 0.34 || !open(fx, fz, 1.8) || hard(fx, fz) || path(fx, fz, 1.5)) continue;
      carpetFrame(m, [fx, ground(fx, fz), fz], [ex, ez]);
      m.busy.push([fx, fz, 1.6]);
    } else {
      // A bed runs along the wall, with gaps.
      const n = luck < 0.2 ? 0 : luck < 0.6 ? 2 : 3;
      for (let k = 0; k < n; k++) {
        const w = hash(luck * 99, k, 3);
        const [px, pz] = at(((k + 0.5) / n - 0.5) * 3 + (w - 0.5) * 0.5, 1.15 + w * 0.7);
        if (!open(px, pz, 0.6) || path(px, pz, 0.5) || hard(px, pz)) continue;
        const tall = kind === 'b' ? 1.1 + w * 1.3 : 0.7 + w * 0.6;
        shrubs.push({ at: [px, ground(px, pz) - 0.06, pz], wide: 1.1 + w * 0.8, tall, look: w });
      }
    }
  }
  for (const { kind, ring: o } of town.map.ground()) {
    if (kind !== 'y') continue;
    const ring = ringOf(o);
    const mid: P2 = [0, 1].map((k) => ring.reduce((s, p) => s + p[k], 0) / ring.length) as P2;
    if (!contains(ESTATE, mid) || !find(...mid)) continue;
    m.goto(...mid, true);
    playground(m, mid, (x, z) => contains(ring, [x, z]) && open(x, z, 1.5), ground);
  }
  m.lacquer = false;
  return shrubs;
}

function bench(m: HdMasonry, [x, y, z]: number[], a: number): void {
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const at = (u: number, v: number) => [x + u * c - v * s, z + u * s + v * c] as const;
  for (const u of [-0.65, 0.65]) {
    const [px, pz] = at(u, 0);
    m.box(px, y - 0.1, pz, [0.07, 0.54, 0.42], a, 'plaster', STEEL);
  }
  for (const v of [-0.15, 0, 0.15]) {
    const [px, pz] = at(0, v);
    m.box(px, y + 0.44, pz, [1.7, 0.045, 0.12], a, 'plaster', PLANK);
  }
}

/** Two posts with three bars between them, where children hang around. */
function carpetFrame(m: HdMasonry, [x, y, z]: number[], [ex, ez]: P2): void {
  const at = (u: number, h: number) => [x + ex * u, y + h, z + ez * u];
  const bar = (a: number[], b: number[]) => beam(m, a, b, [0.07, 0.07], 'plaster', 0x5f7f6a);
  for (const u of [-1.25, 1.25]) bar(at(u, -0.2), at(u, 1.95));
  bar(at(-1.25, 1.95), at(1.25, 1.95));
  bar(at(-1.25, 1.35), at(0.1, 1.35));
  bar(at(0.1, 0.9), at(1.25, 0.9));
  bar(at(0.1, 0.9), at(0.1, 1.95));
}

const [RED, SUN, BLUE] = [0xc8382e, 0xe9b52c, 0x2f6db0];

/** A swing, a tower with a slide, a rocker and a seesaw, wherever there is room for each. */
function playground(
  m: HdMasonry,
  [x, z]: P2,
  open: (x: number, z: number) => boolean,
  ground: (x: number, z: number) => number,
): void {
  const place = (
    dx: number,
    dz: number,
    make: (p: (a: number, h: number, b: number) => number[]) => void,
  ) => {
    if (!open(x + dx, z + dz)) return;
    const y = ground(x + dx, z + dz);
    make((a, h, b) => [x + dx + a, y + h, z + dz + b]);
    m.busy.push([x + dx, z + dz, 2]);
  };
  const bar = (a: number[], b: number[], hex: number, w = 0.08) =>
    beam(m, a, b, [w, w], 'plaster', hex);
  const slab = (p: number[], size: [number, number, number], hex: number) =>
    m.box(p[0], p[1], p[2], size, 0, 'plaster', hex);
  place(-4.5, 0, (p) => {
    for (const a of [-1.7, 1.7])
      for (const b of [-0.9, 0.9]) bar(p(a, -0.1, b), p(a, 2.3, 0), BLUE);
    bar(p(-1.8, 2.3, 0), p(1.8, 2.3, 0), RED, 0.1);
    for (const a of [-0.8, 0.8]) {
      for (const s of [-0.2, 0.2]) bar(p(a + s, 0.5, 0), p(a + s, 2.3, 0), STEEL, 0.02);
      slab(p(a, 0.46, 0), [0.46, 0.05, 0.2], 0x2c2e30);
    }
  });
  place(2, -2, (p) => {
    for (const a of [-0.6, 0.6])
      for (const b of [-0.6, 0.6]) bar(p(a, -0.1, b), p(a, 2.7, b), SUN, 0.1);
    slab(p(0, 1.3, 0), [1.3, 0.08, 1.3], PLANK);
    // A tent of a roof.
    for (const s of [-1, 1])
      m.face(
        [
          p(-0.8 * s, 2.65, 0.8 * s),
          p(0.8 * s, 2.65, 0.8 * s),
          p(0.8 * s, 3.3, 0),
          p(-0.8 * s, 3.3, 0),
        ],
        [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
        ],
        'plaster',
        RED,
      );
    beam(m, p(0.65, 1.36, 0), p(3.1, 0.3, 0), [0.6, 0.05], 'plaster', 0xb9bec0);
    for (const b of [-0.3, 0.3]) bar(p(0.65, 1.52, b), p(3.1, 0.42, b), BLUE, 0.07);
    for (const h of [0.3, 0.65, 1]) bar(p(-0.66, h, -0.5), p(-0.66, h, 0.5), STEEL, 0.05);
  });
  place(-3, 5, (p) => {
    slab(p(0, -0.1, 0), [0.2, 0.55, 0.2], STEEL);
    beam(m, p(-1.5, 0.3, 0), p(1.5, 0.75, 0), [0.22, 0.07], 'plaster', SUN);
  });
  place(3.5, 4, (p) => {
    // The sandpit's rim.
    for (const s of [-1.4, 1.4]) {
      slab(p(s, -0.1, 0), [0.2, 0.4, 3], PLANK);
      slab(p(0, -0.1, s), [3, 0.4, 0.2], PLANK);
    }
  });
}

export interface Shrub {
  at: [x: number, y: number, z: number];
  wide: number;
  tall: number;
  look: number;
  /** The colour of its leaves, if not by its look: times that of the picture. */
  tone?: [r: number, g: number, b: number];
}

/** Shrubs from this far on are too small to miss. */
const SHRUBS_TO = 120;

export function buildShrubs(
  list: Shrub[],
  leaves: THREE.Material,
): { meshes: THREE.InstancedMesh[]; lods: THREE.LOD[] } {
  const cells = new Map<string, Shrub[]>();
  for (const s of list) {
    const key = `${Math.floor(s.at[0] / 50)},${Math.floor(s.at[2] / 50)}`;
    const l = cells.get(key);
    if (l) l.push(s);
    else cells.set(key, [s]);
  }
  const geometry = shrub();
  const o = new THREE.Object3D();
  const c = new THREE.Color();
  const meshes: THREE.InstancedMesh[] = [];
  const lods: THREE.LOD[] = [];
  for (const [key, l] of cells) {
    const im = new THREE.InstancedMesh(geometry, leaves, l.length);
    im.name = `shrubs ${key}`;
    const lod = new THREE.LOD();
    lod.position.set(...l[0].at);
    im.position.copy(lod.position).negate();
    l.forEach(({ at, wide, tall, look, tone }, i) => {
      o.position.set(...at);
      o.rotation.y = look * 40;
      o.scale.set(wide, tall, wide);
      o.updateMatrix();
      im.setMatrixAt(i, o.matrix);
      // Some have dark red leaves, some yellowish ones.
      const q = (look * 13) % 1;
      if (tone) c.setRGB(...tone);
      else if (q < 0.12) c.setRGB(1.25, 0.6, 0.75);
      else if (q < 0.3) c.setRGB(1.25, 1.15, 0.6);
      else c.setRGB(0.75 + q * 0.3, 0.8 + q * 0.25, 0.75);
      im.setColorAt(i, c);
    });
    im.castShadow = im.receiveShadow = true;
    lod.addLevel(im, 0);
    lod.addLevel(new THREE.Object3D(), SHRUBS_TO, 0.05);
    meshes.push(im);
    lods.push(lod);
  }
  return { meshes, lods };
}
