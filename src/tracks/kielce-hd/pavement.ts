import type { FreeGround } from '../real-town/place';
import type { Town } from '../real-town/spec';
import type { Track } from '../track';
import { POSTERS, type Decal, type Decals } from './decals';
import type { HdMasonry } from './masonry';
import { CODE } from './materials';
import {
  BENCHES,
  BIKES,
  BINS,
  BOLLARDS,
  HYDRANTS,
  LOCKERS,
  METERS,
  RENTAL,
  STOPS,
} from './pavement-map';
import { Piece, type P2, type P3 } from './pieces';
import { hash } from './relief';

/**
 * The small things on the pavements. Where the map knows bins, benches, bicycle stands, bollards,
 * hydrants, parking meters, parcel lockers and bus shelters, they stand in their real places, or
 * as near to them as the race leaves room. Scooters, power cabinets, and the covers and drains in
 * the road are spread by chance.
 */

const [STEEL, DARK, WOOD] = [0x9aa1a5, 0x2b2f33, 0x9a7450];

/** The front of a metal cabinet: how wide and high, and how far before its middle it is. */
export interface Cabinet {
  at: Piece;
  w: number;
  h: number;
  out: number;
}

/** What a flat side of a piece shows: a picture from left, bottom to right, top. */
export function stick(
  d: Decals,
  p: Piece,
  name: Decal,
  [r0, u0, r1, u1]: [number, number, number, number],
  out: number,
): void {
  const corners: P3[] = [
    [r0, u0, out],
    [r1, u0, out],
    [r1, u1, out],
    [r0, u1, out],
  ];
  d.put(name, corners.map(p.at));
}

/** The same place, turned by `a`. */
const turned = (p: Piece, yaw: number): Piece => new Piece(() => {}, p.place, yaw);

/** The streets of the map near a place, and the race itself: which way one goes there. */
function streets(t: Track, town: Town) {
  const near: [ax: number, az: number, bx: number, bz: number][] = [];
  for (const { kind, line } of town.map.roads())
    if (kind === 'r')
      for (let i = 0; i + 3 < line.length; i += 2)
        near.push([line[i], line[i + 1], line[i + 2], line[i + 3]]);
  /** Towards the nearest one from (x, z), as a yaw. */
  return (x: number, z: number): number => {
    const { s, d } = t.project(x, 0, z);
    const c = t.pointAt(s, 0);
    let best = Math.max(0.1, Math.abs(d) - 4);
    let to: P2 = [c.x - x, c.z - z];
    for (const [ax, az, bx, bz] of near) {
      if (Math.abs(ax - x) > 160 || Math.abs(az - z) > 160) continue;
      const [ex, ez] = [bx - ax, bz - az];
      const f = ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1);
      const k = Math.max(0, Math.min(1, f));
      const [qx, qz] = [ax + ex * k - x, az + ez * k - z];
      const far = Math.hypot(qx, qz);
      if (far < best) [best, to] = [far, [qx, qz]];
    }
    return Math.atan2(to[0], to[1]);
  };
}

export function buildPavement(
  m: HdMasonry,
  t: Track,
  town: Town,
  free: FreeGround,
  ground: (x: number, z: number) => number,
  street: (p: P2, more: number) => boolean,
  decals: Decals,
): Cabinet[] {
  const cabinets: Cabinet[] = [];
  const toStreet = streets(t, town);
  const lap = (x: number, z: number) => Math.abs(t.project(x, ground(x, z), z).d);
  const open = (x: number, z: number, r: number) =>
    lap(x, z) > t.wallOffset + 0.12 + r &&
    free(x, z, r) &&
    !street([x, z], r * 0.6) &&
    !m.blocked(x, z, r);

  /** As near (x, z) as there is room for a thing `r` round: off the race, and off the street. */
  const spot = (x: number, z: number, r: number, reach = 3.2): P2 | null => {
    if (open(x, z, r)) return [x, z];
    const { s, d } = t.project(x, ground(x, z), z);
    const side = Math.sign(d) || 1;
    // (One that stands in the race's way goes behind the barrier.)
    const least = t.wallOffset + 0.14 + r;
    const from = Math.max(least, Math.abs(d));
    if (from - Math.abs(d) > 5) return null;
    for (const out of [0, 0.3, 0.7, 1.2, 1.8, 2.5, 3.2])
      for (const ds of [0, 0.8, -0.8, 1.8, -1.8, 3, -3]) {
        if (Math.hypot(out, ds) > reach) continue;
        const p = t.pointAt(s + ds, side * (from + out));
        if (open(p.x, p.z, r)) return [p.x, p.z];
      }
    return null;
  };

  /** Puts something up twice: in full, and a simpler one for further away. */
  const put = ([x, z]: P2, yaw: number, r: number, build: (p: Piece, fine: boolean) => void) => {
    const at: [number, number, number] = [x, ground(x, z), z];
    const { near, far } = m.standing(x, z);
    build(new Piece(near, at, yaw), true);
    build(new Piece(far, at, yaw), false);
    if (r) m.busy.push([x, z, r]);
    return new Piece(near, at, yaw);
  };
  const each = (list: number[], n: number, fn: (v: number[], i: number) => void) => {
    for (let i = 0; i < list.length; i += n) fn(list.slice(i, i + n), i / n);
  };

  each(STOPS, 3, ([x, z]) => shelter(m, decals, toStreet, spot, put, [x, z]));

  each(LOCKERS, 3, ([x, z, red]) => {
    const at = spot(x, z, 1.6, 4);
    if (!at) return;
    const yaw = toStreet(...at);
    const p = put(at, yaw, 0, (q, fine) => locker(q, fine, red ? 0xcf2030 : 0xf7c500));
    for (const r of [-1.6, 0, 1.6]) {
      const [bx, , bz] = p.at([r, 0, 0]);
      m.busy.push([bx, bz, 0.8]);
    }
    stick(decals, p, red ? 'redParcels' : 'yellowParcels', [-1.5, 2.02, 1.5, 2.3], 0.345);
    stick(decals, p, 'screen', [-0.2, 0.75, 0.2, 1.65], 0.342);
  });

  // Bicycles: across the pavement if there is room, else along it.
  const racks = (x: number, z: number, n: number, hire: boolean) => {
    const yaw = toStreet(x, z);
    const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
    let stood = 0;
    for (const [along, gap, r] of [
      [false, 0.95, 0.85],
      [true, 1.95, 0.32],
    ] as const) {
      const first = spot(x, z, r, 2.6);
      if (!first) continue;
      for (let k = 0; k < Math.min(n, along ? 3 : 7); k++) {
        const u = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * gap;
        const at: P2 = [first[0] + c * u, first[1] - s * u];
        const clear = lap(...at) > t.wallOffset + 0.1 + r && free(...at, r) && !street(at, r * 0.6);
        if (!clear || m.busy.some(([a, b, q]) => Math.hypot(a - at[0], b - at[1]) < q + 0.35))
          continue;
        const luck = (i: number) => hash(at[0], at[1], i);
        put(at, along ? yaw : yaw + Math.PI / 2, 0.45, (q, fine) => {
          rack(q, fine, hire);
          for (const [i, o] of [-0.23, 0.23].entries())
            if (luck(i) < (hire ? 0.8 : 0.55) && !(hire && i))
              bicycle(q, fine, o, luck(i + 4), hire);
        });
        stood++;
      }
      if (stood) return;
    }
  };
  each(BIKES, 3, ([x, z, n]) => racks(x, z, Math.ceil(n / 2), false));
  each(RENTAL, 2, ([x, z]) => racks(x, z, 6, true));

  each(BINS, 2, ([x, z], i) => {
    const at = spot(x, z, 0.28);
    if (at) put(at, toStreet(...at), 0.35, (p, fine) => bin(p, fine, i));
  });
  each(BENCHES, 2, ([x, z]) => {
    const at = spot(x, z, 0.55, 2);
    if (at) put(at, toStreet(...at), 0.95, seat);
  });
  each(BOLLARDS, 2, ([x, z]) => {
    const at = spot(x, z, 0.1, 1);
    if (at) put(at, 0, 0.12, bollard);
  });
  each(HYDRANTS, 2, ([x, z]) => {
    const at = spot(x, z, 0.2);
    if (at) put(at, toStreet(...at), 0.3, hydrant);
  });
  each(METERS, 2, ([x, z]) => {
    const at = spot(x, z, 0.25);
    if (!at) return;
    const p = put(at, toStreet(...at), 0.35, meter);
    stick(decals, p, 'meter', [-0.15, 0.95, 0.15, 1.48], 0.142);
  });

  // --- by chance: two or three scooters left on the pavement
  for (let k = 0; k < 40; k++) {
    const s = ((k + 0.2 + hash(k, 71) * 0.6) / 40) * t.length;
    const side = hash(k, 72) < 0.5 ? 1 : -1;
    const n = 1 + Math.floor(hash(k, 73) * 2.6);
    for (let i = 0; i < n; i++) {
      const p = t.pointAt(s + i * 0.62, side * (t.wallOffset + 0.78 + hash(k, i, 74) * 0.25));
      if (!open(p.x, p.z, 0.4)) continue;
      const yaw = toStreet(p.x, p.z) + (hash(k, i, 75) - 0.5) * 0.7 + Math.PI / 2;
      put([p.x, p.z], yaw, 0, (q, fine) => scooter(q, fine, hash(k, 76)));
      m.busy.push([p.x, p.z, 0.4]);
    }
  }

  // Cabinets of the power and telephone companies, at the back of the pavement.
  for (let k = 0; k < 56; k++) {
    const s = ((k + hash(k, 81)) / 56) * t.length;
    const side = hash(k, 82) < 0.5 ? 1 : -1;
    const back = [3.1, 2.6, 2.1, 1.6, 1.1, 0.75].find((d) => {
      const [a, b] = [-0.7, 0.7].map((u) => t.pointAt(s + u, side * (t.wallOffset + d)));
      return open(a.x, a.z, 0.4) && open(b.x, b.z, 0.4);
    });
    if (back === undefined) continue;
    const q = t.pointAt(s, side * (t.wallOffset + back));
    const [w, h] = [
      [0.8, 1.1],
      [1.25, 1.25],
      [0.55, 0.95],
    ][k % 3];
    const c = t.pointAt(s, 0);
    const yaw = Math.atan2(c.x - q.x, c.z - q.z);
    const p = put([q.x, q.z], yaw, w / 2 + 0.2, (e, fine) => cabinet(e, fine, w, h, k));
    cabinets.push({ at: p, w, h, out: 0.186 });
  }

  covers(t, town, decals);
  return cabinets;
}

// --- in the road -------------------------------------------------------------------------------

/** Covers in the middle of the lanes, drains at the kerbs; none on a bridge or under paint. */
function covers(t: Track, town: Town, decals: Decals): void {
  const clear = (s: number) => {
    const f = s / t.length;
    if (s < 12 || s > t.length - 12) return false;
    if (Object.values(town.bridges).some((b) => f > b.from - 0.002 && f < b.to + 0.002))
      return false;
    return !town.zebras.some((z) => Math.abs(z * t.length - s) < 5);
  };
  /** A picture lying in the road: `w` across it and `l` along it. */
  const lay = (name: Decal, s: number, d: number, w: number, l: number, turn: number) => {
    const [c, k] = [Math.cos(turn), Math.sin(turn)];
    decals.put(
      name,
      [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ].map(([a, b]) => {
        const [u, v] = [(a * w) / 2, (b * l) / 2];
        const off = d - (u * c - v * k);
        const p = t.pointAt(s + u * k + v * c, off);
        // (The road is a little higher in its middle.)
        return [p.x, p.y + 0.006 + 0.015 * (1 - Math.abs(off) / t.halfWidth), p.z];
      }),
    );
  };
  for (let s = 20, k = 0; s < t.length; s += 24 + hash(k, 91) * 26, k++) {
    if (!clear(s)) continue;
    const d = [-2.9, -1.2, 0.5, 1.7, 3.1][Math.floor(hash(k, 92) * 5)];
    lay(hash(k, 93) < 0.6 ? 'cover' : 'knobs', s, d, 0.76, 0.76, hash(k, 94) * 3);
  }
  const walked = (s: number) => {
    const f = s / t.length;
    const v = town.sections.find((q) => f >= q.from && f < q.to);
    return v?.surface === 'setts' || v?.surface === 'planks';
  };
  for (let s = 31, k = 0; s < t.length; s += 31, k++) {
    if (!clear(s) || walked(s)) continue;
    for (const side of [-1, 1])
      lay('drain', s + side * 2, side * (t.halfWidth - 0.32), 0.38, 0.56, 0);
  }
}

// --- the things --------------------------------------------------------------------------------

type Spot = (x: number, z: number, r: number, reach?: number) => P2 | null;
type Up = (at: P2, yaw: number, r: number, build: (p: Piece, fine: boolean) => void) => Piece;

/** A shelter with a bench, an advertisement at one end, a timetable, and the sign before it. */
function shelter(
  m: HdMasonry,
  decals: Decals,
  toStreet: (x: number, z: number) => number,
  spot: Spot,
  put: Up,
  [x, z]: P2,
): void {
  const at = spot(x, z, 1.75, 4.2);
  if (!at) return;
  const yaw = toStreet(...at);
  const luck = hash(x, z);
  const steel = luck < 0.5 ? 0x3c4448 : 0x6d777c;
  const p = put(at, yaw, 0, (q, fine) => {
    for (const r of [-2, 2])
      for (const o of [-0.7, 0.62])
        q.box([r - 0.04, -0.4, o - 0.04], [r + 0.04, 2.42, o + 0.04], steel);
    q.box([-2.2, 2.42, -0.88], [2.2, 2.54, 0.98], steel, { top: 0xb9c0c2, under: true });
    if (fine) q.box([-2.14, 2.36, -0.82], [2.14, 2.42, 0.92], 0xe4e7e7, { under: true });
    for (const r of [-0.67, 0.67]) q.box([r - 0.03, 0, -0.73], [r + 0.03, 2.42, -0.67], steel);
    q.box([-1.3, 0.42, -0.52], [1.1, 0.47, -0.14], WOOD, { under: true });
    if (fine)
      for (const r of [-1.1, 0.9]) q.box([r - 0.03, 0, -0.5], [r + 0.03, 0.42, -0.16], steel);
    // The case with the advertisement.
    q.box([1.94, 0.25, -0.62], [2.08, 2.15, 0.62], DARK);
    q.box([1.95, -0.1, -0.5], [2.07, 0.25, 0.5], steel);
  });
  for (const r of [-1.4, 0, 1.4]) {
    const [bx, , bz] = p.at([r, 0, 0]);
    m.busy.push([bx, bz, 1.05]);
  }
  const [, y] = p.place;
  for (const r of [-1.33, 0, 1.33]) {
    const [px, , pz] = p.at([r, 0, -0.7]);
    m.pane([px, y + 0.15, pz], [1.22, 2.1, 0.02], -yaw);
  }
  const [sx, , sz] = p.at([-2, 0, -0.04]);
  m.pane([sx, y + 0.15, sz], [1.2, 2.1, 0.02], -yaw + Math.PI / 2);
  const n = Math.floor(luck * POSTERS);
  const side = (r: number, turn: number, name: Decal) => {
    const [ex, , ez] = p.at([r, 0, 0]);
    const e = turned(new Piece(() => {}, [ex, y, ez], 0), yaw + turn);
    stick(decals, e, name, [-0.54, 0.36, 0.54, 2.04], 0.006);
  };
  side(2.08, Math.PI / 2, `sheet${n}`);
  side(1.94, -Math.PI / 2, `sheet${(n + 1) % POSTERS}`);
  stick(decals, p, 'timetable', [-1.8, 0.95, -1.05, 2.0], -0.68);

  // The sign, with a timetable of its own.
  const [px, , pz] = p.at([-2.9, 0, 0.6]);
  const by = spot(px, pz, 0.14, 1.9);
  if (!by) return;
  const facing = yaw + Math.PI / 2;
  const s = put(by, facing, 0.2, (q, fine) => {
    q.pipe(
      [
        [0, -0.4, 0],
        [0, 3, 0],
      ],
      0.033,
      fine ? 8 : 4,
      STEEL,
    );
    q.box([-0.26, 2.4, 0.034], [0.26, 2.92, 0.05], STEEL);
    q.box([-0.2, 1.2, 0.034], [0.2, 1.82, 0.06], 0xd8dbdc);
  });
  stick(decals, s, 'stop', [-0.26, 2.4, 0.26, 2.92], 0.054);
  const back = turned(s, facing + Math.PI);
  stick(decals, back, 'stop', [-0.26, 2.4, 0.26, 2.92], -0.03);
  stick(decals, s, 'timetable', [-0.18, 1.22, 0.18, 1.8], 0.064);
}

/** A bank of parcel lockers, in doors of three sizes, with a screen in the middle. */
function locker(p: Piece, fine: boolean, hex: number): void {
  const half = 2.18;
  p.box([-half - 0.08, -0.2, -0.32], [half + 0.08, 2.32, 0.3], hex);
  p.box([-half - 0.16, 2.32, -0.36], [half + 0.16, 2.4, 0.62], hex, { under: true });
  if (!fine) {
    p.box([-half, 0.1, 0.3], [half, 1.98, 0.33], 0xdcdedd);
    return;
  }
  p.box([-half, 0.06, 0.3], [half, 1.98, 0.312], 0x6d7173);
  const cols = 9;
  const w = (half * 2) / cols;
  for (let c = 0; c < cols; c++) {
    if (c === 4) {
      p.box([-w / 2 + 0.01, 0.08, 0.3], [w / 2 - 0.01, 1.96, 0.335], 0x2b2f33);
      continue;
    }
    const heights =
      c % 3 === 0
        ? [0.38, 0.38, 0.18, 0.18, 0.38, 0.38]
        : c % 3 === 1
          ? [0.18, 0.18, 0.18, 0.38, 0.38, 0.18, 0.18, 0.18]
          : [0.6, 0.18, 0.18, 0.18, 0.38, 0.38];
    const sum = heights.reduce((a, b) => a + b, 0);
    let u = 0.08;
    for (const h of heights) {
      const high = (h / sum) * 1.88;
      const r = -half + c * w;
      p.box([r + 0.012, u + 0.012, 0.31], [r + w - 0.012, u + high - 0.012, 0.334], 0xe2e4e3);
      u += high;
    }
  }
}

/** A stand to lean a bicycle against, or the dock of one for hire. */
function rack(p: Piece, fine: boolean, hire: boolean): void {
  const n = fine ? 7 : 4;
  if (hire) {
    p.box([0.72, -0.2, -0.36], [0.86, 0.75, -0.1], 0x2c8f8a);
    return;
  }
  const line: P3[] = fine
    ? [
        [-0.4, -0.2, 0],
        [-0.4, 0.62, 0],
        [-0.36, 0.72, 0],
        [-0.26, 0.76, 0],
        [0.26, 0.76, 0],
        [0.36, 0.72, 0],
        [0.4, 0.62, 0],
        [0.4, -0.2, 0],
      ]
    : [
        [-0.4, -0.2, 0],
        [-0.4, 0.76, 0],
        [0.4, 0.76, 0],
        [0.4, -0.2, 0],
      ];
  p.pipe(line, 0.024, n, STEEL);
}

const BIKE_PAINTS = [
  0x24303c, 0x8d2230, 0x2f5f8a, 0xe6e4de, 0x3b5a3a, 0x17191c, 0xc98a2a, 0x6d4a7d,
];

/** `o`: how far beside the stand. */
function bicycle(p: Piece, fine: boolean, o: number, luck: number, hire: boolean): void {
  const hex = hire ? 0x36b5a8 : BIKE_PAINTS[Math.floor(luck * BIKE_PAINTS.length)];
  const way = luck * 10 - Math.floor(luck * 10) < 0.6 ? 1 : -1;
  const at = (r: number, u: number, more = 0): P3 => [way * r, u, o + more];
  const wheel = 0.33;
  for (const r of [-0.52, 0.52])
    p.hoop(at(r, wheel), wheel - 0.02, 0.018, fine ? 16 : 8, fine ? 4 : 3, 0x1c1d1f);
  const bar = (a: P3, b: P3, r: number, colour = hex) => p.pipe([a, b], r, fine ? 5 : 3, colour);
  const [crank, seat, head, fork] = [
    at(-0.08, 0.29),
    at(-0.24, 0.8),
    at(0.36, 0.82),
    at(0.42, 0.62),
  ];
  const low = hire || luck > 0.6;
  bar(crank, seat, 0.018);
  bar(crank, fork, 0.02);
  bar(low ? at(-0.16, 0.55) : at(-0.22, 0.74), low ? at(0.41, 0.66) : at(0.38, 0.76), 0.017);
  bar(at(-0.52, wheel), crank, 0.011);
  bar(at(-0.52, wheel), at(-0.22, 0.72), 0.01);
  bar(at(0.52, wheel), head, 0.014);
  if (!fine) return;
  bar(head, at(0.33, 0.98), 0.013, 0xb9bec0);
  for (const s of [-1, 1]) bar(at(0.33, 0.98), at(0.24, 1.02, s * 0.27), 0.012, s ? 0x2a2c2e : hex);
  bar(seat, at(-0.27, 0.9), 0.012, 0xb9bec0);
  p.box(
    [Math.min(way * -0.4, way * -0.13), 0.9, o - 0.06],
    [Math.max(way * -0.4, way * -0.13), 0.95, o + 0.06],
    0x1b1b1c,
    { under: true },
  );
  // The hubs, and as much of the spokes as one sees.
  for (const r of [-0.52, 0.52])
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI + luck;
      const [c, s] = [Math.cos(a) * 0.3, Math.sin(a) * 0.3];
      p.pipe([at(r - c, wheel - s), at(r + c, wheel + s)], 0.003, 3, 0xaab0b2);
    }
  if (hire || luck < 0.3) {
    const [r0, r1] = [way * 0.42, way * 0.72].sort((a, b) => a - b);
    p.box([r0, 0.74, o - 0.17], [r1, 0.96, o + 0.17], hire ? 0x23282a : 0x7d6242, { under: true });
  }
}

function scooter(p: Piece, fine: boolean, luck: number): void {
  const hex = luck < 0.4 ? 0x58c23a : luck < 0.75 ? 0xf07a22 : 0xe9ebea;
  const n = fine ? 10 : 6;
  for (const r of [-0.42, 0.5]) p.hoop([r, 0.11, 0], 0.09, 0.022, n, fine ? 4 : 3, 0x17181a);
  p.box([-0.36, 0.13, -0.08], [0.32, 0.19, 0.08], 0x25282b, { under: true });
  p.pipe(
    [
      [0.32, 0.17, 0],
      [0.45, 0.32, 0],
    ],
    0.035,
    fine ? 6 : 3,
    0x25282b,
  );
  p.pipe(
    [
      [0.48, 0.12, 0],
      [0.36, 1.12, 0],
    ],
    0.028,
    fine ? 7 : 4,
    hex,
  );
  p.pipe(
    [
      [0.36, 1.12, -0.26],
      [0.36, 1.12, 0.26],
    ],
    0.017,
    fine ? 6 : 3,
    0x17181a,
  );
  if (fine) p.box([-0.56, 0.18, -0.045], [-0.34, 0.24, 0.045], hex, { under: true });
}

/** Of dark steel in the town, or a green tub hung on a post. */
function bin(p: Piece, fine: boolean, i: number): void {
  if (i % 3) {
    const n = fine ? 12 : 6;
    const hex = i % 2 ? 0x3a3f42 : 0x5d3a2a;
    p.turned(
      [0, 0],
      [
        [0.2, -0.1],
        [0.2, 0.06],
        [0.24, 0.08],
        [0.24, 0.78],
        [0.25, 0.8],
        [0.25, 0.84],
      ],
      n,
      hex,
    );
    p.turned(
      [0, 0],
      [
        [0.19, 0.84],
        [0.19, 0.96],
      ],
      n,
      0x17181a,
    );
    p.turned(
      [0, 0],
      [
        [0.26, 0.96],
        [0.25, 1.0],
        [0.16, 1.07],
        [0.01, 1.1],
      ],
      n,
      hex,
    );
    if (fine)
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        const [r, o] = [Math.cos(a) * 0.243, Math.sin(a) * 0.243];
        p.box([r - 0.012, 0.1, o - 0.012], [r + 0.012, 0.76, o + 0.012], 0x24282a);
      }
    return;
  }
  p.pipe(
    [
      [0, -0.3, -0.12],
      [0, 1.15, -0.12],
    ],
    0.028,
    fine ? 7 : 4,
    0x5b6266,
  );
  p.turned(
    [0, 0.08],
    [
      [0.13, 0.42],
      [0.19, 0.95],
      [0.2, 0.97],
    ],
    fine ? 12 : 6,
    0x2f6a3f,
  );
  p.turned(
    [0, 0.08],
    [
      [0.18, 0.93],
      [0.01, 0.9],
    ],
    fine ? 12 : 6,
    0x17181a,
  );
}

function seat(p: Piece, fine: boolean): void {
  const slats = fine ? [-0.16, -0.03, 0.1, 0.23] : [0.03];
  for (const o of slats)
    p.box([-0.9, 0.42, o - (fine ? 0.055 : 0.24)], [0.9, 0.46, o + (fine ? 0.055 : 0.24)], WOOD, {
      code: CODE.material('wood'),
      under: true,
    });
  for (const u of fine ? [0.58, 0.74] : [0.66])
    p.box([-0.9, u - (fine ? 0.05 : 0.14), -0.27], [0.9, u + (fine ? 0.05 : 0.14), -0.235], WOOD, {
      code: CODE.material('wood'),
      under: true,
    });
  for (const r of [-0.72, 0.72]) {
    p.box([r - 0.03, -0.2, -0.2], [r + 0.03, 0.42, 0.25], DARK);
    p.box([r - 0.03, 0.4, -0.31], [r + 0.03, 0.82, -0.265], DARK);
  }
}

function bollard(p: Piece, fine: boolean): void {
  p.turned(
    [0, 0],
    fine
      ? [
          [0.085, -0.2],
          [0.085, 0.05],
          [0.055, 0.08],
          [0.05, 0.78],
          [0.068, 0.8],
          [0.068, 0.84],
          [0.045, 0.9],
          [0.005, 0.93],
        ]
      : [
          [0.06, -0.2],
          [0.05, 0.85],
          [0.005, 0.93],
        ],
    fine ? 10 : 5,
    0x2a2e31,
  );
}

function hydrant(p: Piece, fine: boolean): void {
  const n = fine ? 12 : 6;
  const red = 0xb8231f;
  p.turned(
    [0, 0],
    [
      [0.12, -0.2],
      [0.12, 0.06],
      [0.075, 0.08],
      [0.075, 0.62],
      [0.11, 0.65],
      [0.11, 0.86],
      [0.08, 0.93],
      [0.03, 0.96],
      [0.03, 1.02],
      [0.004, 1.02],
    ],
    n,
    red,
  );
  if (fine)
    p.pipe(
      [
        [-0.2, 0.74, 0],
        [0.2, 0.74, 0],
      ],
      0.045,
      9,
      0x8e1c19,
    );
}

/** A parking meter with its solar panel. */
function meter(p: Piece, fine: boolean): void {
  p.box([-0.17, -0.2, -0.13], [0.17, 1.58, 0.13], 0x5e6a74);
  p.box([-0.19, 1.5, -0.15], [0.19, 1.6, 0.15], DARK);
  p.pipe(
    [
      [0, 1.55, 0],
      [0, 1.85, 0],
    ],
    0.025,
    fine ? 6 : 3,
    STEEL,
  );
  const panel: P3[] = [
    [-0.24, 1.8, 0.16],
    [0.24, 1.8, 0.16],
    [0.24, 1.98, -0.16],
    [-0.24, 1.98, -0.16],
  ];
  p.flat(panel, 0x18243c);
  p.flat([...panel].reverse(), 0x8d9396);
}

/** A cabinet on a concrete foot, with two doors. */
function cabinet(p: Piece, fine: boolean, w: number, h: number, k: number): void {
  const hex = [0xb9b8ae, 0x8d9a92, 0xc9c4b2, 0x9da3a5][k % 4];
  p.box([-w / 2 - 0.03, -0.3, -0.2], [w / 2 + 0.03, 0.12, 0.2], 0x9b9a94, { code: CODE.render });
  p.box([-w / 2, 0.12, -0.17], [w / 2, h, 0.17], hex);
  p.box([-w / 2 - 0.03, h, -0.2], [w / 2 + 0.03, h + 0.05, 0.21], hex);
  if (!fine) return;
  const doors = w > 0.7 ? 2 : 1;
  for (let i = 0; i < doors; i++) {
    const [a, b] = [i, i + 1].map((v) => -w / 2 + (v / doors) * w);
    p.box([a + 0.025, 0.17, 0.17], [b - 0.025, h - 0.05, 0.182], hex);
    p.box([b - 0.1, h * 0.52, 0.182], [b - 0.07, h * 0.52 + 0.13, 0.2], DARK);
    for (let j = 0; j < 4; j++)
      p.box(
        [a + 0.1, h - 0.14 - j * 0.035, 0.182],
        [b - 0.1, h - 0.125 - j * 0.035, 0.187],
        0x5c5f5c,
      );
  }
}
