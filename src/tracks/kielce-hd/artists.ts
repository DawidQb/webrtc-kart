import type { P2 } from '../real-town/roof';
import type { Lettering } from '../real-town/spec';
import { mulberry32 } from '../../util/rng';
import type { Track } from '../track';
import { EAST, offLap, WEST } from './lap';
import type { HdMasonry } from './masonry';
import { CODE } from './materials';
import { hash, Wall, type Put, type Rect } from './relief';
import { floorAt } from './slabs';
import { inSquare } from './square';

/**
 * What stands on Plac Artystów: along the west side a row of sandstone pillars with posters, and
 * up to Kapitulna a cascade, steps, and beds between sloping walls. After photographs on
 * inwestycje.kielce.pl of 2006 and 2014. The line of the steps, where they are interrupted by the
 * beds, and the basin come from OpenStreetMap: it lies between the two ways of the race, three
 * metres further west than in reality, and there, too, one way is higher than the other.
 */

type Ground = (x: number, z: number) => number;
type P3 = number[];

const STONE = CODE.material('concrete');
const [CREAM, OCHRE, GREY] = [0xe3ddcc, 0xcfb183, 0xcdc9bd];
const [WALL, CAP, STEP] = [0x9c9079, 0xb3aa95, 0xbdbcb6];

const mix = (a: number, b: number, k: number): number =>
  [16, 8, 0].reduce((h, s) => {
    const [p, q] = [(a >> s) & 255, (b >> s) & 255];
    return h | (Math.round(p + (q - p) * Math.min(1, k)) << s);
  }, 0);

const FLAT = [0, 1, 2, 3].map(() => [0.5, 0.5]);

/** A block of stone over four points of the ground: how high it begins and ends at each. */
function block(
  puts: Put[],
  ring: P2[],
  lo: (i: number) => number,
  hi: (i: number) => number,
  hex: number,
  code: number = STONE,
): void {
  const up = (i: number, y: number): P3 => [ring[i][0], y, ring[i][1]];
  for (const put of puts) {
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      put([up(j, lo(j)), up(i, lo(i)), up(i, hi(i)), up(j, hi(j))], FLAT, code, hex, 0.8);
    }
    put(
      [3, 2, 1, 0].map((i) => up(i, hi(i))),
      FLAT,
      code,
      hex,
    );
  }
}

/** In the square's own frame: from … to westwards, from … to away from the street. */
const area = (a0: number, a1: number, b0: number, b1: number): P2[] => [
  floorAt(a1, b0),
  floorAt(a0, b0),
  floorAt(a0, b1),
  floorAt(a1, b1),
];

/** Metres from the middle of the road to the edge of its pavement. */
const PAVED = 10.9;

/** Where, so far from the street, the pavement of the upper way ends (metres to the west). */
export function edge(b: number): number {
  let [near, far] = [-9, 2];
  for (let i = 0; i < 24; i++) {
    const a = (near + far) / 2;
    if (offLap(floorAt(a, b), EAST) < PAVED) near = a;
    else far = a;
  }
  return near;
}

/** The steps and the beds between them: from … to, metres away from the street. */
export const FLIGHTS = [
  [6.95, 13.3],
  [16.3, 22.3],
];
export const BEDS = [
  [13.3, 16.3],
  [22.3, 25.3],
];
const RISERS = 5;
const TREAD = 0.34;
/** The uppermost covers the pavement's edge, which slopes down there. */
const LIP = 0.12;
/** How far the walls beside the steps come down, and how thick they are. */
const REACH = 2.15;
const THICK = 0.34;

/** The heights of the two pavements, up and down, at two places; between them they are even. */
function levels(ground: Ground, b0: number, b1: number) {
  const at = (b: number) => {
    const e = edge(b);
    const down = [1.6, 1.9, 2.3].map((d) => ground(...floorAt(e + d, b)));
    return { e, top: ground(...floorAt(e - 0.5, b)), low: Math.max(...down) };
  };
  const [p, q] = [at(b0), at(b1)];
  return (b: number) => {
    const k = (b - b0) / (b1 - b0);
    return {
      e: p.e + (q.e - p.e) * k,
      top: p.top + (q.top - p.top) * k,
      low: p.low + (q.low - p.low) * k,
    };
  };
}

type Levels = ReturnType<typeof levels>;

/** Between two distances from the street, and from … to beyond the upper pavement's edge. */
const strip = (at: Levels, d0: number, d1: number, b0: number, b1: number): P2[] => [
  floorAt(at(b0).e + d1, b0),
  floorAt(at(b0).e + d0, b0),
  floorAt(at(b1).e + d0, b1),
  floorAt(at(b1).e + d1, b1),
];
/** (Its corners are in this order.) */
const which = (i: number, b0: number, b1: number) => (i < 2 ? b0 : b1);

function flight(m: HdMasonry, ground: Ground, [b0, b1]: number[]): void {
  const at = levels(ground, b0, b1);
  const { near, far } = m.standing(...floorAt(at(b0).e + 1, (b0 + b1) / 2));
  for (let k = 1; k < RISERS; k++) {
    const y = (i: number) => {
      const { top, low } = at(which(i, b0, b1));
      return low + ((top - low) * k) / RISERS;
    };
    const out = LIP + (RISERS - k) * TREAD;
    const tone = mix(STEP, 0xaaa89f, hash(k, b0) * 0.5);
    block(
      [near, far],
      strip(at, -0.1, out, b0, b1),
      (i) => at(which(i, b0, b1)).low - 0.4,
      y,
      tone,
    );
    // The edge of each stands out a little over the one below.
    block(
      [near],
      strip(at, out - 0.3, out + 0.025, b0, b1),
      (i) => y(i) - 0.05,
      (i) => y(i) + 0.004,
      mix(tone, 0xffffff, 0.18),
    );
  }
  // The uppermost lies along the pavement, which is not quite even.
  const N = 5;
  for (let k = 0; k < N; k++) {
    const [c0, c1] = [k, k + 1].map((v) => b0 + ((b1 - b0) * v) / N);
    const here = levels(ground, c0, c1);
    const y = (i: number) => here(which(i, c0, c1)).top;
    const tone = mix(STEP, 0xffffff, 0.18);
    block(
      [near, far],
      strip(here, -0.24, LIP, c0, c1),
      (i) => y(i) - 0.3,
      (i) => y(i) + 0.015,
      tone,
    );
  }
}

/** A wall of sandstone that comes down beside the steps, with a slab along its top. */
function cheek(m: HdMasonry, at: Levels, b0: number, b1: number): void {
  const { top, low } = at((b0 + b1) / 2);
  const { near, far } = m.standing(...floorAt(at(b0).e + 1, b0));
  const line: [d: number, y: number][] = [
    [-0.55, top + 0.42],
    [0.05, top + 0.42],
    [REACH - 0.45, low + 0.46],
    [REACH, low + 0.46],
  ];
  line.slice(1).forEach(([d1, y1], k) => {
    const [d0, y0] = line[k];
    // (Of a ring's corners the first and the last are further down.)
    const slope = (more: number) => (i: number) => (i === 0 || i === 3 ? y1 : y0) + more;
    const tone = mix(WALL, k === 1 ? OCHRE : GREY, 0.15 + 0.3 * hash(b0, k));
    block([near, far], strip(at, d0, d1, b0, b1), () => low - 0.4, slope(-0.07), tone);
    const [c0, c1] = [k ? d0 : d0 - 0.03, k < 2 ? d1 : d1 + 0.03];
    block([near, far], strip(at, c0, c1, b0 - 0.03, b1 + 0.03), slope(-0.07), slope(0), CAP);
  });
}

/** Junipers and, above them, yellow shrubs on a slope between two such walls; a bench before it. */
function bed(m: HdMasonry, ground: Ground, [b0, b1]: number[], rnd: () => number): void {
  const at = levels(ground, b0, b1);
  const [c0, c1] = [b0 + THICK, b1 - THICK];
  cheek(m, at, b0, c0);
  cheek(m, at, c1, b1);
  const { near, far } = m.standing(...floorAt(at(b0).e + 1, (b0 + b1) / 2));
  const front = REACH - 0.62;
  const low = (i: number) => at(which(i, c0, c1)).low;
  const top = (i: number) => at(which(i, c0, c1)).top;
  const soil = (i: number) => (i === 0 || i === 3 ? low(i) + 0.32 : top(i) + 0.1);
  block([near, far], strip(at, -0.3, front, c0, c1), (i) => low(i) - 0.4, soil, 0x4b4a33);
  // At its foot a low wall, to sit on.
  block(
    [near, far],
    strip(at, front, REACH - 0.14, c0, c1),
    (i) => low(i) - 0.4,
    (i) => low(i) + 0.38,
    WALL,
  );
  block(
    [near, far],
    strip(at, front - 0.02, REACH - 0.1, c0, c1),
    (i) => low(i) + 0.38,
    (i) => low(i) + 0.45,
    0x5b3a2c,
    CODE.material('wood'),
  );
  for (let d = -0.1; d < front - 0.15; d += 0.42)
    for (let b = c0 + 0.25; b < c1 - 0.1; b += 0.5) {
      const upper = d < 0.3;
      const k = (d + 0.3) / (front + 0.3);
      const { e, top: hi, low: lo } = at(b);
      const [x, z] = floorAt(e + d + rnd() * 0.12, b + (rnd() - 0.5) * 0.2);
      const y = hi + 0.1 + (lo + 0.32 - hi - 0.1) * k;
      const tall = upper ? 0.5 + rnd() * 0.15 : 0.3 + rnd() * 0.12;
      m.shrubs.push({
        at: [x, y - 0.05, z],
        wide: 0.62 + rnd() * 0.2,
        tall,
        look: rnd(),
        tone: upper ? [1.35, 1.12, 0.35] : [0.4 + rnd() * 0.12, 0.52, 0.5],
      });
    }
}

/** A bin of dark, rusty steel. */
function bin(m: HdMasonry, ground: Ground, a: number, b: number): void {
  const [x, z] = floorAt(a, b);
  const y = ground(x, z);
  const { near, far } = m.standing(x, z);
  const [s, r] = [0.21, 0.25];
  const hex = 0x4a2a22;
  block(
    [near, far],
    area(a - s, a + s, b - s, b + s),
    () => y - 0.2,
    () => y + 0.82,
    hex,
    CODE.paint,
  );
  block(
    [near],
    area(a - s + 0.03, a + s - 0.03, b - s + 0.03, b + s - 0.03),
    () => y + 0.82,
    () => y + 0.92,
    0x1d1b1a,
    CODE.paint,
  );
  block(
    [near, far],
    area(a - r, a + r, b - r, b + r),
    () => y + 0.92,
    () => y + 0.99,
    hex,
    CODE.paint,
  );
  m.busy.push([x, z, 0.4]);
}

/** The cascade: from … to along it, how thick its wall is, and how far the basin reaches. */
const CASCADE = { from: 0.25, to: 6.6, thick: 0.55, water: 1.4, rim: 0.42 };
/** Where its wall begins: behind the upper pavement all along it. */
const BEHIND = Math.max(
  ...[0, 0.5, 1].map((k) => edge(CASCADE.from + (CASCADE.to - CASCADE.from) * k)),
);
/** Its water falls here. */
const FALL = [3.55, 6.1];

function cascade(m: HdMasonry, ground: Ground): void {
  const { from, to, thick, water, rim } = CASCADE;
  const at = levels(ground, from, to);
  const e = BEHIND;
  const [w0, w1] = [e + thick, e + thick + water];
  const mid = floorAt(w0 + 1, (from + to) / 2);
  const foot = Math.min(...[from, to].map((b) => at(b).low));
  const top = Math.max(at(from).top, at(to).top) + 0.44;
  const { near, far } = m.standing(...mid);
  const both = [near, far];
  const [sill, level] = [foot + 0.56, foot + 0.4];
  const flat = (y: number) => () => y;
  // The high wall; where the water falls it stands back under its slab.
  const wall = (b0: number, b1: number, back: number) =>
    block(both, area(e - 0.35, w0 - back, b0, b1), flat(foot - 0.4), flat(top - 0.08), WALL);
  wall(from - rim, FALL[0], 0);
  wall(FALL[0], FALL[1], 0.22);
  wall(FALL[1], to + rim, 0);
  block(
    both,
    area(e - 0.4, w0 + 0.04, from - rim - 0.04, to + rim + 0.04),
    flat(top - 0.08),
    flat(top),
    CAP,
  );
  // Its courses.
  for (const y of [foot + 0.86, foot + 1.18])
    if (y < top - 0.15)
      block(
        [near],
        area(w0 - 0.02, w0 + 0.003, from - rim, FALL[0]),
        flat(y),
        flat(y + 0.012),
        0x6d6353,
      );
  // The low walls round the water: people sit on them.
  for (const [a0, a1, b0, b1] of [
    [w1, w1 + rim, from - rim, to + rim],
    [w0 - 0.02, w1, from - rim, from],
    [w0 - 0.02, w1, to, to + rim],
  ]) {
    block(both, area(a0, a1, b0, b1), flat(foot - 0.5), flat(sill - 0.07), mix(WALL, GREY, 0.3));
    block(both, area(a0, a1, b0, b1), flat(sill - 0.07), flat(sill), CAP);
  }
  const pool = [...area(w0 - 0.25, w1, from, to)].reverse().map(([x, z]) => [x, level, z]);
  for (const put of both) put(pool, FLAT, CODE.tinted, 0x55757a);
  // A curtain of water, in strands.
  const N = 72;
  const H = 7;
  const drop = (i: number, k: number): P3 => {
    const b = FALL[0] + ((FALL[1] - FALL[0]) * k) / N;
    const f = i / H;
    const wave = 0.012 * Math.sin(k * 1.3) * f + 0.006 * Math.sin(k * 2.9 + i);
    const [x, z] = floorAt(w0 - 0.05 + 0.3 * Math.sqrt(f) + wave, b);
    return [x, top - 0.1 - (top - 0.1 - level) * f * f * 0.35 - (top - 0.1 - level) * f * 0.65, z];
  };
  const curtain = Array.from({ length: H + 1 }, (_, i) =>
    Array.from({ length: N + 1 }, (_, k) => drop(i, k)),
  );
  const { near: net, far: plain } = m.rounded(...mid);
  const glint = (i: number, k: number) =>
    mix(0x6f8286, 0xe6eff1, hash(k, 3) ** 1.6 * 0.85 + 0.15 * hash(k, i, 5) + 0.05 * i);
  for (const put of [net, plain])
    put(curtain, glint, { code: CODE.cloth, gloss: 0.12, open: true });
  // Where it comes down the water is white.
  const [f0, f1] = [w0 + 0.12, w0 + 0.62];
  const foam = [...area(f0, f1, FALL[0], FALL[1])].reverse().map(([x, z]) => [x, level + 0.012, z]);
  near(foam, FLAT, CODE.paint, 0xd4e2e4);
  for (const b of [0.7, 2.6, 4.5, 6.1])
    for (const a of [e, e + 1.2, e + 2.4]) m.busy.push([...floorAt(a, b), 0.95]);
}

/** On the wall beside the fall: "Kielce city". */
const WORDS = { b: 1.8, a: BEHIND + CASCADE.thick + 0.03 };
export const civitas = (up: number): Lettering => {
  const [x, z] = floorAt(WORDS.a, WORDS.b);
  const [px, pz] = floorAt(WORDS.a + 1, WORDS.b);
  return {
    x,
    z,
    ground: [x, z],
    up,
    face: [px - x, pz - z],
    w: 2.9,
    h: 0.27,
    fg: '#e2c07a',
    text: 'CIVITAS  KIELCENSIS',
  };
};

/** The row along the block: the middle of the first, and how far apart they are. */
const PILLARS = { along: 14.6, first: 21.1, step: 5.2, count: 7 };
const HALF = 0.58;
/** Heights of the courses of one: six blocks. */
const COURSES = [0.62, 0.56, 0.52, 0.52, 0.52, 0.5];

export const pillars = (): P2[] =>
  Array.from({ length: PILLARS.count }, (_, i) =>
    inSquare(PILLARS.along, PILLARS.first + i * PILLARS.step),
  );

const paint = CODE.paint;
/** Posters: an exhibition's tower in white on dark red, a landscape, a festival in blue, … */
const POSTERS: ((w: Wall, r: (r: Rect) => Rect) => void)[] = [
  (w, r) => {
    w.panel(r([0, 0, 1, 1]), 0.03, paint, 0x6e1f22);
    w.panel(r([0.44, 0.46, 0.56, 0.86]), 0.032, paint, 0xe9dcc9);
    w.panel(r([0.47, 0.86, 0.53, 0.92]), 0.032, paint, 0xe9dcc9);
    for (const y of [0.52, 0.62, 0.72])
      w.panel(r([0.48, y, 0.52, y + 0.05]), 0.034, paint, 0x6e1f22);
    w.panel(r([0.14, 0.32, 0.86, 0.41]), 0.032, paint, 0xe9dcc9);
    for (const [k, y] of [0.25, 0.19, 0.13, 0.07].entries())
      w.panel(r([0.2 + 0.03 * k, y, 0.8 - 0.03 * k, y + 0.022]), 0.032, paint, 0xcdb9a6);
  },
  (w, r) => {
    w.panel(r([0, 0, 1, 1]), 0.03, paint, 0xeceae2);
    w.panel(r([0.08, 0.3, 0.92, 0.94]), 0.032, paint, 0x9cc4d6);
    w.panel(r([0.08, 0.3, 0.92, 0.55]), 0.033, paint, 0x7f9f4c);
    w.panel(r([0.4, 0.42, 0.92, 0.68]), 0.034, paint, 0x3f6a43);
    w.panel(r([0.14, 0.5, 0.36, 0.62]), 0.034, paint, 0xd9b354);
    w.panel(r([0.08, 0.16, 0.7, 0.23]), 0.032, paint, 0x2e3b33);
    w.panel(r([0.08, 0.08, 0.5, 0.11]), 0.032, paint, 0x7c8580);
  },
  (w, r) => {
    w.panel(r([0, 0, 1, 1]), 0.03, paint, 0x27407f);
    w.panel(r([0.76, 0, 1, 1]), 0.032, paint, 0xe8e9ee);
    w.panel(r([0.08, 0.7, 0.68, 0.8]), 0.032, paint, 0xf1c93b);
    w.panel(r([0.08, 0.56, 0.6, 0.62]), 0.032, paint, 0xe8e9ee);
    for (const y of [0.42, 0.34, 0.26])
      w.panel(r([0.08, y, 0.62, y + 0.03]), 0.032, paint, 0xa9b6dc);
  },
  (w, r) => {
    w.panel(r([0, 0, 1, 1]), 0.03, paint, 0x26282b);
    w.panel(r([0.5, 0.3, 0.9, 0.62]), 0.032, paint, 0xd8d6cf);
    w.panel(r([0.12, 0.6, 0.3, 0.78]), 0.032, paint, 0xb9b6ae);
    w.panel(r([0.1, 0.84, 0.9, 0.92]), 0.032, paint, 0xd8d6cf);
    w.panel(r([0, 0, 1, 0.14]), 0.032, paint, 0xe9e7e0);
  },
];

function pillar(m: HdMasonry, ground: Ground, [x, z]: P2, i: number): void {
  // Along the block, and out into the square.
  const [ux, uz] = [-0.45, 0.893];
  const at = (u: number, out: number): P2 => [x + ux * u + 0.893 * out, z + uz * u + 0.45 * out];
  const y = Math.min(
    ...[-1, 1].flatMap((s) => [-1, 1].map((q) => ground(...at(s * HALF, q * HALF)))),
  );
  const { near, far } = m.standing(x, z);
  const ring = (h: number): P2[] => [at(-h, -h), at(-h, h), at(h, h), at(h, -h)];
  const high = COURSES.reduce((s, h) => s + h, 0);
  block(
    [near],
    ring(HALF - 0.03),
    () => y - 0.3,
    () => y + high - 0.1,
    0x5b564b,
  );
  let h = y;
  COURSES.forEach((tall, k) => {
    const [a, b] = [hash(i, k, 1), hash(i, k, 2)];
    // Pale, grey where it is weathered, ochre here and there and mostly further down.
    const tone = mix(
      mix(CREAM, GREY, a * 0.8),
      OCHRE,
      b > 0.6 - (k < 2 ? 0.25 : 0) ? 0.25 + b * 0.35 : 0,
    );
    const low = h;
    block(
      [near],
      ring(HALF),
      () => (k ? low + 0.018 : y - 0.3),
      () => low + tall,
      tone,
    );
    h += tall;
  });
  block(
    [far],
    ring(HALF),
    () => y - 0.3,
    () => y + high,
    mix(CREAM, GREY, 0.45),
  );
  // What is on in the galleries: towards the race, and towards those who come up from the park.
  const faces: [P2, P2, number][] = [
    [at(HALF, HALF), at(-HALF, HALF), 0],
    [at(HALF, -HALF), at(HALF, HALF), 1],
  ];
  for (const [p, q, side] of faces) {
    if ((i + side * 2) % 3 === 2) continue;
    for (const put of [near, far]) {
      const w = new Wall(put, [p[0], y, p[1]], q, high, 0xffffff);
      const [l, b, wide, tall] = [0.17, 1.55, 0.82, 1.26];
      const r = ([u0, v0, u1, v1]: Rect): Rect => [
        l + u0 * wide,
        b + v0 * tall,
        l + u1 * wide,
        b + v1 * tall,
      ];
      w.block([l - 0.02, b - 0.02, l + wide + 0.02, b + tall + 0.02], 0.026, 0xd9d9d4, {
        code: paint,
      });
      POSTERS[(i * 3 + side) % POSTERS.length](w, r);
    }
  }
  m.busy.push([x, z, HALF + 0.35]);
}

/** Before Kiełek the upper way comes down in a bend: a low wall on the inside of it, from the last bed. */
function parapet(m: HdMasonry, t: Track, ground: Ground): void {
  const b = BEDS[1][1];
  const [x, z] = floorAt(edge(b), b);
  const { s: from } = t.project(x, ground(x, z), z);
  const at = (k: number, out: number): P2 => {
    const p = t.pointAt(from + k, -out);
    return [p.x, p.z];
  };
  const [N, LONG] = [12, 27];
  const { near, far } = m.standing(x, z);
  const high = (k: number) => ground(...at(k, PAVED - 0.5));
  for (let i = 0; i < N; i++) {
    const [k0, k1] = [(LONG * i) / N, (LONG * (i + 1)) / N];
    const ring = (o0: number, o1: number) => [at(k0, o1), at(k0, o0), at(k1, o0), at(k1, o1)];
    const end = (j: number) => (j < 2 ? k0 : k1);
    const [o0, o1] = [PAVED - 0.24, PAVED + 0.16];
    const top = (more: number) => (j: number) => high(end(j)) + 0.4 + more;
    const tone = mix(WALL, i % 2 ? OCHRE : GREY, 0.15 + 0.3 * hash(i, 9));
    block([near, far], ring(o0, o1), (j) => high(end(j)) - 1.1, top(-0.07), tone);
    block([near, far], ring(o0 - 0.03, o1 + 0.03), top(-0.07), top(0), CAP);
    m.busy.push([...at((k0 + k1) / 2, PAVED), 0.6]);
  }
}

export function artistsSquare(m: HdMasonry, t: Track, ground: Ground): void {
  const rnd = mulberry32(2006);
  cascade(m, ground);
  for (const f of FLIGHTS) flight(m, ground, f);
  for (const b of BEDS) bed(m, ground, b, rnd);
  // The wall at the end of the basin closes the first steps; nobody stands on any of them.
  for (let b = FLIGHTS[0][0]; b < BEDS[1][1]; b += 0.9)
    for (const d of [0.1, 1.2]) m.busy.push([...floorAt(edge(b) + d, b), 0.75]);
  for (const b of [BEDS[0][0] - 0.5, BEDS[0][1] + 0.5, BEDS[1][0] - 0.5])
    bin(m, ground, edge(b) + REACH + 0.05, b);
  parapet(m, t, ground);
  pillars().forEach((p, i) => pillar(m, ground, p, i));
}

/** Is a place clear of both ways of the race? (For tests.) */
export const clearance = (p: P2): number => Math.min(offLap(p, EAST), offLap(p, WEST));
