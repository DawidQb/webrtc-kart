import type { Building, TownMap } from '../real-town/map';
import type { P2 } from '../real-town/roof';
import type { RealTerrain } from '../real-town/terrain';
import { middle } from './flats';
import type { HdMasonry } from './masonry';
import { CODE } from './materials';
import { hash, Wall, type Put } from './relief';

/**
 * The gate of the Politechnika at the corner of Warszawska, "the pyramid": split from top to
 * bottom, with the way in between its halves. Outside it is laid with courses of sandstone; the
 * faces of the split are granite, polished until it mirrors like glass. The outlines are those of
 * OpenStreetMap; the shape and height come from a photograph on inwestycje.kielce.pl (2014),
 * from which the place it was taken at could be worked out.
 */

/** Each half: its split from left to right as seen from the way between, and the outer corner. */
const HALVES: { split: [P2, P2]; corner: P2; tip?: number }[] = [
  {
    split: [
      [455.2, -886.6],
      [467.6, -891.5],
    ],
    corner: [458, -894.9],
  },
  {
    split: [
      [465.7, -885.5],
      [453.3, -882.1],
    ],
    corner: [461.2, -877.8],
    // (A corner of it is newer than the rest.)
    tip: 0xe4e2da,
  },
];
const HIGH = 5.9;

const STONE = 0x8a857b;
const GRANITE = 0x3a332e;

/** The paved square round it. */
export const SQUARE: P2[] = [
  [443.5, -908],
  [449.8, -906.5],
  [454, -901.3],
  [465.6, -896.4],
  [477.7, -900.5],
  [480, -893],
  [469.4, -877.6],
  [469.8, -875.3],
  [459.2, -871.2],
  [463.8, -868.6],
  [463, -865],
  [456.6, -861],
  [452, -856],
  [451, -866],
  [447, -870.5],
  [442, -869.7],
  [437.4, -866],
  [436.7, -862],
  [430.3, -867],
  [427, -878],
  [429.5, -889],
  [433, -888],
  [441, -894],
  [438, -902.4],
];
export const gateGround = (): ReturnType<TownMap['ground']> => [
  { kind: 'z', ring: Float32Array.from(SQUARE.flat()) },
];

/** The two halves as the map has them: a shed and a house. */
export const isGate = (b: Building): boolean => {
  const [x, z] = middle(b.ring);
  return HALVES.some(({ split: [p, q], corner: r }) => {
    const [a, c] = [0, 1].map((k) => (p[k] + q[k] + r[k]) / 3);
    return Math.hypot(a - x, c - z) < 1.5;
  });
};

type V3 = [number, number, number];
const mix = (a: V3, b: V3, f: number): V3 => a.map((v, i) => v + (b[i] - v) * f) as unknown as V3;

/** A leaning side with its courses of stone, each a little over the one below. */
function courses(put: Put, [l, r, apex]: [V3, V3, V3], near: boolean, tip?: number): void {
  const [u, v] = [
    [r[0] - l[0], r[1] - l[1], r[2] - l[2]],
    [apex[0] - l[0], apex[1] - l[1], apex[2] - l[2]],
  ];
  const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const long = Math.hypot(...n);
  const over = (p: V3, d: number): V3 => p.map((q, i) => q + (n[i] / long) * d) as unknown as V3;
  const flat = (count: number) =>
    [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ].slice(0, count);
  if (!near) return put([l, r, apex], flat(3), CODE.material('concrete'), STONE);
  const COUNT = 38;
  const wide = Math.hypot(...u);
  for (let k = 0; k < COUNT; k++) {
    const [f0, f1] = [k / COUNT, (k + 1) / COUNT];
    const [a0, b0, a1, b1] = [
      mix(l, apex, f0),
      mix(r, apex, f0),
      mix(l, apex, f1),
      mix(r, apex, f1),
    ];
    const slabs = Math.max(1, Math.round((wide * (1 - f0)) / 0.72));
    for (let i = 0; i < slabs; i++) {
      // (The joints of one course are not above those of the last.)
      const at = (j: number) =>
        j <= 0 || j >= slabs ? j / slabs : (j + (hash(k, j, wide) - 0.5) * 0.6) / slabs;
      const [s0, s1] = [at(i), at(i + 1)];
      const look = hash(k * 3, i, wide * 7);
      const c = 0.84 + look * 0.26;
      const grey = [16, 8, 0].reduce(
        (h, s) => h | (Math.min(255, Math.round(((STONE >> s) & 255) * c)) << s),
        0,
      );
      const hex = tip !== undefined && k > COUNT - 4 ? tip : grey;
      const lip = 0.035 + look * 0.02;
      const [p, q] = [mix(a0, b0, s0), mix(a0, b0, s1)];
      const [p1, q1] = [over(p, lip), over(q, lip)];
      const top = k === COUNT - 1 ? [apex] : [mix(a1, b1, s1), mix(a1, b1, s0)];
      put([p1, q1, ...top], flat(2 + top.length), CODE.material('concrete'), hex);
      put([p, q, q1, p1], flat(4), CODE.material('concrete'), hex, 0.35);
    }
  }
}

export function politechnikaGate(m: HdMasonry, terrain: RealTerrain): void {
  for (const { split, corner, tip } of HALVES) {
    const [p, q] = split;
    const [x, z] = [0, 1].map((k) => (p[k] + q[k] + corner[k]) / 3);
    const y = Math.min(...[p, q, corner].map((c) => terrain.heightAt(...c))) - 0.05;
    m.goto(x, z);
    const { near, far } = m.standing(x, z);
    const PLINTH = 0.32;
    const up = ([a, b]: P2): V3 => [a, y + PLINTH, b];
    const apex: V3 = [(p[0] + q[0]) / 2, y + HIGH, (p[1] + q[1]) / 2];
    for (const put of [near, far]) {
      const ring = [p, q, corner];
      ring.forEach((a, i) => {
        const b = ring[(i + 1) % 3];
        const w = new Wall(put, [a[0], y - 0.4, a[1]], b, PLINTH + 0.4, 0x8a8378);
        if (i === 0) {
          // Slabs of granite, a metre and a quarter long and half as high.
          const l = w.length;
          w.panel([0, 0, l, PLINTH + 0.4], 0, CODE.granite, GRANITE, 0.8, [0, 0.6, l / 1.25, 0]);
          put(
            [up(a), up(b), apex],
            [
              [0, 0],
              [l / 1.25, 0],
              [l / 2.5, (HIGH - PLINTH) / 0.62],
            ],
            CODE.granite,
            GRANITE,
          );
          return;
        }
        w.block([-0.1, 0, w.length + 0.1, PLINTH + 0.4], 0.14, w.hex, { bottom: false });
        courses(put, [up(a), up(b), apex], put === near, tip);
      });
    }
    m.busy.push([x, z, 6]);
  }
}
