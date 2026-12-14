import * as THREE from 'three';
import { mulberry32 } from '../util/rng';
import { arch, Kit, rect, type Outline } from './kit';
import type { Track } from './track';
import { DAM_Y, LAKE_Y, ZYWIEC_DAM } from './zywiec';
import { lakeE, VALLEY_Y, type Terrain } from './zywiec-terrain';

/**
 * The town round the landmarks: tenements on the streets round the Rynek, Beskid wooden houses
 * along the lake road and up the west hill, roadside chapels and shrines, benches, jetties and
 * boats on the lake, and the dam's spillway and power station. Everything is one merged mesh.
 *
 * Each builder works in a local frame: the front faces -z, the base is at y = 0.
 */

const PASTELS = [0xf2d7a6, 0xe9c4a0, 0xd9e2c3, 0xf0e3c8, 0xe6b8a2, 0xcfdbe0, 0xf3e6a8, 0xe2cfe0];
const ROOFS = [0xa63c2b, 0x9a4630, 0xb5532f, 0x8a3626];
const C = {
  trim: 0xf6f1e6,
  glass: 0x34404d,
  door: 0x5a3a26,
  stone: 0xa49c8e,
  log: 0x7a5232,
  logDark: 0x5e3e26,
  shingle: 0x4f4338,
  white: 0xf1eee6,
  wood: 0x8a6a48,
  concrete: 0xb8b4aa,
  concreteDark: 0x8f8b82,
  hull: 0xf4f1ea,
  hullStripe: 0x2f5f8a,
  iron: 0x2c3236,
} as const;

function windowAt(k: Kit, x: number, y: number, w: number, h: number, z: number) {
  k.slab(rect(w, h, x, y), 0.1, C.glass, 0, 0, z - 0.03);
  k.slab(rect(w + 0.36, h + 0.3, x, y - 0.15), 0.14, C.trim, 0, 0, z - 0.05, 0, [rect(w, h, x, y)]);
}

export interface TenementSpec {
  w: number;
  d: number;
  storeys: number;
  colour: number;
  roof: number;
  arcade: boolean;
  gableFront: boolean;
}

/** A Rynek tenement: pastel facade, cornices, a window rhythm, steep tiled roof, maybe arcades. */
export function tenement(k: Kit, s: TenementSpec): void {
  const { w, d, storeys } = s;
  const fh = 3.4;
  const top = storeys * fh + 0.6;
  const front = -d / 2;
  const gallery = 2.4;
  if (s.arcade) {
    // Arcaded ground floor: the upper storeys reach over a gallery of arches.
    k.box(w, fh, d - gallery, s.colour, 0, 0, gallery / 2);
    k.box(w, top - fh, d, s.colour, 0, fh);
    k.box(w, 0.05, gallery, 0x9b9488, 0, 0.01, front + gallery / 2);
    const n = Math.max(2, Math.round(w / 3.4));
    const span = w / n;
    const holes: Outline[] = [];
    for (let i = 0; i < n; i++)
      holes.push(arch(span - 0.7, fh - 0.6, -w / 2 + span * (i + 0.5), 0));
    k.slab(rect(w, fh, 0, 0), 0.5, s.colour, 0, 0, front + 0.25, 0, holes);
    // Shop windows at the back of the gallery.
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + span * (i + 0.5);
      k.slab(
        rect(span * 0.5, 2.2, x, 0.4),
        0.1,
        i % 2 ? C.glass : C.door,
        0,
        0,
        front + gallery - 0.03,
      );
    }
  } else {
    k.box(w, top, d, s.colour);
    // A shop front or a door.
    const n = Math.max(2, Math.floor(w / 2.8));
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + (w / n) * (i + 0.5);
      if (i === Math.floor(n / 2)) k.slab(arch(1.3, 2.6, x, 0), 0.1, C.door, 0, 0, front - 0.03);
      else windowAt(k, x, 0.9, 1.4, 1.9, front);
    }
  }
  // Plinth, string courses and the cornice.
  k.box(w + 0.1, 0.5, d + 0.1, 0x9b9488);
  for (let f = 1; f < storeys; f++) k.box(w + 0.16, 0.2, d + 0.16, C.trim, 0, f * fh);
  k.box(w + 0.5, 0.35, d + 0.5, C.trim, 0, top - 0.35);
  // Upper windows, front and back.
  const n = Math.max(2, Math.floor(w / 2.6));
  for (const side of [0, Math.PI]) {
    k.at(0, 0, 0, side, () => {
      for (let f = 1; f < storeys; f++)
        for (let i = 0; i < n; i++)
          windowAt(k, -w / 2 + (w / n) * (i + 0.5), f * fh + 0.7, 1.0, 1.7, front);
    });
  }
  // The roof: steep and tiled, ridge along the street, or a decorated gable to the street.
  if (s.gableFront) {
    k.gableRoof(d + 0.8, w + 0.5, 5.5, s.roof, 0, top, 0, Math.PI / 2);
    const g: Outline = [
      [-w / 2, 0],
      [w / 2, 0],
      [w / 2, 1.2],
      [w / 4, 2.4],
      [w / 4, 3.4],
      [0, 5.2],
      [-w / 4, 3.4],
      [-w / 4, 2.4],
      [-w / 2, 1.2],
    ];
    k.slab(
      g.map(([x, y]) => [x, y + top] as [number, number]),
      0.4,
      s.colour,
      0,
      0,
      front - 0.1,
    );
    windowAt(k, 0, top + 1.2, 0.9, 1.3, front - 0.3);
  } else {
    k.gableRoof(w + 0.5, d + 0.9, 4.6, s.roof, 0, top);
    // A dormer or two.
    if (w > 9) {
      for (const x of [-w / 4, w / 4]) {
        k.at(x, top + 0.9, front / 2, 0, () => {
          k.box(1.5, 1.4, 1.6, s.colour);
          k.slab(rect(0.8, 0.9, 0, 0.25), 0.1, C.glass, 0, 0, -0.83);
          k.gableRoof(1.6, 1.9, 0.9, s.roof, 0, 1.4, 0, Math.PI / 2);
        });
      }
    }
  }
  // A chimney.
  k.box(0.7, 2.2, 0.7, 0x8c5a44, w / 2 - 1.2, top + 2.2, d / 5);
}

/** A Beskid wooden house: log walls on a stone base, small white-framed windows, steep roof. */
export function beskidHouse(k: Kit, w: number, d: number, porch: boolean): void {
  k.box(w + 0.3, 0.8, d + 0.3, C.stone);
  // Log courses, alternating shades.
  for (let y = 0.8, i = 0; y < 3.6; y += 0.45, i++) {
    k.box(w, 0.45, d, i % 2 ? C.log : C.logDark, 0, y);
  }
  // Log ends sticking out at the corners.
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      for (let y = 0.9; y < 3.6; y += 0.9)
        k.box(0.5, 0.4, 0.5, C.logDark, sx * (w / 2), y, sz * (d / 2));
  for (const side of [0, Math.PI]) {
    k.at(0, 0, 0, side, () => {
      const n = Math.max(2, Math.floor(w / 3));
      for (let i = 0; i < n; i++) windowAt(k, -w / 2 + (w / n) * (i + 0.5), 1.6, 0.8, 1.0, -d / 2);
    });
  }
  k.slab(rect(1.1, 2.1, 0, 0.8), 0.1, C.door, 0, 0, -d / 2 - 0.03);
  // Steep shingle roof with deep eaves; the gable end has boards and a little window.
  k.gableRoof(w + 1.6, d + 1.8, 4.8, C.shingle, 0, 3.6);
  for (const sx of [-1, 1]) {
    k.at(sx * (w / 2), 3.6, 0, sx < 0 ? Math.PI / 2 : -Math.PI / 2, () => {
      k.slab(
        [
          [-d / 2, 0],
          [d / 2, 0],
          [0, 4.6],
        ],
        0.2,
        C.wood,
        0,
        0,
        0,
      );
      windowAt(k, 0, 1.2, 0.6, 0.8, -0.12);
    });
  }
  if (porch) {
    k.box(w * 0.5, 0.25, 2, C.wood, 0, 0.8, -d / 2 - 1);
    for (const sx of [-1, 1]) k.box(0.2, 2.4, 0.2, C.wood, (sx * w) / 4, 0.8, -d / 2 - 1.8);
    k.gableRoof(w * 0.55, 2.4, 0.9, C.shingle, 0, 3.2, -d / 2 - 1, 0);
  }
}

/** A small white roadside chapel with a ridge turret. */
export function chapel(k: Kit): void {
  k.box(5, 5, 7, C.white);
  k.gableRoof(7.6, 5.6, 3.2, 0x6b4a36, 0, 5, 0, Math.PI / 2);
  k.slab(arch(1.6, 2.6, 0, 0), 0.1, C.door, 0, 0, -3.53);
  k.slab(arch(0.9, 1.2, 0, 3.2), 0.1, C.glass, 0, 0, -3.53);
  k.box(1.2, 1.8, 1.2, C.white, 0, 6.5, -2);
  k.pyramid(1.6, 1.6, 2.2, 0x6b4a36, 0, 8.3, -2);
  k.box(0.08, 0.9, 0.08, 0xd4b05a, 0, 10.5, -2);
  k.box(0.5, 0.08, 0.08, 0xd4b05a, 0, 10.8, -2);
}

/** A wayside shrine: a little roofed niche on a post. */
export function shrine(k: Kit): void {
  k.box(0.9, 1.6, 0.9, C.white);
  k.box(1.1, 1.1, 1.0, C.white, 0, 1.6);
  k.slab(arch(0.6, 0.8, 0, 1.75), 0.1, 0x4b6fa8, 0, 0, -0.53);
  k.gableRoof(1.5, 1.4, 0.8, 0x6b4a36, 0, 2.7, 0, Math.PI / 2);
}

/** A park bench. */
export function bench(k: Kit): void {
  for (const x of [-0.8, 0.8]) k.box(0.1, 0.45, 0.5, C.iron, x, 0);
  k.box(1.9, 0.08, 0.5, C.wood, 0, 0.45);
  k.box(1.9, 0.45, 0.06, C.wood, 0, 0.6, 0.25);
}

/** A wooden jetty running out along -z from the shore. */
export function jetty(k: Kit, len: number): void {
  k.box(2.2, 0.2, len, C.wood, 0, 0, -len / 2);
  for (let z = 0; z < len; z += 3)
    for (const x of [-1, 1]) k.box(0.25, 2.5, 0.25, C.logDark, x, -2.3, -z - 0.5);
}

/** A small rowing or sailing boat (hull along z). */
export function boat(k: Kit, sail: boolean): void {
  // The hull: a side profile (bow at +z) extruded across the beam.
  k.slab(
    [
      [-2.1, 0.45],
      [-1.8, -0.3],
      [1.3, -0.3],
      [2.3, 0.55],
    ],
    1.5,
    C.hull,
    0,
    0,
    0,
    -Math.PI / 2,
  );
  if (sail) {
    k.box(0.08, 5, 0.08, C.wood, 0, 0.35);
    k.slab(
      [
        [0, 0.4],
        [0, 4.9],
        [1.8, 0.6],
      ],
      0.03,
      0xf7f3ea,
      0.05,
      0.35,
      0,
      Math.PI / 2,
    );
  }
  for (const x of [-0.76, 0.76]) k.box(0.04, 0.14, 3.6, C.hullStripe, x, 0.2, 0.1);
}

/** The dam's spillway: concrete gates on the crest's downstream side and a stepped chute. */
export function spillway(k: Kit, drop: number): void {
  const w = 24;
  // Gate piers along the crest.
  for (let i = 0; i <= 4; i++) k.box(1.6, 4, 3, C.concrete, -w / 2 + (w / 4) * i, 0, 0);
  k.box(w + 1.6, 1.2, 3.4, C.concreteDark, 0, 4);
  // Steel gates between the piers.
  for (let i = 0; i < 4; i++)
    k.box(w / 4 - 1.6, 2.6, 0.4, 0x5b6770, -w / 2 + (w / 4) * (i + 0.5), 0.3, -0.2);
  // The chute: a curved concrete ramp down to the valley, with side walls.
  const steps = 10;
  for (let i = 0; i < steps; i++) {
    const t0 = i / steps;
    const y = -drop * (1 - Math.cos((t0 * Math.PI) / 2));
    const z = 2 + t0 * drop * 1.3;
    k.box(w, 1.2, (drop * 1.3) / steps + 0.4, C.concrete, 0, y - 0.6, z);
    for (const sx of [-1, 1])
      k.box(1, 3.2, (drop * 1.3) / steps + 0.4, C.concreteDark, sx * (w / 2 + 0.5), y - 0.6, z);
  }
  // A white foaming plunge pool at the bottom.
  k.box(w + 2, 0.2, 8, 0xe8f1f4, 0, -drop - 0.2, 2 + drop * 1.3 + 2);
}

/** The power station below the dam: a long hall with tall windows and a flat roof. */
export function powerStation(k: Kit): void {
  const w = 30;
  const d = 14;
  const h = 11;
  k.box(w, h, d, 0xd9d2c3);
  k.box(w + 0.6, 0.6, d + 0.6, 0xbdb6a6, 0, h);
  for (const side of [0, Math.PI]) {
    k.at(0, 0, 0, side, () => {
      for (let i = 0; i < 7; i++) windowAt(k, -w / 2 + (w / 7) * (i + 0.5), 2, 1.6, 7, -d / 2);
    });
  }
  // Outflow arches at the river side.
  k.slab(rect(w, 3, 0, -3), 3, C.concrete, 0, 0, d / 2 + 1.5, 0, [
    arch(5, 2.4, -9, -3),
    arch(5, 2.4, 0, -3),
    arch(5, 2.4, 9, -3),
  ]);
  // A transformer yard with pylons.
  for (const x of [-10, 0, 10]) {
    k.box(0.4, 9, 0.4, C.iron, x, 0, -d / 2 - 6);
    k.box(4, 0.3, 0.3, C.iron, x, 8.5, -d / 2 - 6);
  }
}

// --- Placement -------------------------------------------------------------------------------

interface Footprint {
  cx: number;
  cz: number;
  ry: number;
  hw: number;
  hd: number;
}

/** Corners and edge midpoints of a footprint, in world x/z. */
function outlinePoints(f: Footprint, grow = 0): [number, number][] {
  const c = Math.cos(f.ry);
  const s = Math.sin(f.ry);
  const pts: [number, number][] = [];
  for (const [a, b] of [
    [-1, -1],
    [0, -1],
    [1, -1],
    [1, 0],
    [1, 1],
    [0, 1],
    [-1, 1],
    [-1, 0],
    [0, 0],
  ]) {
    const lx = a * (f.hw + grow);
    const lz = b * (f.hd + grow);
    pts.push([f.cx + lx * c + lz * s, f.cz - lx * s + lz * c]);
  }
  return pts;
}

/** Points on a 1 m grid over a footprint grown by `grow`, in world x/z. */
function gridPoints(f: Footprint, grow: number): [number, number][] {
  const c = Math.cos(f.ry);
  const s = Math.sin(f.ry);
  const pts: [number, number][] = [];
  const hw = f.hw + grow;
  const hd = f.hd + grow;
  const nx = Math.ceil(hw * 2);
  const nz = Math.ceil(hd * 2);
  for (let i = 0; i <= nx; i++)
    for (let j = 0; j <= nz; j++) {
      const lx = -hw + (2 * hw * i) / nx;
      const lz = -hd + (2 * hd * j) / nz;
      pts.push([f.cx + lx * c + lz * s, f.cz - lx * s + lz * c]);
    }
  return pts;
}

/** Distance from (x, z) to the nearest bit of road centre line. */
function roadDistance(t: Track, x: number, z: number, y: number): number {
  const p = t.project(x, y, z);
  const c = t.pointAt(p.s, 0);
  return Math.hypot(x - c.x, z - c.z);
}

/** Separating-axis overlap of two footprints (rectangles), with a gap. */
function overlaps(a: Footprint, b: Footprint, gap: number): boolean {
  const axes = [a.ry, a.ry + Math.PI / 2, b.ry, b.ry + Math.PI / 2];
  const corners = (f: Footprint) =>
    outlinePoints(f, gap / 2).filter((_, i) => i % 2 === 0 && i < 8);
  const ca = corners(a);
  const cb = corners(b);
  for (const ang of axes) {
    const ax = Math.cos(ang);
    const az = -Math.sin(ang);
    const proj = (pts: [number, number][]) => pts.map(([x, z]) => x * ax + z * az);
    const pa = proj(ca);
    const pb = proj(cb);
    if (Math.max(...pa) < Math.min(...pb) || Math.max(...pb) < Math.min(...pa)) return false;
  }
  return true;
}

export interface TownPlan {
  /** World AABBs (x/z) to keep clear: the landmarks. */
  avoid: THREE.Box3[];
}

/** The town, merged into one mesh. */
export function buildTown(
  t: Track,
  terrain: Terrain,
  plan: TownPlan,
): { mesh: THREE.Mesh; kit: Kit } {
  const k = new Kit();
  const rnd = mulberry32(4401);
  const placed: Footprint[] = [];
  const wall = t.wallOffset;
  const avoid = plan.avoid.map((b) => b.clone().expandByScalar(2));
  const ground = (f: Footprint) => {
    let lo = Infinity;
    let hi = -Infinity;
    for (const [x, z] of outlinePoints(f)) {
      const y = terrain.heightAt(x, z);
      lo = Math.min(lo, y);
      hi = Math.max(hi, y);
    }
    return { lo, hi };
  };
  const fits = (f: Footprint, maxSlope = 3.5) => {
    // The whole footprint, grown by the eaves, on a 1 m grid.
    for (const [x, z] of gridPoints(f, 1.2)) {
      if (roadDistance(t, x, z, terrain.heightAt(x, z)) < wall + 1) return false;
      if (lakeE(x, z) < 1.1) return false;
      for (const b of avoid)
        if (x > b.min.x && x < b.max.x && z > b.min.z && z < b.max.z) return false;
    }
    if (placed.some((p) => overlaps(p, f, 1.2))) return false;
    const g = ground(f);
    return g.hi - g.lo < maxSlope;
  };
  /** A footprint facing the road at lap distance s, on the given side (+1 left, -1 right). */
  const facing = (s: number, side: number, setback: number, hw: number, hd: number): Footprint => {
    const p = t.pointAt(s, side * (setback + hd));
    const q = t.pointAt(s, 0);
    const tx = Math.sin(q.yaw);
    const tz = Math.cos(q.yaw);
    // Local -z (the front) points back at the road.
    const ry = side > 0 ? Math.atan2(tz, -tx) : Math.atan2(-tz, tx);
    return { cx: p.x, cz: p.z, ry, hw, hd };
  };
  const put = (name: string, f: Footprint, build: () => void, sink = 0.15) => {
    placed.push(f);
    const g = ground(f);
    k.named(name, () => k.at(f.cx, g.lo - sink, f.cz, f.ry, build));
  };

  // Tenements: a street frontage on the outer side of the Rynek loop and the streets off it.
  const L = t.length;
  const frontage = (from: number, to: number, side: number, count: { n: number }) => {
    let s = from * L;
    while (s < to * L) {
      const w = 8 + rnd() * 5;
      const d = 10 + rnd() * 3;
      const f = facing(s + w / 2, side, wall + 2.5, w / 2, d / 2);
      if (fits(f)) {
        const spec: TenementSpec = {
          w,
          d,
          storeys: rnd() < 0.55 ? 3 : 2,
          colour: PASTELS[Math.floor(rnd() * PASTELS.length)],
          roof: ROOFS[Math.floor(rnd() * ROOFS.length)],
          arcade: rnd() < 0.3,
          gableFront: rnd() < 0.3,
        };
        put(`tenement${count.n++}`, f, () => tenement(k, spec));
        s += w + 0.4;
      } else {
        s += 2;
      }
    }
  };
  const tenements = { n: 0 };
  // Which side is "outside" the Rynek: away from the square's centre.
  const outside = (s: number) => {
    const c = t.pointAt(s, 0);
    const l = t.pointAt(s, 5);
    return Math.hypot(l.x, l.z) > Math.hypot(c.x, c.z) ? 1 : -1;
  };
  const townEnd = 0.17;
  const townStart = 0.93;
  frontage(0, townEnd, outside(0.05 * L), tenements);
  frontage(townStart, 1, outside(0.97 * L), tenements);
  // The inner side of the streets past the square's corners (both sides are built up).
  frontage(townStart, 1, -outside(0.97 * L), tenements);

  // Beskid houses along the lake road and up the west hill, with gaps between farms.
  const houses = { n: 0 };
  const scatter = (from: number, to: number, every: number) => {
    for (let s = from * L; s < to * L; s += every * (0.6 + rnd() * 0.8)) {
      for (const side of [1, -1]) {
        if (rnd() < 0.45) continue;
        const w = 7 + rnd() * 3;
        const d = 6 + rnd() * 2;
        const f = facing(s, side, wall + 4 + rnd() * 10, w / 2 + 1, d / 2 + 2.2);
        if (fits(f, 4.5)) {
          const porch = rnd() < 0.5;
          put(`house${houses.n++}`, f, () => beskidHouse(k, w, d, porch));
        }
      }
    }
  };
  scatter(0.36, 0.6, 26);
  scatter(0.76, 0.93, 24);
  scatter(0.18, 0.3, 30);

  // Chapels and shrines at the roadside.
  let shrines = 0;
  for (const [s, side, kind] of [
    [0.33, 1, 'chapel'],
    [0.52, -1, 'shrine'],
    [0.8, 1, 'chapel'],
    [0.88, -1, 'shrine'],
    [0.22, -1, 'shrine'],
  ] as const) {
    for (let tries = 0; tries < 16; tries++) {
      const hw = kind === 'chapel' ? 3 : 0.8;
      const hd = kind === 'chapel' ? 4 : 0.8;
      const f = facing((s + tries * 0.005) * L, side, wall + 3, hw, hd);
      if (fits(f, 5)) {
        put(`${kind}${shrines++}`, f, () => (kind === 'chapel' ? chapel(k) : shrine(k)));
        break;
      }
    }
  }

  // Benches in the castle park and on the Rynek.
  let benches = 0;
  for (const [x, z, ry] of [
    [20, 90, 0.3],
    [32, 96, -0.2],
    [60, 128, Math.PI],
    [18, 140, 1.4],
    [-12, -16, 0],
    [12, 16, Math.PI],
    [-20, 4, Math.PI / 2],
  ]) {
    const f = { cx: x, cz: z, ry, hw: 1, hd: 0.4 };
    if (fits(f, 2)) put(`bench${benches++}`, f, () => bench(k), 0);
  }

  // Jetties and boats along the town's lakeshore (north of the town, south of the dam).
  let boats = 0;
  for (const [x, len] of [
    [-20, 18],
    [40, 14],
    [95, 20],
  ]) {
    // From the shore straight out into the lake (towards -z).
    let z = -60;
    while (lakeE(x, z) > 1.0 && z > -200) z -= 1;
    k.named(`jetty${x}`, () => k.at(x, LAKE_Y + 0.6, z + 3, 0, () => jetty(k, len)));
    k.named(`boat${boats++}`, () =>
      k.at(x + 2.2, LAKE_Y + 0.15, z - len * 0.6, 0.1, () => boat(k, false)),
    );
  }
  for (const [x, z] of [
    [10, -150],
    [70, -170],
    [-30, -175],
  ]) {
    if (lakeE(x, z) < 0.85)
      k.named(`boat${boats++}`, () => k.at(x, LAKE_Y + 0.15, z, rnd() * 6, () => boat(k, true)));
  }

  // The spillway on the dam's downstream side, and the power station below it.
  const damMid = t.pointAt(((ZYWIEC_DAM.from + ZYWIEC_DAM.to) / 2) * L, 0);
  // The spillway's deck is level with the road; its chute falls to the valley floor.
  const drop = DAM_Y - 5.4 - VALLEY_Y - 1;
  k.named('spillway', () =>
    k.at(damMid.x + 30, DAM_Y - 5.4, damMid.z - wall - 3, Math.PI, () => spillway(k, drop)),
  );
  k.named('powerStation', () =>
    k.at(damMid.x - 25, VALLEY_Y - 0.3, damMid.z - 48, Math.PI, () => powerStation(k)),
  );

  const mesh = k.build(
    new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.85 }),
  );
  return { mesh, kit: k };
}
