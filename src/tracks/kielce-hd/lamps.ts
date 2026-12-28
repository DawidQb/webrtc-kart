import type { Track } from '../track';
import type { FreeGround } from '../real-town/place';
import { signPlace } from '../real-town/props';
import type { Town } from '../real-town/spec';
import type { HdMasonry } from './masonry';
import { CODE } from './materials';
import type { Put } from './relief';

/**
 * The lamps of Sienkiewicza and the Rynek: a cast foot, a slender post, and at its top a tube
 * that rolls up into a spiral over the street, with a bell of a lamp hanging from it. Measured
 * on photographs of the street by Radosław Drożdżewski and Zala (Wikimedia Commons).
 */

type P2 = [x: number, z: number];
type P3 = [x: number, y: number, z: number];

const GREY = 0xb0b5b5;
const DARK = 0x868d8f;
const GLASS = 0xeef0e6;

/** The post from the ground up: radius and height. */
const FOOT: [r: number, h: number][] = [
  [0.21, -0.4],
  [0.21, 0.06],
  [0.17, 0.08],
  [0.19, 0.16],
  [0.16, 0.24],
  [0.125, 0.36],
  [0.12, 0.95],
  [0.155, 0.98],
  [0.155, 1.06],
  [0.1, 1.1],
  [0.075, 1.18],
  [0.095, 1.3],
  [0.07, 1.46],
  [0.06, 1.55],
  [0.09, 1.58],
  [0.09, 1.64],
  [0.052, 1.7],
];
const POST: [r: number, h: number][] = [
  [0.052, 1.7],
  [0.048, 6.58],
  [0.06, 6.58],
  [0.06, 6.62],
  [0.034, 6.64],
  [0.034, 7.53],
];
/** The lamp, below the spiral's lowest point: its metal, and the glass. */
const BELL: [r: number, h: number][] = [
  [0.12, -0.45],
  [0.26, -0.46],
  [0.26, -0.44],
  [0.17, -0.38],
  [0.16, -0.29],
  [0.095, -0.27],
  [0.115, -0.23],
  [0.1, -0.17],
  [0.03, -0.13],
  [0.045, -0.1],
  [0.02, -0.07],
  [0.02, 0],
];
const DROP: [r: number, h: number][] = [
  [0.004, -0.67],
  [0.045, -0.655],
  [0.09, -0.6],
  [0.12, -0.52],
  [0.12, -0.45],
];

/** Quarters of ellipses, one after the other: [middle out, middle up, half width, half height]. */
type Arc = [u: number, v: number, a: number, b: number];
const quarter = ([u, v, a, b]: Arc, from: number, n: number, part = 1): [number, number][] =>
  Array.from({ length: n + 1 }, (_, k) => {
    // Clockwise, seen with the street on the right.
    const t = ((from - (k / n) * part) * Math.PI) / 2;
    return [u + Math.cos(t) * a, v + Math.sin(t) * b];
  });
const join = (...parts: [number, number][][]) => parts.flatMap((p, i) => (i ? p.slice(1) : p));

/** Out over the street from the post, and up: the big spiral, ending in a bud. */
const SPIRAL = join(
  quarter([0.506, 7.53, 0.506, 0.445], 2, 9),
  quarter([0.506, 7.47, 0.486, 0.505], 1, 9),
  quarter([0.675, 7.47, 0.317, 0.32], 0, 7),
  quarter([0.675, 7.47, 0.33, 0.32], -1, 6),
  quarter([0.6, 7.47, 0.255, 0.243], -2, 6, 0.95),
);
/** The thin one in the corner below it. */
const CURL = join(
  quarter([0.21, 7.19, 0.185, 0.145], 2, 5),
  quarter([0.21, 7.19, 0.205, 0.145], 1, 5),
  quarter([0.32, 7.19, 0.095, 0.155], 0, 4),
  quarter([0.32, 7.17, 0.1, 0.135], -1, 4, 1.05),
);

/** Where the lamp hangs. */
const HOOK: [number, number] = [0.672, 7.15];

/** The same from far away. */
const FAR_FOOT: typeof FOOT = [
  [0.21, -0.4],
  [0.13, 0.3],
  [0.12, 1.1],
  [0.06, 1.7],
];
const FAR_POST: typeof POST = [
  [0.05, 1.7],
  [0.04, 7.53],
];
const FAR_BELL: typeof BELL = [
  [0.02, -0.67],
  [0.12, -0.46],
  [0.26, -0.45],
  [0.1, -0.2],
  [0.02, 0],
];
const BUD: typeof BELL = [
  [0.01, -0.03],
  [0.03, 0],
  [0.01, 0.03],
];

const FLAT = [
  [0, 0],
  [0.1, 0],
  [0.1, 0.1],
  [0, 0.1],
];

/** A body of revolution, from its lowest ring up. */
function turned(put: Put, at: P3, rings: [r: number, h: number][], n: number, hex: number): void {
  const p = ([r, h]: [number, number], i: number) => {
    const t = (i / n) * Math.PI * 2;
    return [at[0] + Math.cos(t) * r, at[1] + h, at[2] + Math.sin(t) * r];
  };
  for (let k = 0; k + 1 < rings.length; k++)
    for (let i = 0; i < n; i++)
      put(
        [p(rings[k], i + 1), p(rings[k], i), p(rings[k + 1], i), p(rings[k + 1], i + 1)],
        FLAT,
        CODE.paint,
        hex,
      );
}

/** A bent tube in the upright plane that `side` (level, of length 1) is square to. */
function tube(put: Put, line: P3[], [sx, sz]: P2, r: number, n: number): void {
  const rings = line.map((p, i) => {
    const [a, b] = [line[Math.max(0, i - 1)], line[Math.min(line.length - 1, i + 1)]];
    const [dx, dy, dz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const l = Math.hypot(dx, dy, dz);
    const up = [(-sz * dy) / l, (sz * dx - sx * dz) / l, (sx * dy) / l];
    return Array.from({ length: n }, (_, k) => {
      const t = (k / n) * Math.PI * 2;
      const [c, s] = [Math.cos(t) * r, Math.sin(t) * r];
      return [p[0] + sx * c + up[0] * s, p[1] + up[1] * s, p[2] + sz * c + up[2] * s];
    });
  });
  for (let i = 0; i + 1 < rings.length; i++)
    for (let k = 0; k < n; k++) {
      const q = (k + 1) % n;
      put([rings[i][k], rings[i][q], rings[i + 1][q], rings[i + 1][k]], FLAT, CODE.paint, GREY);
    }
}

/** Every `n`th point, and the last one. */
const sparse = <T>(line: T[], n: number) =>
  line.filter((_, i) => i % n === 0 || i === line.length - 1);

/** One lamp, its arms reaching out `ways` (level, of length 1), its foot no wider than `foot`. */
export function spiralLamp(put: Put, at: P3, ways: P2[], near: boolean, foot = 1): void {
  const [x, y, z] = at;
  const base = (near ? FOOT : FAR_FOOT).map(([r, h]): [number, number] => [Math.min(r, foot), h]);
  turned(put, at, base, near ? 8 : 4, GREY);
  turned(put, at, near ? POST : FAR_POST, near ? 8 : 3, GREY);
  for (const [ox, oz] of ways) {
    const place = ([u, v]: [number, number]): P3 => [x + ox * u, y + v, z + oz * u];
    const side: P2 = [-oz, ox];
    tube(put, (near ? SPIRAL : sparse(SPIRAL, 3)).map(place), side, 0.026, near ? 6 : 3);
    const lamp = place(HOOK);
    if (!near) {
      turned(put, lamp, FAR_BELL, 5, DARK);
      continue;
    }
    tube(put, CURL.map(place), side, 0.012, 4);
    turned(put, place(SPIRAL.at(-1)!), BUD, 5, DARK);
    turned(put, lamp, BELL, 12, DARK);
    turned(put, lamp, DROP, 10, GLASS);
  }
}

/** How far out the arm and its lamp reach, and where: [out, radius, from, to]. */
const REACH = [
  [0, 0.07, 1.7, 6.6],
  [0.25, 0.25, 6.9, 7.98],
  [0.67, 0.34, 6.4, 7.98],
];
/** A pair every so many metres, the left one half a gap behind. */
const GAP = 12;
/** Before the bank at the corner of Paderewskiego stands one with four arms. */
const FOUR: P2 = [-496, -79];

/** How far behind the barrier: well behind it, or in what room there is before the houses. */
const BACK = [0.55, 0.4, 0.3, 0.22];
/** Where the houses leave none, it stands in the row of the barrier, on a slim foot. */
const TIGHT = [0.05];
const SLIM = 0.12;

interface Spot {
  at: P3;
  out: P2;
  /** The widest its foot may be. */
  foot: number;
}

/** The lamps along the stretches of `town.lamps` with a crook. */
export function streetLamps(m: HdMasonry, t: Track, town: Town, free: FreeGround): void {
  const signs = town.signs.map((s) => signPlace(t, s, free));
  const places = town.lamps
    .filter((l) => l.kind === 'crook')
    .flatMap(({ from, to }) => {
      const n = Math.floor(((to - from) * t.length) / (GAP / 2));
      return Array.from({ length: n }, (_, i) => ({
        s: from * t.length + (i + 0.5) * (GAP / 2),
        side: i % 2 ? 1 : -1,
      }));
    });
  /** Where one could stand near there, the best first. */
  const spots = ({ s, side }: (typeof places)[number], reach: number, backs: number[]): Spot[] =>
    Array.from({ length: reach * 2 + 1 }, (_, i) => (i % 2 ? 1 : -1) * Math.ceil(i / 2)).flatMap(
      (ds) => {
        const at = (d: number) => t.pointAt(s + ds, side * (t.wallOffset + d));
        const foot = backs === TIGHT ? SLIM : 0.23;
        const back = backs.find((d) => free(at(d).x, at(d).z, foot));
        if (back === undefined) return [];
        const [p, q] = [at(back), at(back - 1)];
        const near = (r: number) => (o: { x: number; z: number }) =>
          Math.hypot(o.x - p.x, o.z - p.z) < r;
        const taken = m.busy.some(([x, z, r]) => near(r + 0.25)({ x, z }));
        if (taken || signs.some(near(2.4))) return [];
        return [{ at: [p.x, p.y, p.z], out: [q.x - p.x, q.z - p.z], foot }];
      },
    );
  /** Those of them where it does not go through a balcony, an awning or the eaves. */
  const clear = (choices: Spot[][]): Spot[][] => {
    const hit = m.touches(
      choices.flat().flatMap(({ at: [x, y, z], out: [ox, oz] }) =>
        REACH.map(([u, r, y0, y1]) => ({
          x: x + ox * u,
          z: z + oz * u,
          r,
          y0: y + y0,
          y1: y + y1,
        })),
      ),
    );
    let k = 0;
    return choices.map((l) =>
      l.filter(() => {
        const i = k++ * REACH.length;
        return !REACH.some((_, j) => hit[i + j]);
      }),
    );
  };
  const roomy = clear(places.map((p) => spots(p, 3, BACK)));
  const tight = clear(places.map((p, i) => (roomy[i].length ? [] : spots(p, 5, TIGHT))));
  const lit: P3[] = [];
  places.forEach((_, i) => {
    const next = [...roomy[i], ...tight[i]].find(({ at }) =>
      lit.every((o) => Math.hypot(o[0] - at[0], o[2] - at[2]) > GAP / 3),
    );
    if (!next) return;
    const { at, out, foot } = next;
    lit.push(at);
    const four = Math.hypot(at[0] - FOUR[0], at[2] - FOUR[1]) < GAP / 2;
    const [a, b] = out;
    const ways: P2[] = four
      ? [
          [a, b],
          [-b, a],
          [-a, -b],
          [b, -a],
        ]
      : [out];
    const { near, far } = m.standing(at[0], at[2]);
    spiralLamp(near, at, ways, !m.light, foot);
    spiralLamp(far, at, ways, false, foot);
    m.busy.push([at[0], at[2], 0.25]);
  });
}
