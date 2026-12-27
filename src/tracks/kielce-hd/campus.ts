import { KIELCE } from '../kielce-real/town';
import type { Building } from '../real-town/map';
import type { P2 } from '../real-town/roof';
import type { Lettering } from '../real-town/spec';
import type { RealTerrain } from '../real-town/terrain';
import { middle } from './flats';
import type { HdMasonry } from './masonry';
import { CODE } from './materials';
import { Wall, type Put } from './relief';

/**
 * The main buildings of the Politechnika behind its gate, which the exported map lacks: four long
 * wings side by side with white end walls and thin blue strips, galleries on splayed legs between
 * them, and the white lecture hall that carries the name. Outlines read off OpenStreetMap's map,
 * looks and heights after a photograph on inwestycje.kielce.pl (2014).
 */

/** Along the wings, away from the gate, and across them. */
const [ALONG, ACROSS]: [P2, P2] = [
  [0.469, -0.883],
  [0.883, 0.469],
];
const step = ([x, z]: P2, a: number, b: number): P2 => [
  x + ALONG[0] * a + ACROSS[0] * b,
  z + ALONG[1] * a + ACROSS[1] * b,
];

/** Wings A to D: the western corner of the end that looks to the south, width and length. */
const WINGS: { at: P2; wide: number; long: number }[] = [
  { at: [504.6, -934.2], wide: 16.6, long: 79 },
  { at: [549.4, -909.4], wide: 17.5, long: 77 },
  { at: [595.7, -884.3], wide: 15.9, long: 72 },
  { at: [642.6, -852.5], wide: 16.5, long: 77 },
];
const FLOORS = 6;
const STOREY = 3.6;

/** What else belongs to it: storeys, and the outline. */
const OTHERS: [floors: number, ring: P2[]][] = [
  // The long building across the wings' ends, and the workshops behind it.
  [
    3,
    [
      [552.6, -989.9],
      [558.7, -1001.4],
      [696.1, -928],
      [690, -916.5],
    ],
  ],
  [
    2,
    [
      [582.7, -1035.6],
      [605.1, -1024.1],
      [583.9, -987.9],
      [562.6, -999.3],
    ],
  ],
  [
    2,
    [
      [624.3, -1013.4],
      [652.5, -1001.2],
      [630.3, -963.2],
      [605.6, -976.4],
    ],
  ],
  [
    2,
    [
      [675, -985.5],
      [697.3, -973.9],
      [676.4, -938.6],
      [654.2, -950.4],
    ],
  ],
  [
    3,
    [
      [720.8, -957.5],
      [743.8, -948],
      [717.8, -899.6],
      [696.5, -911.5],
    ],
  ],
  // Energis, right by Warszawska.
  [
    4,
    [
      [536.3, -1056.3],
      [555.1, -1047.1],
      [536.6, -1011.5],
      [516.5, -1016.8],
      [524, -1033],
      [529.3, -1042],
    ],
  ],
  // The main hall, then the library with the rector's office.
  [
    3,
    [
      [676.8, -861],
      [685.8, -862.5],
      [707.1, -869.8],
      [715.9, -839.7],
      [691.9, -832.4],
      [682.1, -836.5],
    ],
  ],
  [
    3,
    [
      [601.2, -837.9],
      [635, -849.1],
      [645.9, -843.1],
      [652, -841.2],
      [656.7, -826.2],
      [661.4, -813],
      [656.3, -797.4],
      [643.5, -806.8],
      [636.9, -801.7],
      [624.7, -800.8],
      [615.8, -814.9],
      [597.8, -828.1],
    ],
  ],
];

/** The galleries, and the lecture hall, which the map has as plain houses. */
const GALLERIES: P2[] = [
  [537, -922],
  [583, -897],
  [629, -872],
];
const HALL: P2 = [553.5, -898];
export const isCampus = (b: Building): boolean => {
  const [x, z] = middle(b.ring);
  return [HALL, ...GALLERIES].some((p) => Math.hypot(p[0] - x, p[1] - z) < 2.5);
};

const area = (ring: P2[]) =>
  ring.reduce((s, [x, z], i) => {
    const [a, b] = ring[(i + 1) % ring.length];
    return s + x * b - a * z;
  }, 0);

let built: Building[] | null = null;

export function campus(): Building[] {
  if (built) return built;
  const { lap } = KIELCE.map;
  const make = (floors: number, ring: P2[], look: number): Building => {
    const turned = area(ring) > 0 ? ring : [...ring].reverse();
    const off = Math.min(
      ...ring.flatMap(([x, z]) => lap.map(([a, , b]) => Math.hypot(a - x, b - z))),
    );
    return {
      type: 'public',
      floors,
      roof: 'flat',
      angle: Math.atan2(ALONG[1], ALONG[0]) + Math.PI,
      look,
      tone: 0,
      gate: false,
      part: false,
      castle: false,
      dist: Math.round(off / 5) * 5,
      ring: Float32Array.from(turned.flat()),
    };
  };
  built = [
    ...WINGS.map(({ at, wide, long }, i) =>
      make(FLOORS, [at, step(at, 0, wide), step(at, long, wide), step(at, long, 0)], i),
    ),
    ...OTHERS.map(([floors, ring], i) => make(floors, ring, i + 4)),
  ];
  return built;
}

const [WHITE, CREAM, BLUE] = [0xf2f1ec, 0xece6d4, 0x7fb9e2];
export const campusFacades = () => [
  ...WINGS.map(({ at }) => ({ at: step(at, 5, 5), hex: CREAM })),
  { at: [535, -1030] as P2, hex: WHITE },
];

/** The name on the lecture hall's front, which looks to the gate. */
const FRONT: [P2, P2] = [
  [543, -895],
  [557, -887],
];
export const campusLetters = (): Lettering[] => {
  const [[ax, az], [bx, bz]] = FRONT;
  const l = Math.hypot(bx - ax, bz - az);
  const face: P2 = [-(bz - az) / l, (bx - ax) / l];
  return [
    ['POLITECHNIKA', 7.8, 9.4],
    ['ŚWIĘTOKRZYSKA', 6.2, 10.6],
  ].map(([text, up, w]) => ({
    x: (ax + bx) / 2 + face[0] * 0.16,
    z: (az + bz) / 2 + face[1] * 0.16,
    up: up as number,
    ground: HALL,
    face,
    w: w as number,
    h: 1.15,
    fg: '#2c2e33',
    text: text as string,
  }));
};

export function buildCampus(m: HdMasonry, terrain: RealTerrain): void {
  for (const { at, wide, long } of WINGS) {
    const ring = [at, step(at, 0, wide), step(at, long, wide), step(at, long, 0)];
    const h = ring.map((p) => terrain.heightAt(...p));
    const [low, high] = [Math.min(...h), Math.max(...h)];
    // (Where ../real-town/town.ts puts its ground floor.)
    const base = Math.max((low + high) / 2, high - 1.1) + 0.1;
    const tall = base + FLOORS * STOREY + 0.5 - (low - 1);
    const [x, z] = step(at, long / 2, wide / 2);
    m.goto(x, z);
    const put = m.here();
    // The end walls are blank and white, with a blue strip down their middle.
    for (const [a, b] of [
      [ring[0], ring[1]],
      [ring[2], ring[3]],
    ]) {
      const w = new Wall(put, [a[0], low - 1, a[1]], b, tall, WHITE);
      w.block([-0.3, 0, w.length + 0.3, tall], 0.25, WHITE, { code: CODE.render, back: -0.3 });
      w.panel([w.length / 2 - 0.8, 0, w.length / 2 + 0.8, tall], 0.29, CODE.render, BLUE);
    }
    for (const [a, b, from] of [
      [ring[1], ring[2], 0],
      [ring[3], ring[0], 1],
    ] as const) {
      const w = new Wall(put, [a[0], low - 1, a[1]], b, tall, BLUE);
      for (const d of [7.2, 9.8, 12.4, long - 9]) {
        const u = from ? w.length - d : d;
        w.block([u - 0.28, 0, u + 0.28, tall], 0.12, BLUE, { code: CODE.render });
      }
      w.block([0, tall - 0.35, w.length, tall], 0.2, 0x8f9597, { code: CODE.paint });
    }
    // Lift houses on the roof.
    for (const f of [0.18, 0.62])
      m.box(
        ...at3(step(at, long * f, wide / 2), low - 1 + tall),
        [9, 2.4, 6],
        angle,
        'plaster',
        CREAM,
      );
  }
  const blocks = KIELCE.map.buildings().filter(isCampus);
  for (const { ring } of blocks) {
    const mid = middle(ring);
    const hall = Math.hypot(mid[0] - HALL[0], mid[1] - HALL[1]) < 2.5;
    const y = terrain.heightAt(...mid);
    m.goto(...mid);
    const p = Array.from({ length: ring.length / 2 }, (_, i): P2 => [ring[i * 2], ring[i * 2 + 1]]);
    onLegs(m.here(), p, y, hall ? [3.3, 10.1] : [2.6, 6.5], hall);
  }
}

const angle = Math.atan2(ALONG[1], ALONG[0]);
const at3 = ([x, z]: P2, y: number): [number, number, number] => [x, y, z];

const FLAT = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
];

/** A white box between two heights, on legs that lean apart; a gallery has windows all along. */
function onLegs(put: Put, ring: P2[], y: number, [y0, y1]: [number, number], plain: boolean): void {
  const n = ring.length;
  const flat = (h: number, turned: boolean, hex: number) => {
    const p = ring.map(([x, z]) => [x, y + h, z]);
    if (n === 4) put(turned ? p : p.reverse(), FLAT, CODE.render, hex, turned ? 0.5 : 1);
  };
  flat(y1, false, 0x8b8f90);
  flat(y0, true, plain ? WHITE : BLUE);
  for (let i = 0; i < n; i++) {
    // (The map goes round its houses the other way.)
    const [b, a] = [ring[i], ring[(i + 1) % n]];
    const w = new Wall(put, [a[0], y, a[1]], b, y1, WHITE);
    const l = w.length;
    w.panel([0, y0, l, y1], 0, CODE.render, WHITE);
    w.block([0, y1 - 0.12, l, y1 + 0.1], 0.08, 0x8f9597, { code: CODE.paint });
    if (l < 6) continue;
    if (!plain) {
      w.panel([0.4, y0 + 1.35, l - 0.4, y0 + 2.75], 0.02, CODE.glazing, 0x3a4147, 1, [
        0,
        0.68,
        l / 5.2,
        0,
      ]);
      const panes = Math.round(l / 1.3);
      for (let k = 0; k <= panes; k++) {
        const u = 0.4 + ((l - 0.8) * k) / panes;
        w.block([u - 0.05, y0 + 1.35, u + 0.05, y0 + 2.75], 0.05, WHITE, {
          code: CODE.paint,
          ends: false,
        });
      }
    }
    // Legs in pairs, like a row of Vs.
    const pairs = Math.max(1, Math.round(l / 7));
    for (let k = 0; k < pairs; k++) {
      const u = (l * (k + 0.5)) / pairs;
      for (const s of [-1, 1]) {
        const q = (d: number, h: number, out: number) => w.at(u + s * d, h, out);
        const [f, r] = [-0.5, -0.9];
        const face = [q(0.1, -0.4, f), q(0.7, -0.4, f), q(1.9, y0, f), q(1.2, y0, f)];
        const back = [q(0.1, -0.4, r), q(0.7, -0.4, r), q(1.9, y0, r), q(1.2, y0, r)];
        const quad = (c: number[][], open: number) =>
          put(s > 0 ? c : [...c].reverse(), FLAT, CODE.render, 0xe2dfd6, open);
        quad(face, 0.8);
        quad([face[1], back[1], back[2], face[2]], 0.7);
        quad([back[0], face[0], face[3], back[3]], 0.6);
      }
    }
  }
}
