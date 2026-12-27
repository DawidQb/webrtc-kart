import { mulberry32 } from '../../util/rng';
import type { P2 } from '../real-town/roof';
import type { RealTerrain } from '../real-town/terrain';
import { offLap } from './lap';
import type { HdMasonry, Net } from './masonry';
import { CODE } from './materials';
import { tube, type P3 } from './people';
import type { Put } from './relief';
import { frame, shapes, smooth, turned, type At, type Tint } from './sculpt';

/**
 * Kiełek, the wild boar that gave Kielce its name: 2.2 m of grey sandstone by Bolesław Michałek
 * (2006). He stands on a rock grown over with leaves, in a frame of granite filled with cobbles,
 * and looks down Plac Artystów to Sienkiewicza. Round him lie the six bronze plates with the
 * legend, and round those are benches, clipped limes and beds. After photographs of the place;
 * where he, the benches and the paths are comes from OpenStreetMap.
 */

/** In the middle of the round place before the gallery (50.87070 N, 20.62753 E). */
export const KIELEK: P2 = [-257.7, 100.2];
/** The fountain nearer to the street, between the two ways of the race: its water and its rim. */
const WATER: P2[] = [
  [-258.4, 48.3],
  [-255, 49.3],
  [-256.8, 55.3],
  [-260.1, 54.2],
];
const PLATFORM = WATER.map(([x, z]): P2 => {
  const [dx, dz] = [x + 257.57, z - 51.77];
  const k = 1 + 0.75 / Math.hypot(dx, dz);
  return [-257.57 + dx * k, 51.77 + dz * k];
});

/** He looks a little east of north. */
const AZIMUTH = (12 * Math.PI) / 180;
const YAW = Math.atan2(Math.sin(AZIMUTH), -Math.cos(AZIMUTH));

const LIGHT = 0xaba9a3;
const DARK = 0x6d6b66;
const GRANITE = 0xc3c0ba;

/** The hexagonal frame: from its middle to a corner, how wide its rim is, and how high. */
const HEXAGON = 1.7;
const RIM = 0.4;
const HIGH = 0.25;
/** Fieldstones as far as here, setts to the benches. */
const STONES_TO = 3.05;
const SETTS_TO = 5.75;

const blend = (a: number, b: number, k: number): number => {
  const t = Math.max(0, Math.min(1, k));
  const mix = (s: number) => {
    const [p, q] = [(a >> s) & 255, (b >> s) & 255];
    return Math.round(p + (q - p) * t) << s;
  };
  return mix(16) | mix(8) | mix(0);
};
const deg = (a: number) => (a * Math.PI) / 180;

/** From rump to neck: how far forward, the middle's height, half as wide, half as high. */
const BODY = [
  [-0.715, 1.49, 0.01, 0.01],
  [-0.7, 1.49, 0.11, 0.13],
  [-0.65, 1.51, 0.19, 0.22],
  [-0.55, 1.54, 0.245, 0.29],
  [-0.4, 1.6, 0.27, 0.34],
  [-0.2, 1.67, 0.285, 0.4],
  [0, 1.7, 0.3, 0.455],
  [0.15, 1.695, 0.305, 0.475],
  [0.3, 1.69, 0.29, 0.44],
  [0.42, 1.7, 0.26, 0.37],
  [0.52, 1.72, 0.2, 0.26],
  [0.58, 1.74, 0.1, 0.12],
];

/** From the top of the skull down to the snout: forward, up, half as wide, half as deep. */
const HEAD = [
  [0.46, 2.145, 0.01, 0.01],
  [0.462, 2.13, 0.09, 0.085],
  [0.466, 2.08, 0.16, 0.14],
  [0.473, 1.99, 0.21, 0.175],
  [0.487, 1.88, 0.232, 0.188],
  [0.53, 1.76, 0.218, 0.18],
  [0.6, 1.65, 0.175, 0.15],
  [0.685, 1.563, 0.13, 0.118],
  [0.76, 1.505, 0.103, 0.1],
  [0.81, 1.475, 0.114, 0.105],
  [0.834, 1.457, 0.108, 0.098],
  [0.84, 1.4525, 0.07, 0.062],
  [0.841, 1.4517, 0.004, 0.004],
];

type Hair = (ring: number, point: number) => [across: number, along: number];
/** Puts a body of stone there, with strands of hair or without. */
type Carve = (rings: P3[][], tint?: number | Tint, hair?: Hair, open?: boolean) => void;
const carver =
  (net: Net, at: At): Carve =>
  (rings, tint = LIGHT, hair = () => [0, 0], open = false) =>
    net(
      rings.map((q) => q.map(at)),
      typeof tint === 'number' ? () => tint : tint,
      { code: CODE.carved, hair, open, bold: true },
    );

/**
 * Hair along a body from its first ring: so many strands from its top (or front) round to the
 * other side, the same on both sides, leaning over by `lean` strands a metre.
 */
function strands(rows: P3[][], count: number, lean = 0, front = false): Hair {
  const middles = rows.map((q) =>
    [0, 1, 2].map((j) => q.reduce((sum, p) => sum + p[j], 0) / q.length),
  );
  const far = [0];
  for (let i = 1; i < rows.length; i++)
    far.push(far[i - 1] + Math.hypot(...middles[i].map((v, j) => v - middles[i - 1][j])));
  return (i, k) => {
    const [u, h, f] = rows[i][k].map((v, j) => v - middles[i][j]);
    const turn = Math.abs(Math.atan2(u, front ? f : h)) / Math.PI;
    return [turn * count + far[i] * lean, far[i]];
  };
}

type Limb = [path: P3[], girths: [number, number][]];
const LEGS: Limb[] = [1, -1].flatMap((sd): Limb[] => [
  [
    [
      [sd * 0.1, 1.74, 0.1],
      [sd * 0.165, 1.6, 0.14],
      [sd * 0.2, 1.42, 0.2],
      [sd * 0.19, 1.26, 0.23],
      [sd * 0.18, 1.14, 0.24],
      [sd * 0.18, 1.07, 0.27],
      [sd * 0.18, 0.98, 0.29],
    ],
    [
      [0.05, 0.06],
      [0.142, 0.18],
      [0.13, 0.15],
      [0.09, 0.1],
      [0.068, 0.075],
      [0.078, 0.095],
      [0.07, 0.1],
    ],
  ],
  [
    [
      [sd * 0.09, 1.72, -0.38],
      [sd * 0.145, 1.58, -0.42],
      [sd * 0.18, 1.42, -0.5],
      [sd * 0.19, 1.28, -0.6],
      [sd * 0.185, 1.17, -0.61],
      [sd * 0.185, 1.1, -0.58],
      [sd * 0.185, 1, -0.56],
    ],
    [
      [0.05, 0.08],
      [0.135, 0.22],
      [0.12, 0.17],
      [0.075, 0.085],
      [0.058, 0.066],
      [0.07, 0.085],
      [0.066, 0.09],
    ],
  ],
]);

/** Carved bristles: grooves that run along a body from its first ring, and wave a little. */
function carved(rows: P3[][], strands: number, deep: number, ends = 3): [P3[][], Tint] {
  const n = rows[0].length;
  const wave = (i: number, k: number) =>
    Math.sin((k / n) * strands * Math.PI * 2 + 1.5 * Math.sin(i * 0.42 + (k / n) * 19)) * 0.65 +
    Math.sin((k / n) * (strands * 0.63) * Math.PI * 2 - i * 0.55) * 0.35;
  const fade = (i: number) => Math.min(1, i / ends, (rows.length - 1 - i) / ends);
  return [
    rows.map((q, i) => {
      const c = [0, 1, 2].map((j) => q.reduce((s, p) => s + p[j], 0) / n);
      return q.map((p, k): P3 => {
        const d = p.map((v, j) => v - c[j]);
        const l = Math.hypot(...d) || 1;
        const out = 1 + (wave(i, k) * deep * fade(i)) / l;
        return [c[0] + d[0] * out, c[1] + d[1] * out, c[2] + d[2] * out];
      });
    }),
    (i, k) => blend(DARK, LIGHT, 0.62 + 0.48 * wave(i, k)),
  ];
}

const along = (rows: number[][], n: number): P3[][] =>
  tube(
    rows.map(([f, h]): P3 => [0, h, f]),
    rows.map(([, , a, b]): [number, number] => [a, b]),
    n,
  );

function animal(fine: Carve): void {
  /** With locks cut out of it, and hair over those. */
  const shaggy = (
    rows: P3[][],
    [locks, deep, ends]: [number, number, number?],
    count: number,
    lean = 0,
    front = false,
  ) => {
    const [cut, tint] = carved(rows, locks, deep, ends);
    fine(cut, tint, strands(rows, count, lean, front));
  };
  shaggy(along(smooth(BODY, 5), 54), [13, 0.014], 46, -16);
  // (The snout is bare.)
  const skull = along(smooth(HEAD, 4), 44);
  const [face, tint] = carved(skull, 7, 0.004, 14);
  const fur = strands(skull, 30, 0, true);
  fine(face, tint, (i, k) => {
    const [across, far] = fur(i, k);
    const bald = Math.max(0, Math.min(1, (far - 0.33) / 0.14));
    return [across * (1 - bald), far * (1 - bald)];
  });
  // Shaggy cheeks, from the ears down to the beard.
  for (const u of [-1, 1]) {
    const cheek = smooth(
      [
        [0.13, 2.02, 0.36, 0.03, 0.03],
        [0.165, 1.92, 0.385, 0.085, 0.11],
        [0.17, 1.78, 0.42, 0.09, 0.13],
        [0.145, 1.64, 0.47, 0.085, 0.12],
        [0.1, 1.51, 0.53, 0.06, 0.085],
        [0.07, 1.43, 0.55, 0.004, 0.004],
      ],
      4,
    );
    const lobe = tube(
      cheek.map(([a, h, f]): P3 => [u * a, h, f]),
      cheek.map(([, , , a, b]): [number, number] => [a, b]),
      26,
    );
    shaggy(lobe, [5, 0.014], 20, -14, true);
  }
  for (const [path, girths] of LEGS) {
    const all = smooth(
      path.map((p, i) => [...p, ...girths[i]]),
      3,
    );
    const limb = tube(
      all.map(([u, h, f]): P3 => [u, h, f]),
      all.map(([, , , a, b]): [number, number] => [a, b]),
      22,
    );
    shaggy(limb, [6, 0.008], 19, 4, true);
  }
  // The lower jaw, with a beard.
  const jaw = smooth(
    [
      [0.44, 1.62, 0.02, 0.02],
      [0.5, 1.55, 0.13, 0.11],
      [0.6, 1.47, 0.11, 0.085],
      [0.68, 1.415, 0.08, 0.055],
      [0.745, 1.39, 0.058, 0.036],
      [0.77, 1.383, 0.006, 0.006],
    ],
    3,
  );
  shaggy(along(jaw, 24), [7, 0.008], 12);
  // Bristles between the ears.
  const crest = smooth(
    [
      [0.12, 2.15, 0.01, 0.01],
      [0.25, 2.12, 0.06, 0.05],
      [0.4, 2.08, 0.075, 0.055],
      [0.52, 2.0, 0.06, 0.04],
      [0.6, 1.9, 0.01, 0.01],
    ],
    5,
  );
  shaggy(along(crest, 14), [4, 0.016, 2], 8);
  for (const u of [-1, 1]) {
    // Ears: leaves of stone, hollow in front.
    const ear = smooth(
      [
        [0.15, 1.95, 0.4, 0.07, 0.045],
        [0.185, 2.0, 0.395, 0.112, 0.04],
        [0.212, 2.07, 0.385, 0.118, 0.032],
        [0.232, 2.145, 0.37, 0.085, 0.022],
        [0.247, 2.2, 0.355, 0.035, 0.012],
        [0.252, 2.225, 0.35, 0.004, 0.004],
      ],
      3,
    );
    const flat = tube(
      ear.map(([a, h, f]): P3 => [u * a, h, f]),
      ear.map(([, , , a, b]): [number, number] => [a, b]),
      14,
    ).map((q, i) => {
      const [, , f, , b] = ear[i];
      return q.map(([a, h, g]): P3 => [a, h, g > f ? f + (g - f) * 0.2 - b * 0.3 : g]);
    });
    // (They stand half sideways.)
    const [c, s] = [Math.cos(0.65), Math.sin(0.65) * u];
    const shell = flat.map((q) =>
      q.map(([a, h, g]): P3 => {
        const [p, r] = [a - u * 0.17, g - 0.395];
        return [u * 0.17 + p * c + r * s, h, 0.395 - p * s + r * c];
      }),
    );
    fine(
      shell,
      (i, k) => {
        const inside = flat[i][k][2] > ear[i][2] - ear[i][4] * 0.4;
        return blend(DARK, LIGHT, inside ? 0.45 : 0.85);
      },
      (i, k) => [((flat[i][k][0] * u - ear[i][0]) / ear[i][3]) * 3.5, i * 0.025],
    );
    // The great tusks: out of the mouth, up past the eyes, and back.
    const tusk = smooth(
      [
        [0.075, 1.475, 0.735, 0.032],
        [0.122, 1.55, 0.785, 0.043],
        [0.152, 1.66, 0.795, 0.043],
        [0.178, 1.765, 0.755, 0.039],
        [0.21, 1.825, 0.675, 0.032],
        [0.248, 1.83, 0.58, 0.023],
        [0.275, 1.795, 0.5, 0.004],
      ],
      4,
    );
    fine(
      tube(
        tusk.map(([a, h, f]): P3 => [u * a, h, f]),
        tusk.map((q) => q[3]),
        12,
      ),
      blend(LIGHT, 0xffffff, 0.12),
    );
    // An eye under a heavy brow.
    const eye = (r: number, out: number): P3[] =>
      [0, out, out + r].map((d): P3 => [u * (0.115 + d * 0.5), 1.932 + d * 0.08, 0.605 + d * 0.86]);
    fine(tube(eye(0.012, 0.036), [0.038, 0.032, 0.003], 12), blend(DARK, LIGHT, 0.85));
    fine(tube(eye(0.004, 0.0455), [0.016, 0.014, 0.002], 8), DARK);
    const lid = smooth(
      [
        [0.035, 1.95, 0.64, 0.012],
        [0.085, 1.982, 0.642, 0.024],
        [0.145, 1.985, 0.605, 0.025],
        [0.205, 1.94, 0.535, 0.006],
      ],
      3,
    );
    fine(
      tube(
        lid.map(([a, h, f]): P3 => [u * a, h, f]),
        lid.map((q) => q[3]),
        8,
      ),
      LIGHT,
    );
    // Nostrils.
    fine(
      tube(
        [
          [u * 0.044, 1.466, 0.834],
          [u * 0.044, 1.4575, 0.8455],
          [u * 0.044, 1.457, 0.846],
        ],
        [0.022, 0.018, 0.002],
        8,
      ),
      0x45433e,
    );
  }
  // A short tail down his rump.
  fine(
    tube(
      [
        [0, 1.63, -0.68],
        [0.02, 1.58, -0.75],
        [0.05, 1.45, -0.77],
        [0.06, 1.32, -0.75],
        [0.06, 1.24, -0.74],
      ],
      [0.03, 0.026, 0.02, 0.032, 0.003],
      8,
    ),
  );
}

/** The rock's outline at angle `a` from straight ahead to the left: `l` long and `w` wide (halves). */
const reach = (a: number, l: number, w: number) => 1 / Math.hypot(Math.sin(a) / w, Math.cos(a) / l);
/** Level rings of `n` points, as `ovals` has them, whose places depend on the angle. */
const round = (n: number, rows: ((a: number, k: number) => [r: number, h: number])[]): P3[][] =>
  rows.map((row) =>
    Array.from({ length: n }, (_, k): P3 => {
      const a = Math.PI / 2 + (k / n) * Math.PI * 2;
      const [r, h] = row(a, k);
      return [Math.sin(a) * r, h, Math.cos(a) * r];
    }),
  );
/** The stem of the rock, half as long and wide as given at each height. */
const STEM: [h: number, l: number, w: number][] = [
  [0.1, 0.56, 0.44],
  [0.35, 0.52, 0.4],
  [0.6, 0.48, 0.34],
  [0.85, 0.52, 0.34],
  [0.98, 0.58, 0.36],
];
const stem = (a: number, h: number): number => {
  const i = Math.max(1, Math.min(STEM.length - 1, STEM.findIndex((q) => q[0] >= h) || 1));
  const [p, q] = [STEM[i - 1], STEM[i]];
  const k = Math.max(0, Math.min(1.2, (h - p[0]) / (q[0] - p[0])));
  return reach(a, p[1] + (q[1] - p[1]) * k, p[2] + (q[2] - p[2]) * k);
};

/** Leaves that curl outwards: angle, half their spread, lip's height, how far out, and its droop. */
const LEAVES = [
  [28, 27, 1.0, 0.19, 0.05],
  [-22, 24, 0.88, 0.12, 0.05],
  [-62, 31, 1.13, 0.24, 0.09],
  [-112, 28, 1.05, 0.2, 0.07],
  [-158, 27, 1.2, 0.17, 0.04],
  [158, 27, 1.24, 0.19, 0.05],
  [112, 27, 1.14, 0.18, 0.06],
  [68, 25, 1.08, 0.21, 0.08],
];

function rock(fine: Carve, put: Put, at: At): void {
  // Courses of dark, weathered stone, broken into blocks; more of them behind on his right.
  const rnd = mulberry32(2006);
  const none = [0, 1, 2, 3].map(() => [0, 0]);
  const HIGHS = [0.075, 0.05, 0.07, 0.045, 0.065, 0.05, 0.075, 0.06];
  // (Rather a box with cut corners than round.)
  const box = (a: number) =>
    (Math.abs(Math.sin(a) / 0.53) ** 3.4 + Math.abs(Math.cos(a) / 0.665) ** 3.4) ** (-1 / 3.4);
  let low = 0;
  HIGHS.forEach((high, j) => {
    const n = 10 + ((j * 2) % 3);
    const from = rnd();
    const cuts = Array.from({ length: n }, (_, k) => from + ((k + rnd() * 0.5) / n) * Math.PI * 2);
    const out = 1 - j * 0.013 + (rnd() - 0.5) * 0.035;
    cuts.forEach((a0, k) => {
      const a1 = k + 1 < n ? cuts[k + 1] : cuts[0] + Math.PI * 2;
      if (j > 5 && Math.cos((a0 + a1) / 2 - deg(-150)) < (j - 6) * 0.45) return;
      const hex = blend(0x5b5850, 0x858176, rnd());
      const [r0, r1] = [out * (0.985 + rnd() * 0.03), out * (0.985 + rnd() * 0.03)];
      const tilt = (rnd() - 0.5) * 0.012;
      const [a, b] = [a0 + 0.006, a1 - 0.006];
      const edge = (f: number, inner: boolean, up: boolean): number[] => {
        const c = a + (b - a) * f;
        const d = inner ? 0.36 : box(c) * (r0 + (r1 - r0) * f);
        const h = up ? low + high - 0.007 + tilt * (f - 0.5) : j ? low : -0.12;
        return at([Math.sin(c) * d, h, Math.cos(c) * d]);
      };
      for (const [p, q] of [
        [0, 0.5],
        [0.5, 1],
      ]) {
        const front = [edge(p, false, false), edge(q, false, false), edge(q, false, true)];
        put([...front, edge(p, false, true)], none, CODE.carved, hex);
        const lid = [edge(p, false, true), edge(q, false, true), edge(q, true, true)];
        put([...lid, edge(p, true, true)], none, CODE.carved, blend(hex, LIGHT, 0.3));
      }
      const side = (f: number) => [
        edge(f, true, false),
        edge(f, false, false),
        edge(f, false, true),
        edge(f, true, true),
      ];
      put(side(0), none, CODE.carved, 0x4a473f);
      put(side(1).reverse(), none, CODE.carved, 0x4a473f);
    });
    low += high;
  });
  // The stem, in folds, closed under his feet.
  const fold = (a: number, h: number) =>
    0.03 * Math.sin(a * 9 + 3 * Math.sin(h * 4)) + 0.012 * Math.sin(a * 23 + h * 5);
  const ROWS = 14;
  const column = round(66, [
    ...Array.from({ length: ROWS }, (_, i) => (a: number): [number, number] => {
      const h = 0.1 + (0.88 * i) / (ROWS - 1);
      return [stem(a, h) + fold(a, h), h];
    }),
    (a) => [stem(a, 0.98) * 0.93, 1.03 + 0.03 * Math.sin(a * 5)],
    (a) => [stem(a, 0.98) * 0.6, 1.05],
    () => [0.004, 1.05],
  ]);
  fine(
    column,
    (i, k) => {
      const a = Math.PI / 2 + (k / 66) * Math.PI * 2;
      return blend(DARK, LIGHT, 0.5 + 14 * fold(a, 0.1 + (0.88 * i) / (ROWS - 1)));
    },
    (i, k) => [22 * Math.abs(Math.sin((k / 66) * Math.PI)), i < ROWS ? i * 0.068 : 0.95],
  );
  const [M, K] = [32, 15];
  LEAVES.forEach(([mid, spread, lip, out, droop], j) => {
    const from = 0.14 + (j % 3) * 0.07;
    // Up the outside, over the lip, and back down behind it: the lip is as thick as a hand.
    const sheet = (s: number, thick: number) =>
      Array.from({ length: M + 1 }, (_, k): P3 => {
        const v = (k / M) * 2 - 1;
        const a = deg(mid + v * spread * (0.3 + 0.8 * s ** 0.8) + 7 * Math.sin(j * 2 + s * 3));
        const over = Math.max(0, (s - 0.78) / 0.22);
        const rib = Math.sin(v * 7 + j) * s;
        // Teeth along the lip, and lower at its corners.
        const tooth = ((k * 0.31 + j * 0.4) % 1) - 0.5;
        const h =
          from +
          (lip - from) * Math.min(1, s / 0.82) ** 0.9 -
          droop * over ** 2 -
          0.17 * s * v ** 4 +
          (tooth * 0.03 + rib * 0.01) * over -
          thick * 0.7;
        const edge = 1 - Math.abs(v) ** 5;
        const flare = out * s ** 2.2 * (0.55 + 0.45 * edge) + 0.05 * over + tooth * 0.022 * over;
        const r = stem(a, h) - 0.02 + 0.055 * edge + flare + rib * 0.012 - thick;
        return [Math.sin(a) * r, h, Math.cos(a) * r];
      });
    const steps = Array.from({ length: K + 1 }, (_, i) => i / K);
    const rows = [
      ...steps.map((s) => sheet(s, 0)),
      sheet(0.985, 0.03),
      sheet(0.9, 0.045),
      sheet(0.75, 0.05),
      sheet(0.5, 0.05),
    ];
    fine(
      rows,
      (i, k) => {
        const v = (k / M) * 2 - 1;
        const s = Math.min(1, i / K);
        const lit = 0.55 + 0.2 * Math.sin(v * 7 + j) * s + 0.35 * s - 0.3 * v ** 4;
        return blend(DARK, LIGHT, i > K + 1 ? 0.3 : lit);
      },
      (i, k) => [(k / M) * 15, i / K],
      true,
    );
  });
  // Blades of grass up his front.
  for (let j = 0; j < 9; j++) {
    const a = deg(-34 + j * 9.5);
    const tip = a + deg((j - 4) * 5);
    const high = 0.42 + 0.07 * Math.sin(j * 2.3) + 0.1 * (1 - Math.abs(j - 4) / 4);
    const path = [0, 0.25, 0.5, 0.75, 1].map((s): P3 => {
      const b = deg(-4) + (a - deg(-4)) * Math.min(1, s * 2) + (tip - a) * s;
      const h = 0.2 + (high - 0.02) * s;
      const r = stem(b, h) + 0.05 + 0.05 * s * s;
      return [Math.sin(b) * r, h, Math.cos(b) * r];
    });
    fine(tube(path, [0.022, 0.034, 0.032, 0.02, 0.002], 6), blend(DARK, LIGHT, 0.7 + (j % 3) / 6));
  }
}

/** A stone in the ground: a low dome. */
const stone = (net: Net, at: At, r: number, long: number, high: number, a: number, hex: number) =>
  net(
    turned(
      [
        [r, -0.03],
        [r * 0.92, high * 0.55],
        [r * 0.55, high],
        [0.002, high * 1.05],
      ],
      7,
    ).map((q) =>
      q.map(([u, h, f]) => {
        const [p, s] = [u * long, f];
        return at([p * Math.cos(a) - s * Math.sin(a), h, p * Math.sin(a) + s * Math.cos(a)]);
      }),
    ),
    () => hex,
    { code: CODE.carved },
  );

/** How far the hexagon's edge is at an angle, for a corner at distance 1. */
const hexagon = (a: number) => {
  const sixth = Math.PI / 3;
  const q = ((a % sixth) + sixth) % sixth;
  return Math.cos(sixth / 2) / Math.cos(q > sixth / 2 ? q - sixth : q);
};

/** The frame, its cobbles, the plates, the fieldstones and the setts, on ground that slopes. */
function square(m: HdMasonry, ground: (x: number, z: number) => number, y: number): void {
  const [x, z] = KIELEK;
  const { near, far } = m.standing(x, z);
  const { near: net } = m.rounded(x, z);
  const level = frame(x, y, z, YAW);
  /** At an angle and a distance from him, so much above the ground there. */
  const on = (a: number, r: number, up: number) => {
    const p = level([Math.sin(a) * r, 0, Math.cos(a) * r]);
    return [p[0], ground(p[0], p[2]) + up, p[2]];
  };
  const flat = [0, 1, 2, 3].map(() => [0.5, 0.5]);
  const sixth = Math.PI / 3;
  for (let i = 0; i < 6; i++) {
    const [a, b] = [i - 0.5, i + 0.5].map((k) => k * sixth);
    const at = (c: number, r: number, h: number) => level([Math.sin(c) * r, h, Math.cos(c) * r]);
    const side = (r: number, lo: number, hi: number) => [
      at(a, r, lo),
      at(b, r, lo),
      at(b, r, hi),
      at(a, r, hi),
    ];
    const lid = (r0: number, r1: number, h: number) => [
      at(a, r0, h),
      at(b, r0, h),
      at(b, r1, h),
      at(a, r1, h),
    ];
    near(side(HEXAGON - 0.025, -0.3, HIGH - 0.05), flat, CODE.carved, 0xaaa7a1);
    near(lid(HEXAGON, HEXAGON - 0.03, HIGH - 0.05).reverse(), flat, CODE.carved, 0x77746e);
    near(side(HEXAGON, HIGH - 0.05, HIGH), flat, CODE.carved, GRANITE);
    near(lid(HEXAGON, HEXAGON - RIM, HIGH), flat, CODE.carved, GRANITE);
    // The mortar between the cobbles.
    near(lid(HEXAGON - RIM, 0.3, HIGH - 0.03), flat, CODE.carved, 0x8d877b);
    far(side(HEXAGON, -0.3, HIGH), flat, CODE.carved, GRANITE);
    far(lid(HEXAGON, 0.3, HIGH), flat, CODE.carved, GRANITE);
    plate(net, (u, h, f) => {
      const c = i * sixth;
      const r = 2.42 + f;
      return on(c + Math.atan2(u, r), Math.hypot(u, r), 0.1 - 0.02 * f + h);
    });
  }
  const rnd = mulberry32(61106);
  const grey = [0x9b968c, 0x857f75, 0xaaa396, 0x77736b, 0x9a8c80];
  const field = [0xa08a7c, 0x8f7a70, 0xb09a86, 0x8d8a84, 0x9c7568, 0xb5a68f, 0x747370];
  // (In spirals, as seeds lie in a sunflower: evenly, and nowhere in rows.)
  const spiral = (gap: number, r0: number, r1: number, each: (a: number, r: number) => void) => {
    const step = gap * gap * 0.92;
    for (let r2 = r0 * r0, k = 0; r2 < r1 * r1; r2 += step / Math.PI, k++)
      each(k * 2.399963, Math.sqrt(r2));
  };
  spiral(0.108, 0.42, HEXAGON - RIM, (a, r) => {
    if (r < reach(a, 0.67, 0.55) || r > (HEXAGON - RIM) * hexagon(a + sixth / 2) - 0.05) return;
    const p = level([Math.sin(a) * r, HIGH - 0.03, Math.cos(a) * r]);
    const at: At = ([u, h, f]) => [p[0] + u, p[1] + h, p[2] + f];
    const long = 1.05 + rnd() * 0.25;
    stone(net, at, 0.045, long, 0.03 + rnd() * 0.012, rnd() * 3, grey[Math.floor(rnd() * 5)]);
  });
  spiral(0.172, HEXAGON * 0.86, STONES_TO, (a, r) => {
    if (r < HEXAGON * hexagon(a + sixth / 2) + 0.08) return;
    // (Not under a plate.)
    const c = Math.round(a / sixth) * sixth;
    const [u, f] = [Math.sin(a - c) * r, Math.cos(a - c) * r];
    if (Math.abs(u) < 0.45 && Math.abs(f - 2.42) < 0.62) return;
    const p = on(a, r, 0.02);
    const at: At = ([q, h, g]) => [p[0] + q, p[1] + h, p[2] + g];
    const long = 1.05 + rnd() * 0.45;
    const size = 0.07 + rnd() * 0.026;
    stone(net, at, size, long, 0.028 + rnd() * 0.015, rnd() * 3, field[Math.floor(rnd() * 7)]);
  });
  const S = 48;
  const ring = (r0: number, r1: number, up: number, code: number, hex: number, sett = 0) => {
    const around = sett && Math.round((Math.PI * (r0 + r1)) / sett / S);
    const deep = sett && Math.round((r1 - r0) / sett);
    for (let k = 0; k < S; k++) {
      const [a, b] = [k, k + 1].map((q) => (q / S) * Math.PI * 2);
      const [u, v] = [k * around, (k + 1) * around];
      near(
        [on(a, r1, up), on(b, r1, up), on(b, r0, up), on(a, r0, up)],
        sett
          ? [
              [u, deep],
              [v, deep],
              [v, 0],
              [u, 0],
            ]
          : flat,
        code,
        hex,
      );
    }
  };
  ring(HEXAGON * 0.8, STONES_TO, 0.022, CODE.material('concrete'), 0xa39a89);
  for (let r = STONES_TO; r < SETTS_TO - 0.1; r += 0.9)
    ring(r, r + 0.9, 0.024, CODE.granite, 0x9a958b, 0.15);
  // Their edge, down into the paving.
  for (let k = 0; k < S; k++) {
    const [a, b] = [k, k + 1].map((q) => (q / S) * Math.PI * 2);
    const r = STONES_TO + 2.7;
    const low = CODE.material('concrete');
    near([on(a, r, -0.1), on(b, r, -0.1), on(b, r, 0.024), on(a, r, 0.024)], flat, low, 0x8d887e);
  }
}

/** A bronze plate on dark red granite: a picture in a frame, and under it six lines of writing. */
function plate(net: Net, put: (u: number, h: number, f: number) => number[]): void {
  const bronze = { code: CODE.cloth, gloss: 0.62, open: true };
  const box = (w: number, l: number, lo: number, hi: number, hex: number, gloss: number) =>
    net(
      (
        [
          [w, l, lo],
          [w, l, hi],
          [w - 0.004, l - 0.004, hi + 0.004],
          [0.01, 0.01, hi + 0.004],
        ] as const
      ).map(([a, b, h]) =>
        [
          [a, b],
          [a, -b],
          [-a, -b],
          [-a, b],
        ].map(([u, f]) => put(u, h, f)),
      ),
      () => hex,
      { code: CODE.cloth, gloss },
    );
  box(0.39, 0.54, -0.14, 0, 0x4b3530, 0.8);
  box(0.285, 0.44, 0, 0.012, 0x2f302e, 0.55);
  const [M, K] = [22, 34];
  const lift = (i: number, k: number) => {
    const [u, f] = [(k / M) * 2 - 1, i / K];
    if (Math.abs(u) > 0.93 || f < 0.04 || f > 0.96 || Math.abs(f - 0.6) < 0.025) return 0.016;
    // (Outwards is towards the reader's feet.)
    if (f > 0.62) return f < 0.88 && i % 2 ? 0.004 + 0.007 * Math.abs(Math.sin(k * 2.7 + i)) : 0;
    const body = Math.exp(-(((u + 0.1) / 0.22) ** 2) - ((f - 0.34) / 0.2) ** 2);
    const rider = Math.exp(-(((u - 0.55) / 0.2) ** 2) - ((f - 0.42) / 0.12) ** 2);
    return 0.02 * body + 0.014 * rider + 0.006 * Math.abs(Math.sin(k * 1.7 + i * 0.9));
  };
  net(
    Array.from({ length: K + 1 }, (_, i) =>
      Array.from({ length: M + 1 }, (_, k) =>
        put((0.5 - k / M) * 0.54, 0.018 + lift(i, k), (i / K - 0.5) * 0.84),
      ),
    ),
    (i, k) => blend(0x2a2b29, 0x7d7c74, lift(i, k) * 45),
    bronze,
  );
}

/** Where benches, bins and limes stand round him: degrees from north over east. */
const BENCHES = [-9, -38, -68, -99, 38, 70, 97, 152];
const BINS = [-84, 54];
const LIMES: P2[] = [-24, -53, -84, -112, 54, 86, 140, 164, -140].map((a): P2 => [
  KIELEK[0] + Math.sin(deg(a)) * 7.7,
  KIELEK[1] - Math.cos(deg(a)) * 7.7,
]);
/** Beds between the paths: from, to (degrees), and how far out. */
const BEDS = [
  [-150, 8, 10.4],
  [36, 104, 9.2],
  [134, 184, 9.4],
];

function garden(m: HdMasonry, ground: (x: number, z: number) => number): void {
  const [x, z] = KIELEK;
  const spot = (a: number, r: number): P2 => [x + Math.sin(deg(a)) * r, z - Math.cos(deg(a)) * r];
  for (const a of BENCHES) {
    const [px, pz] = spot(a, 5.95);
    const y = ground(px, pz);
    const turn = deg(a);
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    m.goto(px, pz, true);
    for (const k of [-1, 0, 1]) {
      const [bx, bz] = [px + c * k * 0.66, pz + s * k * 0.66];
      m.box(bx, y - 0.25, bz, [0.65, 0.64, 0.48], turn, 'concrete', 0xc9bda3);
      m.box(bx, y + 0.39, bz, [0.655, 0.07, 0.5], turn, 'wood', 0x6a3a30);
    }
    m.box(px - s * -0.245, y + 0.14, pz + c * 0.245, [0.3, 0.12, 0.02], turn, 'sheet', 0x26272a);
    m.busy.push([px, pz, 1]);
  }
  for (const a of BINS) {
    const [px, pz] = spot(a, 6);
    const y = ground(px, pz);
    m.goto(px, pz, true);
    m.box(px, y - 0.2, pz, [0.42, 1.02, 0.42], -deg(a), 'sheet', 0x5a2c25);
    m.box(px, y + 0.86, pz, [0.5, 0.07, 0.5], -deg(a), 'sheet', 0x47221d);
    m.busy.push([px, pz, 0.4]);
  }
  const rnd = mulberry32(2007);
  // Limes on bare stems, their crowns clipped to boxes.
  for (const [px, pz] of LIMES) {
    const y = ground(px, pz);
    const [a, high] = [rnd() * 3, 1.85 + rnd() * 0.15];
    const at = frame(px, y, pz, a);
    const { near, far } = m.rounded(px, pz);
    const stemOf = (n: number) =>
      tube(
        [
          [0, -0.1, 0],
          [0.01, 1.2, 0],
          [0, 2.6, 0.02],
          [0, 3.6, 0],
        ],
        [0.075, 0.055, 0.045, 0.01],
        n,
      );
    shapes(near, at, 0x6b5d4c, 0.1)(stemOf(8));
    shapes(far, at, 0x6b5d4c, 0.1)(stemOf(4));
    for (const [u, f] of [
      [-0.42, -0.22],
      [0.42, 0.22],
      [-0.4, 0.24],
      [0.4, -0.24],
      [0, 0],
    ]) {
      const [cx, cy, cz] = at([u, high, f]);
      const tall = u ? 1.75 + rnd() * 0.12 : 1.95;
      m.shrubs.push({ at: [cx, cy, cz], wide: 1.12, tall, look: (0.55 + rnd() * 0.4) / 13 });
    }
    m.busy.push([px, pz, 0.5]);
  }
  const { near } = m.rounded(x, z);
  for (const [from, to, far] of BEDS)
    for (let r = 6.95; r < far; r += 0.85)
      for (let a = from; a < to; a += 57.3 / r) {
        const [px, pz] = spot(a + rnd() * 3, r + (rnd() - 0.5) * 0.3);
        // (Not on the pavement along the race: that way it sees him, too.)
        if (offLap([px, pz]) < 11.4) continue;
        if (LIMES.some(([u, v]) => Math.hypot(u - px, v - pz) < 0.5)) continue;
        const y = ground(px, pz);
        const tall = 0.5 + rnd() * 0.22;
        m.shrubs.push({ at: [px, y - 0.06, pz], wide: 1.1 + rnd() * 0.3, tall, look: rnd() });
        // Roses in bloom on the side of the park.
        if (from < -100)
          for (let k = 0; k < 3; k++) {
            const [b, d] = [rnd() * 7, 0.12 + rnd() * 0.3];
            const at = frame(
              px + Math.cos(b) * d,
              y + tall * (0.98 - d * 0.7),
              pz + Math.sin(b) * d,
              b,
            );
            near(
              turned(
                [
                  [0.012, -0.03],
                  [0.042, 0],
                  [0.03, 0.026],
                  [0.002, 0.03],
                ],
                5,
              ).map((q) => q.map(at)),
              () => (k ? 0xd98fa6 : 0xe7b3c2),
              { code: CODE.cloth, gloss: 0.3 },
            );
          }
      }
}

/** A low rim of granite with water in it. */
function basin(m: HdMasonry, ground: (x: number, z: number) => number): void {
  const [cx, cz] = [0, 1].map((k) => PLATFORM.reduce((s, p) => s + p[k], 0) / 4);
  const top = Math.max(...PLATFORM.map(([x, z]) => ground(x, z))) + 0.2;
  const { near, far } = m.standing(cx, cz);
  const none = [0, 1, 2, 3].map(() => [0, 0]);
  const up = ([x, z]: P2, y: number) => [x, y, z];
  for (const put of [near, far]) {
    PLATFORM.forEach((p, i) => {
      const j = (i + 1) % 4;
      const [q, a, b] = [PLATFORM[j], WATER[i], WATER[j]];
      put([up(q, top - 1), up(p, top - 1), up(p, top), up(q, top)], none, CODE.carved, 0xa9a69f);
      put([up(q, top), up(p, top), up(a, top), up(b, top)], none, CODE.carved, GRANITE);
      put(
        [up(a, top - 0.5), up(b, top - 0.5), up(b, top), up(a, top)],
        none,
        CODE.carved,
        0x8b8982,
      );
    });
    // Dark and smooth: it mirrors the sky.
    const surface = [...WATER].reverse().map((p) => up(p, top - 0.14));
    put(
      surface,
      [0, 1, 2, 3].map(() => [0.5, 0.5]),
      CODE.tinted,
      0x4e6a70,
    );
  }
  m.busy.push([cx, cz, 4]);
}

export function kielek(m: HdMasonry, terrain: RealTerrain): void {
  const ground = (x: number, z: number) => terrain.heightAt(x, z);
  const [x, z] = KIELEK;
  const y = ground(x, z);
  const { near, far } = m.rounded(x, z);
  const at = frame(x, y + HIGH - 0.02, z, YAW);
  const fine = carver(near, at);
  rock(fine, m.standing(x, z).near, at);
  animal(fine);
  const plain = shapes(far, at, blend(DARK, LIGHT, 0.7), 0.32);
  plain(
    round(8, [
      (a) => [reach(a, 0.67, 0.53), -0.1],
      (a) => [reach(a, 0.52, 0.38), 0.6],
      (a) => [reach(a, 0.7, 0.55), 1.08],
      () => [0.01, 1.08],
    ]),
  );
  plain(along(BODY, 8));
  plain(along(HEAD, 6));
  for (const [path, girths] of LEGS) plain(tube(path, girths, 4));
  square(m, ground, y);
  m.busy.push([x, z, STONES_TO]);
  garden(m, ground);
  basin(m, ground);
}
