import { mulberry32 } from '../../util/rng';
import type { HdMasonry, Net } from './masonry';
import { CODE } from './materials';

/**
 * Spectators with rounded bodies, faces, hair and clothes for a sunny day; some have come in the
 * yellow and red of Kielce, with scarves and little flags. All sizes are for somebody 1.76 m tall.
 */

export type P3 = [u: number, h: number, f: number];
/** The points of a ring round a limb: half its width, and half its depth. */
type Girth = [across: number, deep: number];

const YELLOW = 0xf4c21f;
const RED = 0xc8202f;
const SHIRTS = [
  0xf1efe9, 0x2f4a6b, 0xb8372f, 0x3f6b4a, 0x23282d, 0x8fb3c9, 0xd77a8f, 0x9a9f97, 0x5d7fa8,
  0xe9dcc0, 0x7a2f3c, 0x35808a, 0xd98a4a, 0xe7e2d6,
];
const JACKETS = [0x2b3444, 0x4a4f3c, 0x6b2f33, 0x3b3f45, 0x7b6a50, 0x31506e, 0x1f2225, 0x8a8f8c];
const TROUSERS = [0x34435c, 0x2b3444, 0x4a4238, 0x1f2225, 0x6f7a86, 0x8c7d64, 0x51648a, 0xb8a98a];
const HAIR = [0x2a1d14, 0x5a3a22, 0x8a6a3c, 0xc7a869, 0x8f8a84, 0x1a1614, 0x6f4a30, 0xb9b4ac];
const SKIN = [0xe6b793, 0xdca67f, 0xf0c6a6, 0xe9bd9c];
const SHOES = [0x2a2522, 0xe9e7e2, 0x4a3a2c, 0x3b4654, 0x8d2f33];

/** The head from the chin up: height, half its width, and how far it goes forwards and back. */
const HEAD: [h: number, w: number, front: number, back: number][] = [
  [1.519, 0.014, 0.068, 0.03],
  [1.53, 0.036, 0.084, -0.005],
  [1.553, 0.053, 0.088, -0.045],
  [1.585, 0.064, 0.089, -0.075],
  [1.62, 0.072, 0.089, -0.091],
  [1.655, 0.075, 0.091, -0.098],
  [1.69, 0.073, 0.087, -0.097],
  [1.72, 0.064, 0.071, -0.084],
  [1.745, 0.042, 0.04, -0.056],
  [1.757, 0.004, -0.004, -0.014],
];

const POSES = [
  'cheer',
  'wave',
  'clap',
  'film',
  'scarf',
  'flag',
  'folded',
  'pockets',
  'down',
] as const;
/** The last one: sitting at a table, on a chair 0.46 m high. */
export type Pose = (typeof POSES)[number] | 'table';
/** How often each is struck. */
const ODDS = [0.14, 0.13, 0.13, 0.12, 0.09, 0.1, 0.08, 0.11, 0.1];

/** Elbow, wrist, and which way the hand points, of the left arm; the right one mirrors it. */
const ARMS: Record<Pose, [elbow: P3, wrist: P3, hand: P3]> = {
  cheer: [
    [0.33, 1.6, 0.05],
    [0.31, 1.86, 0.09],
    [0.1, 1, 0.1],
  ],
  wave: [
    [0.38, 1.5, 0.08],
    [0.42, 1.76, 0.13],
    [0.25, 1, 0.1],
  ],
  clap: [
    [0.22, 1.14, 0.13],
    [0.055, 1.29, 0.31],
    [-0.15, 1, 0.45],
  ],
  film: [
    [0.2, 1.21, 0.18],
    [0.055, 1.45, 0.3],
    [-0.2, 1, 0.1],
  ],
  scarf: [
    [0.36, 1.58, 0.06],
    [0.37, 1.83, 0.08],
    [0, 1, 0],
  ],
  flag: [
    [0.33, 1.55, 0.12],
    [0.33, 1.79, 0.2],
    [0, 1, 0.15],
  ],
  folded: [
    [0.245, 1.13, 0.07],
    [-0.03, 1.19, 0.19],
    [-1, 0.1, 0],
  ],
  pockets: [
    [0.275, 1.13, -0.07],
    [0.2, 0.93, 0.05],
    [-0.3, -1, 0.2],
  ],
  down: [
    [0.25, 1.12, -0.03],
    [0.262, 0.87, 0.05],
    [0, -1, 0.15],
  ],
  table: [
    [0.235, 1.14, 0.09],
    [0.09, 1.2, 0.33],
    [-0.35, 0.05, 1],
  ],
};
/** These need one hand only. */
const ONE_HANDED = new Set<Pose>(['wave', 'flag']);

const add = (a: P3, b: P3, k = 1): P3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const between = (a: P3, b: P3, k: number): P3 => add(a, add(b, a, -1), k);
const unit = (a: P3): P3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a: P3, b: P3): P3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const dot = (a: P3, b: P3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Rings of `n` points round a path. */
export function tube(path: P3[], girths: (Girth | number)[], n: number): P3[][] {
  const way = path.map((_, i) =>
    unit(add(path[Math.min(path.length - 1, i + 1)], path[Math.max(0, i - 1)], -1)),
  );
  // Rings are measured from the back, or from the top where the limb points forwards.
  const refs: P3[] = [
    [0, 0, -1],
    [0, 1, 0],
  ];
  const worst = (r: P3) => Math.max(...way.map((d) => Math.abs(dot(d, r))));
  const ref = worst(refs[0]) < 0.85 ? refs[0] : refs[1];
  return path.map((p, i) => {
    const e2 = unit(add(ref, way[i], -dot(ref, way[i])));
    const e1 = cross(e2, way[i]);
    const g = girths[i];
    const [a, b] = Array.isArray(g) ? g : [g, g];
    return Array.from({ length: n }, (_, k) => {
      const t = (k / n) * Math.PI * 2;
      return add(add(p, e1, Math.cos(t) * a), e2, Math.sin(t) * b);
    });
  });
}

/** Level ovals above each other: height, half the width, front and back. */
export const ovals = (
  rows: [h: number, w: number, front: number, back: number][],
  n: number,
): P3[][] =>
  rows.map(([h, w, front, back]) =>
    Array.from({ length: n }, (_, k): P3 => {
      const t = (k / n) * Math.PI * 2;
      return [Math.cos(t) * w, h, (front + back) / 2 - (Math.sin(t) * (front - back)) / 2];
    }),
  );

/** How far forward the face is at (u, h). */
function face(u: number, h: number): number {
  const i = Math.max(
    1,
    HEAD.findIndex((r) => r[0] >= h),
  );
  const [a, b] = [HEAD[i - 1], HEAD[i]];
  const k = (h - a[0]) / (b[0] - a[0]);
  const [w, front, back] = [1, 2, 3].map((j) => a[j] + (b[j] - a[j]) * k);
  return (front + back) / 2 + ((front - back) / 2) * Math.sqrt(Math.max(0, 1 - (u / w) ** 2));
}

/**
 * Somebody standing at (x, y, z), looking along `yaw` (0 = +z), in the pose `strike` or any.
 * `r`: four chances (0..1).
 */
export function supporter(
  m: Pick<HdMasonry, 'rounded'>,
  [x, y, z]: [number, number, number],
  yaw: number,
  r: [number, number, number, number],
  strike?: Pose,
): void {
  const rnd = mulberry32(Math.floor(r[0] * 1e6) * 31 + Math.floor(r[1] * 1e6) + r[2] * 1e5);
  const pick = <T>(a: readonly T[]): T => a[Math.floor(rnd() * a.length)];
  const child = r[2] < 0.13;
  const woman = rnd() < 0.5;
  const tall = child ? 0.62 + r[3] * 0.18 : (woman ? 0.9 : 0.97) + r[3] * 0.1;
  const fan = rnd() < 0.3;
  let chance = rnd();
  const pose =
    strike ??
    POSES[
      Math.max(
        0,
        ODDS.findIndex((o) => (chance -= o) < 0),
      )
    ];
  const [s, c] = [Math.sin(yaw) * tall, Math.cos(yaw) * tall];
  const seated = pose === 'table';
  /** Whoever sits is this much lower, but for the feet. */
  const drop = seated ? 0.93 - 0.53 / tall : 0;
  /** `u` to the person's left, `h` up, `f` forwards. */
  const at = ([u, h, f]: P3) => [x + u * c + f * s, y + (h - drop) * tall, z + f * c - u * s];
  // A child's head is larger for its size.
  const big = child ? 1.22 : 1;
  const head = ([u, h, f]: P3): P3 => [u * big, 1.5 + (h - 1.5) * big, f * big];
  const { near, far } = m.rounded(x, z);

  const skin = pick(SKIN);
  const hair = pick(HAIR);
  const shirt = fan ? pick([YELLOW, YELLOW, RED]) : pick(SHIRTS);
  const wear = pick(
    woman
      ? ((seated ? ['tee', 'tee', 'tee', 'hood'] : ['tee', 'tee', 'dress', 'hood']) as (
          'tee' | 'dress' | 'hood'
        )[])
      : (['tee', 'tee', 'jacket', 'hood'] as const),
  );
  const top = wear === 'jacket' && !fan ? pick(JACKETS) : shirt;
  const legs = pick(TROUSERS);
  const bare = wear === 'dress' || rnd() < (child ? 0.5 : 0.22);
  const striped = !fan && wear === 'tee' && rnd() < 0.22;
  const shoe = pick(SHOES);

  const solid = (
    net: Net,
    rings: P3[][],
    hex: number,
    o: { gloss?: number; bold?: boolean } = {},
  ) =>
    net(
      rings.map((q) => q.map(at)),
      () => hex,
      { ...o, code: CODE.cloth },
    );

  // From afar: a trunk, a head, and arms that are up.
  const simple: [rows: [number, number, number, number][], hex: number][] = [
    [
      seated
        ? [
            [0.82, 0.17, 0.48, -0.1],
            [0.95, 0.17, 0.46, -0.1],
          ]
        : [
            [0, 0.13, 0.09, -0.07],
            [0.88, 0.16, 0.1, -0.1],
          ],
      wear === 'dress' ? skin : legs,
    ],
    [
      [
        [wear === 'dress' ? 0.55 : 0.85, 0.18, 0.11, -0.11],
        [1.38, 0.21, 0.11, -0.1],
        [1.52, 0.05, 0.05, -0.05],
      ],
      top,
    ],
  ];
  for (const [rows, hex] of simple) solid(far, ovals(rows, 6), hex);
  solid(
    far,
    ovals([HEAD[1], HEAD[5], HEAD[9]], 6).map((q) => q.map(head)),
    skin,
  );

  // Legs: the weight rests on one of them.
  const rest = rnd() < 0.5 ? 1 : -1;
  const sway = 0.022 * rest;
  for (const sd of [1, -1]) {
    const free = sd !== rest;
    const hip: P3 = [sd * 0.085 + sway, 0.93, -0.005];
    const knee: P3 = seated
      ? [sd * 0.105, 0.95, 0.43]
      : [sd * 0.098 + sway * 0.6, 0.5, free ? 0.055 : 0.015];
    const ankle: P3 = seated
      ? [sd * 0.1, drop + 0.085, free ? 0.36 : 0.47]
      : [sd * (free ? 0.125 : 0.1), 0.085, free ? 0.03 : -0.015];
    const thigh = between(hip, knee, 0.45);
    const calf = add(between(knee, ankle, 0.35), [0, 0, -0.014]);
    if (bare) {
      if (wear !== 'dress') {
        const hem = between(hip, knee, 0.86);
        solid(
          near,
          tube(
            [hip, thigh, hem],
            [
              [0.088, 0.1],
              [0.088, 0.096],
              [0.085, 0.09],
            ],
            8,
          ),
          legs,
          { bold: true },
        );
      }
      const low = between(calf, ankle, 0.8);
      solid(
        near,
        tube(
          [thigh, knee, calf, low, ankle],
          [
            [0.07, 0.076],
            [0.05, 0.054],
            [0.052, 0.057],
            [0.034, 0.038],
            [0.036, 0.042],
          ],
          8,
        ),
        skin,
        { gloss: 0.5, bold: true },
      );
    } else {
      const wide = 1 + rnd() * 0.12;
      const g = (a: number, b: number): Girth => [a * wide, b * wide];
      solid(
        near,
        tube(
          [hip, thigh, knee, calf, ankle, add(ankle, [0, -0.04, 0.012])],
          [
            g(0.088, 0.1),
            g(0.077, 0.086),
            g(0.06, 0.064),
            g(0.06, 0.065),
            g(0.055, 0.062),
            g(0.06, 0.07),
          ],
          8,
        ),
        legs,
        { bold: true },
      );
    }
    // A shoe: heel, instep, toes; its sole is lighter.
    const turn = sd * (free ? 0.32 : 0.14);
    const along = (f: number, h: number): P3 => [
      ankle[0] + f * Math.sin(turn),
      drop + h,
      ankle[2] + f * Math.cos(turn),
    ];
    const last = tube(
      [
        along(-0.075, 0.04),
        along(-0.06, 0.045),
        along(0.02, 0.055),
        along(0.1, 0.038),
        along(0.165, 0.028),
        along(0.19, 0.022),
      ],
      [0.004, [0.034, 0.04], [0.041, 0.05], [0.045, 0.034], [0.034, 0.022], 0.004],
      6,
    ).map((q) => q.map(([u, h, f]): P3 => [u, Math.max(drop + 0.006, h), f]));
    near(
      last.map((q) => q.map(at)),
      (_, k) => (k > 3 ? 0xd9d6cf : shoe),
      { gloss: 0.4, code: CODE.cloth },
    );
  }

  // The body.
  const [waist, hips, chest, shoulders] =
    woman && !child ? [0.128, 0.168, 0.152, 0.158] : [0.15, 0.16, 0.172, 0.182];
  const bust = woman && !child ? 0.022 : 0;
  const loose = wear === 'jacket' || wear === 'hood' ? 0.014 : 0;
  const trunk: [number, number, number, number][] = [
    [1.05, waist + loose, 0.1 + loose, -0.092 - loose],
    [1.17, (waist + chest) / 2 + loose, 0.108 + loose + bust * 0.4, -0.1 - loose],
    [1.27, chest + loose, 0.116 + loose + bust, -0.106 - loose],
    [1.36, shoulders + 0.004, 0.1 + loose, -0.104 - loose],
    [1.415, shoulders - 0.02, 0.07, -0.085],
    [1.452, 0.105, 0.052, -0.07],
    [1.482, 0.062, 0.05, -0.058],
  ];
  const skirt: [number, number, number, number][] =
    wear === 'dress'
      ? [
          [0.5, 0.235, 0.17, -0.17],
          [0.72, 0.205, 0.145, -0.145],
          [0.9, hips + 0.02, 0.124, -0.128],
        ]
      : [
          [loose ? 0.82 : 0.86, hips + 0.026 + loose, 0.128 + loose, -0.128 - loose],
          [0.94, hips + 0.02 + loose, 0.124 + loose, -0.126 - loose],
        ];
  const body = ovals([...skirt, ...trunk], 12).map((q) =>
    q.map(([u, h, f]): P3 => [u + sway * Math.min(1, Math.max(0, (1.3 - h) / 0.4)), h, f]),
  );
  near(
    body.map((q) => q.map(at)),
    () => top,
    {
      bold: true,
      code: CODE.cloth,
      // (Stripes go by the height.)
      stripe: striped ? (row) => body[row][0][1] * 11 : undefined,
    },
  );
  // (Nobody can look up under the hem.)
  solid(
    near,
    ovals(
      [
        [skirt[0][0] + 0.01, 0.01, 0.005, -0.005],
        [skirt[0][0] + 0.005, ...skirt[0].slice(1)] as never,
      ],
      12,
    ).reverse(),
    0x2a2522,
  );
  solid(
    near,
    tube(
      [
        [0, 1.44, -0.008],
        [0, 1.5, 0.002],
        [0, 1.57, 0.004],
      ],
      [0.056, 0.05, 0.05],
      8,
    ),
    skin,
    { gloss: 0.5 },
  );
  if (wear === 'hood') {
    // The hood lies on the shoulders.
    solid(
      near,
      tube(
        [
          [0.085, 1.45, 0.03],
          [0.1, 1.475, -0.04],
          [0, 1.47, -0.115],
          [-0.1, 1.475, -0.04],
          [-0.085, 1.45, 0.03],
        ],
        [0.012, 0.03, [0.045, 0.05], 0.03, 0.012],
        6,
      ),
      top,
    );
  } else if (wear === 'jacket') {
    solid(
      near,
      ovals(
        [
          [1.455, 0.083, 0.062, -0.076],
          [1.515, 0.07, 0.066, -0.07],
        ],
        10,
      ),
      top,
    );
    // What it is worn over.
    solid(
      near,
      tube(
        [
          [0, 1.47, 0.05],
          [0, 1.38, 0.096],
          [0, 1.3, 0.124],
        ],
        [
          [0.045, 0.012],
          [0.03, 0.012],
          [0.004, 0.012],
        ],
        6,
      ),
      0xe9e7e2,
    );
  }

  // Arms.
  const sleeve = wear === 'tee' || wear === 'dress' ? 'short' : 'long';
  for (const sd of [1, -1]) {
    const p: Pose = ONE_HANDED.has(pose) && sd !== rest ? (r[1] < 0.5 ? 'pockets' : 'down') : pose;
    const mirror = ([u, h, f]: P3): P3 => [u * sd, h, f];
    const [elbow, wrist, points] = ARMS[p].map(mirror) as [P3, P3, P3];
    const jitter: P3 = [(rnd() - 0.5) * 0.03, (rnd() - 0.5) * 0.04, (rnd() - 0.5) * 0.04];
    if (p !== 'scarf') elbow.forEach((_, i) => (elbow[i] += jitter[i]));
    // (Folded arms lie on each other.)
    if (p === 'folded') wrist[2] += sd * 0.022;
    const shoulder: P3 = [sd * (shoulders - 0.012), 1.388, -0.006];
    const inner: P3 = [sd * (shoulders - 0.06), 1.4, -0.006];
    const upper = between(shoulder, elbow, 0.5);
    const lower = between(elbow, wrist, 0.4);
    const thin = woman || child ? 0.88 : 1;
    if (sleeve === 'long') {
      const g = [0.04, 0.058, 0.052, 0.046, 0.044, 0.036].map((v) => v * thin + loose * 0.4);
      solid(near, tube([inner, shoulder, upper, elbow, lower, wrist], g, 8), top);
    } else {
      const hem = between(shoulder, elbow, 0.62);
      solid(
        near,
        tube(
          [inner, shoulder, upper, hem],
          [0.04, 0.058, 0.056, 0.058].map((v) => v * thin),
          8,
        ),
        fan && top === YELLOW ? RED : top,
      );
      solid(
        near,
        tube(
          [upper, elbow, lower, wrist],
          [0.044, 0.037, 0.038, 0.026].map((v) => v * thin),
          8,
        ),
        skin,
        { gloss: 0.5 },
      );
    }
    if (p !== 'pockets') {
      const d = unit(points);
      const palm = [0, 0.03, 0.085, 0.145, 0.175].map((l) => add(wrist, d, l));
      const fist = p === 'scarf' || p === 'flag' || p === 'film';
      solid(
        near,
        fist
          ? tube(
              palm.slice(0, 4).map((q, i) => (i > 1 ? add(q, d, -0.03 * (i - 1)) : q)),
              [0.024, 0.036, 0.04, 0.006],
              6,
            )
          : tube(palm, [[0.024, 0.02], [0.036, 0.019], [0.041, 0.017], [0.026, 0.012], 0.003], 6),
        skin,
        { gloss: 0.5 },
      );
    }
    if (p === 'cheer' || p === 'scarf' || p === 'wave' || p === 'flag')
      solid(
        far,
        tube([shoulder, elbow, add(wrist, unit(points), 0.1)], [0.05, 0.045, 0.035], 3),
        sleeve === 'long' ? top : skin,
      );
    if (p === 'flag') flag(near, far, at, add(wrist, [0, 0.05, 0.01]), sd, rnd() < 0.5);
  }
  if (pose === 'scarf') scarf(near, far, at, rnd() * 3);
  else if (fan && rnd() < 0.55) {
    // Or it hangs round the neck.
    const ends = [0.3, 0.38].map((l) => 1.42 - l);
    const path: P3[] = [
      [0.075, ends[0], 0.135 + bust],
      [0.085, 1.3, 0.132 + bust],
      [0.088, 1.44, 0.06],
      [0, 1.5, -0.078],
      [-0.088, 1.44, 0.06],
      [-0.085, 1.3, 0.132 + bust],
      [-0.075, ends[1], 0.135 + bust],
    ];
    const rings = tube(
      path,
      [
        [0.04, 0.01],
        [0.042, 0.012],
        [0.03, 0.022],
        [0.024, 0.03],
        [0.03, 0.022],
        [0.042, 0.012],
        [0.04, 0.01],
      ],
      6,
    );
    near(
      rings.map((q) => q.map(at)),
      (row) => (row % 2 ? RED : YELLOW),
      { code: CODE.cloth },
    );
  }
  if (pose === 'film')
    solid(
      near,
      tube(
        [
          [0, 1.475, 0.335],
          [0, 1.63, 0.35],
        ],
        [
          [0.052, 0.007],
          [0.052, 0.007],
        ],
        4,
      ),
      0x15171a,
      { gloss: 1 },
    );
  if (!child && wear !== 'dress' && rnd() < 0.16)
    // A rucksack.
    solid(
      near,
      ovals(
        [
          [1.0, 0.03, -0.12, -0.15],
          [1.02, 0.13, -0.09, -0.24],
          [1.2, 0.14, -0.09, -0.25],
          [1.36, 0.12, -0.08, -0.2],
          [1.42, 0.03, -0.09, -0.13],
        ],
        8,
      ),
      pick(JACKETS),
    );

  // The head, with ears, eyes, a nose and a mouth.
  const H = (rings: P3[][]) => rings.map((q) => q.map(head));
  solid(near, H(ovals(HEAD, 12)), skin, { gloss: 0.5 });
  const shade = 0xc98f70;
  solid(
    near,
    H(
      tube(
        [
          [0, 1.652, 0.086],
          [0, 1.625, 0.093],
          [0, 1.602, 0.099],
          [0, 1.592, 0.086],
        ],
        [0.005, 0.009, [0.014, 0.012], 0.006],
        6,
      ),
    ),
    skin,
    { gloss: 0.5 },
  );
  const patch = (
    u0: number,
    h0: number,
    u1: number,
    h1: number,
    hex: number,
    out: number,
    gloss = 0.3,
  ) => {
    const p = (u: number, h: number): P3 => [u, h, face(u, h) + out];
    // (Round the middle of the face too, or it would show through.)
    const us = u0 * u1 < 0 ? [u0, 0, u1] : [u0, u1];
    near(
      H([us.map((u) => p(u, h0)), us.map((u) => p(u, h1))]).map((q) => q.map(at)),
      () => hex,
      { gloss, code: CODE.cloth, open: true },
    );
  };
  const glasses = rnd() < (child ? 0.1 : 0.34);
  for (const sd of [-1, 1]) {
    const [a, b] = sd < 0 ? [-0.046, -0.018] : [0.018, 0.046];
    if (glasses)
      patch(sd < 0 ? -0.058 : 0.006, 1.624, sd < 0 ? -0.006 : 0.058, 1.657, 0x17191c, 0.007, 1);
    else {
      patch(a, 1.634, b, 1.646, 0xe9e4dc, 0.0015, 0.8);
      patch(sd * 0.031 - 0.006, 1.634, sd * 0.031 + 0.006, 1.647, 0x2f2a26, 0.0025, 1);
      patch(a - 0.003, 1.659, b + 0.003, 1.666, hair, 0.0025);
    }
    solid(
      near,
      H(
        ovals(
          [
            [1.608, 0.004, 0.004, -0.006],
            [1.635, 0.011, 0.008, -0.02],
            [1.66, 0.004, 0.0, -0.016],
          ],
          5,
        ),
      ).map((q) => q.map((v) => add(v, [sd * 0.076 * big, 0, 0]))),
      skin,
      { gloss: 0.5 },
    );
  }
  patch(
    -0.022,
    1.57,
    0.022,
    1.578,
    pose === 'cheer' || pose === 'scarf' ? 0x6b2a2a : woman ? 0xb4504c : shade,
    0.002,
  );
  if (pose === 'cheer' || pose === 'scarf') patch(-0.016, 1.559, 0.016, 1.571, 0x5a2222, 0.002);

  // Hair down to its line: over the eyes, above the ears, on the neck; a cap or a hat for some.
  const capped = rnd() < (woman ? 0.12 : 0.34);
  const long = woman && rnd() < 0.7;
  const shell = (from: number, thick: number, line: (front: number) => number) =>
    H(
      ovals(HEAD.slice(from), 12).map((q, i) =>
        q.map(([u, h, f], k): P3 => {
          const [, w, front, back] = HEAD[from + i];
          const t = (k / 12) * Math.PI * 2;
          const out = h > line(-Math.sin(t)) ? thick : -0.012;
          const mid = (front + back) / 2;
          return [
            u + Math.cos(t) * Math.min(out, w),
            h + Math.max(0, out) * ((h - 1.62) / 0.14),
            f + ((f - mid) / ((front - back) / 2)) * out,
          ];
        }),
      ),
    );
  solid(
    near,
    shell(2, capped ? 0.008 : 0.016, (f) => (f > 0.6 ? 1.7 : f > -0.2 ? 1.64 : long ? 1.5 : 1.57)),
    hair,
  );
  solid(
    far,
    H(
      ovals(
        [
          [1.62, 0.07, 0.03, -0.11],
          [1.7, 0.085, 0.07, -0.11],
          [1.775, 0.01, 0, -0.02],
        ],
        6,
      ),
    ),
    hair,
  );
  if (long) {
    if (rnd() < 0.4)
      solid(
        near,
        H(
          tube(
            [
              [0, 1.69, -0.105],
              [0, 1.67, -0.15],
              [0, 1.56, -0.155],
              [0, 1.43, -0.13],
            ],
            [0.02, 0.03, 0.026, 0.006],
            6,
          ),
        ),
        hair,
      );
    else
      solid(
        near,
        H(
          ovals(
            [
              [1.39, 0.06, -0.075, -0.105],
              [1.46, 0.085, -0.035, -0.115],
              [1.56, 0.086, 0.0, -0.115],
              [1.66, 0.082, 0.01, -0.11],
            ],
            10,
          ),
        ),
        hair,
      );
  }
  if (capped) {
    const cap = fan
      ? top === RED
        ? YELLOW
        : RED
      : pick([0x23282d, 0xe9e7e2, 0x31506e, 0x7a2f3c, 0x5c6248]);
    solid(
      near,
      shell(5, 0.019, () => 1.672),
      cap,
    );
    const brim: P3[][] = [0, 1].map((k) =>
      [-1, -0.5, 0, 0.5, 1].map((v): P3 => {
        const u = v * 0.066;
        return [
          u * (k ? 0.92 : 1),
          1.688 - Math.abs(v) ** 2 * 0.012 - k * 0.012,
          k ? 0.172 - v * v * 0.045 : face(u, 1.688) + 0.004,
        ];
      }),
    );
    // (Seen from above and from below.)
    for (const q of [brim, [brim[1], brim[0]].map((e) => e.map((v): P3 => add(v, [0, 0.004, 0])))])
      near(
        H(q).map((e) => e.map(at)),
        () => cap,
        { code: CODE.cloth, open: true },
      );
  }
}

type At = (p: P3) => number[];

/** A cloth seen from both sides: rows of points, and a colour for each stretch between columns. */
function cloth(net: Net, at: At, rows: P3[][], hex: (stretch: number) => number, thick: P3): void {
  for (let k = 0; k + 1 < rows[0].length; k++)
    for (const back of [false, true]) {
      const pair = rows.map((q) => [q[k], q[k + 1]].map((v) => at(back ? add(v, thick) : v)));
      net(back ? pair.map((q) => [...q].reverse()) : pair, () => hex(k), {
        code: CODE.cloth,
        open: true,
      });
    }
}

/** A scarf held up between both hands. */
function scarf(near: Net, far: Net, at: At, wave: number): void {
  const N = 11;
  const rows = [0, 1].map((row) =>
    Array.from({ length: N + 1 }, (_, k): P3 => {
      const v = (k / N) * 2 - 1;
      const sag = 0.045 * (1 - v * v);
      return [
        v * 0.52,
        1.8 + row * 0.17 - sag - Math.max(0, Math.abs(v) - 0.72) * 0.5,
        0.1 + 0.018 * Math.sin(k * 1.3 + wave + row),
      ];
    }),
  );
  const hex = (k: number) => (k % 2 ? YELLOW : RED);
  cloth(near, at, rows, hex, [0, 0, -0.008]);
  cloth(
    far,
    at,
    rows.map((q) => [q[0], q[4], q[8], q[N]]),
    (k) => hex(k),
    [0, 0, -0.008],
  );
}

/** A little flag on a stick: Poland's, or in the colours of Kielce. */
function flag(near: Net, far: Net, at: At, hand: P3, sd: number, poland: boolean): void {
  const tip = add(hand, [sd * 0.1, 0.56, 0.03]);
  near(
    tube([add(hand, [sd * -0.02, -0.12, 0]), tip], [0.006, 0.005], 5).map((q) => q.map(at)),
    () => 0xc9b28a,
    { code: CODE.cloth },
  );
  const [upper, lower] = poland ? [0xf2f1ee, 0xd21f3c] : [YELLOW, RED];
  const N = 6;
  const line = (row: number) =>
    Array.from({ length: N + 1 }, (_, k): P3 => {
      const f = k / N;
      return add(tip, [
        sd * (0.42 * f - row * 0.027),
        -0.01 - row * 0.145 - f * f * 0.05,
        0.035 * Math.sin(f * 7 + row * 0.5) * f + 0.004,
      ]);
    });
  for (const [row, hex] of [
    [0, upper],
    [1, lower],
  ]) {
    // (Rows go up, columns to the person's left.)
    const rows = [line(row + 1), line(row)].map((q) => (sd > 0 ? q : [...q].reverse()));
    cloth(near, at, rows, () => hex, [0, 0, -0.004]);
    cloth(
      far,
      at,
      rows.map((q) => [q[0], q[N]]),
      () => hex,
      [0, 0, -0.004],
    );
  }
}
