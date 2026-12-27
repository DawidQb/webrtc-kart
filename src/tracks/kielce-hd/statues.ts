import type { RealTerrain } from '../real-town/terrain';
import type { HdMasonry, Net } from './masonry';
import { CODE } from './materials';
import { kielek } from './boar';
import { supporter, tube, type P3, type Pose } from './people';
import { Wall } from './relief';
import { frame, shapes, smooth, turned, type Shape } from './sculpt';

/**
 * What stands in the squares: the monument of the coach with its passengers and the flags beside
 * it, the pump and the fountain of the Rynek, and (in a file of his own) Kiełek the boar.
 */

const BRONZE = 0x74695a;
const IRON = 0x46544e;
const WATER = 0xeef6fa;

/** The coach from its tail to its nose: how far forward, half as wide, from and to what height. */
const COACH = [
  [-2.42, 0.06, 0.45, 0.6],
  [-2.38, 0.32, 0.3, 0.8],
  [-2.2, 0.52, 0.22, 1],
  [-1.8, 0.6, 0.18, 1.18],
  [-1.2, 0.62, 0.17, 1.28],
  [0, 0.63, 0.17, 1.33],
  [1.4, 0.63, 0.17, 1.34],
  [1.85, 0.61, 0.18, 1.3],
  [2.1, 0.55, 0.2, 1.2],
  [2.24, 0.44, 0.25, 1.05],
  [2.3, 0.28, 0.33, 0.86],
  [2.32, 0.05, 0.5, 0.62],
];

/** A coach of the fifties, half as large as life, with the wind of its journey behind it. */
function coach(m: HdMasonry, x: number, y: number, z: number, yaw: number): void {
  const at = frame(x, y, z, yaw);
  const { near, far } = m.rounded(x, z);
  const rows = smooth(COACH, 4);
  const hull = (list: number[][], n: number): P3[][] =>
    list.map(([f, w, y0, y1]) =>
      Array.from({ length: n }, (_, k): P3 => {
        const a = ((k + 0.5) / n) * Math.PI * 2;
        const [c, s] = [Math.cos(a), Math.sin(a)];
        return [
          Math.sign(c) * Math.sqrt(Math.abs(c)) * w,
          (y0 + y1) / 2 + (Math.sign(s) * Math.sqrt(Math.abs(s)) * (y1 - y0)) / 2,
          f,
        ];
      }),
    );
  const fine = shapes(near, at, BRONZE, 0.7);
  fine(hull(rows, 28));
  shapes(far, at, BRONZE, 0.7)(hull(COACH, 12));

  /** On its side `sd` at (f, h), `out` before it. */
  const side = (sd: number, f: number, h: number, out: number): P3 => {
    const i = Math.max(
      1,
      rows.findIndex((r) => r[0] >= f),
    );
    const k = (f - rows[i - 1][0]) / (rows[i][0] - rows[i - 1][0]);
    const [w, y0, y1] = [1, 2, 3].map((j) => rows[i - 1][j] + (rows[i][j] - rows[i - 1][j]) * k);
    const v = Math.min(0.999, Math.abs((2 * h - y0 - y1) / (y1 - y0)));
    return [sd * (w * (1 - v ** 4) ** 0.25 + out), h, f];
  };
  const patch = (net: Net, rows: P3[][], hex: number, gloss: number) =>
    net(
      rows.map((q) => q.map(at)),
      () => hex,
      { code: CODE.cloth, gloss, open: true },
    );
  const pane = 0x23282a;
  for (const sd of [-1, 1]) {
    const across = (f0: number, f1: number, n: number, h: number, out: number) =>
      Array.from({ length: n + 1 }, (_, k) => {
        const t = sd > 0 ? 1 - k / n : k / n;
        return side(sd, f0 + (f1 - f0) * t, h, out);
      });
    for (let i = 0; i < 7; i++) {
      const [f0, f1] = [-1.72 + i * 0.5, -1.3 + i * 0.5];
      for (const [grow, out, hex, gloss] of [
        [0.025, 0.004, 0x857a69, 0.6],
        [0, 0.008, pane, 0.95],
      ])
        patch(
          near,
          [0.8 - grow, 0.95, 1.1 + grow].map((h) => across(f0 - grow, f1 + grow, 1, h, out)),
          hex,
          gloss,
        );
      if (i % 3 === 0)
        patch(
          far,
          [0.8, 1.1].map((h) => across(f0, f0 + (i < 6 ? 1.42 : 0.42), 1, h, 0.02)),
          pane,
          0.9,
        );
    }
    // Mouldings along it, and the lines in which the wind leaves it.
    for (const h of [0.68, 0.72])
      fine(
        tube(
          Array.from({ length: 9 }, (_, k) => side(sd, -1.9 + k * 0.47, h, 0.004)),
          [0.002, ...Array(7).fill(0.012), 0.002],
          5,
        ),
        0x857a69,
      );
    for (let i = 0; i < 6; i++) {
      const h = 0.3 + i * 0.15;
      const long = 0.95 - Math.abs(i - 2.5) * 0.16;
      const on = [-1, -1.4, -1.8, -2.1].map((f) => side(sd, f, h, -0.002));
      const [u] = on[3];
      const off = [0.35, 0.7, 1].map((t): P3 => [
        u * (1 - 0.25 * t),
        h + 0.05 * t,
        -2.1 - long * t,
      ]);
      fine(tube([...on, ...off], [0.002, 0.011, 0.014, 0.017, 0.016, 0.011, 0.002], 6));
    }
    for (const f of [-1.25, 1.35]) {
      const wheel = (r: number, u0: number, u1: number): P3[][] =>
        tube(
          [u0, u0 + 0.001, u1 - 0.02, u1 - 0.019, u1, u1 + 0.001].map((u): P3 => [sd * u, 0.2, f]),
          [0.004, r, r, r * 0.97, r * 0.9, 0.004],
          16,
        );
      fine(wheel(0.25, 0.5, 0.632), 0x1f1d1a, 0.2);
      fine(wheel(0.2, 0.5, 0.645), 0x35302a, 0.4);
      fine(wheel(0.1, 0.5, 0.655));
      shapes(far, at, 0x35302a, 0.4)(wheel(0.2, 0.5, 0.65).map((q) => q.filter((_, k) => k % 2)));
    }
    // Lamps.
    fine(
      tube(
        [2.16, 2.27, 2.29, 2.295].map((f): P3 => [sd * 0.36, 0.42, f]),
        [0.07, 0.07, 0.05, 0.003],
        12,
      ),
      0x8d8672,
      0.8,
    );
  }
  // The windscreen in two halves, that go round the nose, and the grille under it.
  const nose = (u: number, h: number, out: number): P3 => {
    const list = rows.filter((r) => r[0] > 1.6);
    let [lo, hi] = [0, list.length - 1];
    const covers = ([, w, y0, y1]: number[]) => {
      const v = (2 * h - y0 - y1) / (y1 - y0);
      return Math.abs(v) < 1 && Math.abs(u) < w * (1 - v ** 4) ** 0.25;
    };
    while (hi - lo > 1) {
      const i = (lo + hi) >> 1;
      if (covers(list[i])) lo = i;
      else hi = i;
    }
    return [u, h, list[lo][0] + out];
  };
  for (const [u0, u1, h0, h1, hex] of [
    [-0.42, -0.02, 0.82, 1.04, pane],
    [0.02, 0.42, 0.82, 1.04, pane],
    [-0.16, 0.16, 0.36, 0.62, 0x2d2923],
  ])
    for (const net of [near, far]) {
      const n = net === near ? 4 : 1;
      patch(
        net,
        Array.from({ length: n + 1 }, (_, j) =>
          Array.from({ length: n + 1 }, (_, k) =>
            nose(u0 + ((u1 - u0) * k) / n, h0 + ((h1 - h0) * j) / n, 0.055),
          ),
        ),
        hex,
        0.9,
      );
    }
}

/** Its passengers: where (along the wall towards the coach's nose, across it), and what they do. */
const PASSENGERS: [along: number, across: number, turn: number, Pose][] = [
  [6.9, 1.2, 0.4, 'folded'],
  [6.3, 1.75, -1.2, 'film'],
  [5.8, 1.1, 2.6, 'down'],
  [4.6, -0.9, 0.9, 'pockets'],
  [3.6, -1.2, 0.2, 'wave'],
  [2.9, 1.5, 2.2, 'folded'],
  [2.4, 1.75, 1.2, 'pockets'],
  [2.55, 1.05, -2, 'down'],
  [1.95, 1.4, -1, 'film'],
  [-1.6, 1.55, 1.3, 'wave'],
  [-5.2, 1.3, 1.6, 'film'],
];

/** The monument: a low wall of split slate, and on it the coach and those that wait for it. */
export function coachMonument(m: HdMasonry, x: number, y: number, z: number, yaw: number): void {
  const [LONG, DEEP, HIGH] = [17, 5, 1.45];
  const at = frame(x, y, z, yaw);
  const { near, far } = m.standing(x, z);
  const slate = 0x5b6064;
  // (Corners from its front left one, seen from before it.)
  const corners = [
    [DEEP / 2, LONG / 2],
    [DEEP / 2, -LONG / 2],
    [-DEEP / 2, -LONG / 2],
    [-DEEP / 2, LONG / 2],
  ].map(([u, f]) => at([u, 0, f]));
  for (const put of [near, far])
    corners.forEach((p, i) => {
      const q = corners[(i + 1) % 4];
      const l = i % 2 ? DEEP : LONG;
      const w = new Wall(put, [p[0], y - 0.5, p[2]], [q[0], q[2]], HIGH + 0.5, slate);
      w.panel([0, 0, l, HIGH + 0.44], 0, CODE.granite, slate, 0.9, [
        i * 7,
        0,
        i * 7 + l / 0.3,
        (HIGH + 0.44) / 0.045,
      ]);
    });
  m.goto(x, z, true);
  m.box(x, y + HIGH - 0.06, z, [DEEP + 0.1, 0.08, LONG + 0.1], -yaw, 'concrete', 0x55595b);

  const top = y + HIGH + 0.02;
  const [cx, , cz] = at([-0.25, 0, -0.6]);
  coach(m, cx, top, cz, yaw);
  // The passengers are cast by the makers of the spectators, but in bronze.
  const size = 0.62;
  PASSENGERS.forEach(([f, u, turn, pose], i) => {
    const [px, , pz] = at([u, 0, f]);
    const cast =
      (net: Net): Net =>
      (rows, _, { open }) =>
        net(
          rows.map((q) =>
            q.map((p) => [
              px + (p[0] - px) * size,
              top + (p[1] - top) * size,
              pz + (p[2] - pz) * size,
            ]),
          ),
          () => BRONZE,
          { code: CODE.cloth, gloss: 0.55, open },
        );
    const nets = m.rounded(px, pz);
    const mould = { rounded: () => ({ near: cast(nets.near), far: cast(nets.far) }) };
    const luck = (k: number) => 0.15 + ((i * 0.377 + k * 0.213) % 0.8);
    supporter(mould, [px, top, pz], yaw + turn, [luck(0), luck(1), luck(2), luck(3)], pose);
    if (i % 3) return;
    // A suitcase.
    const [bx, , bz] = at([u + 0.32, 0, f - 0.1]);
    m.box(bx, top - 0.01, bz, [0.12, 0.24, 0.34], -yaw - turn, 'plaster', BRONZE);
  });
}

/** A flag on a tall pole: `hex` at the top and at the bottom. */
function flag(m: HdMasonry, x: number, y: number, z: number, yaw: number, hex: number[]): void {
  const at = frame(x, y, z, yaw);
  const { near, far } = m.rounded(x, z);
  const [HIGH, WIDE, DROP] = [10.4, 1.5, 2.5];
  const pole = turned(
    [
      [0.14, -0.3],
      [0.14, 0.12],
      [0.075, 0.16],
      [0.045, HIGH],
      [0.07, HIGH + 0.03],
      [0.05, HIGH + 0.1],
      [0.003, HIGH + 0.13],
    ],
    12,
  );
  shapes(near, at, 0xe6e8e9, 0.5)(pole);
  shapes(far, at, 0xe6e8e9, 0.5)(pole.map((q) => q.filter((_, k) => k % 3 === 0)));
  hex.forEach((colour, part) => {
    const cloth = (n: number, rows: number, back: boolean) =>
      Array.from({ length: rows + 1 }, (_, j) => {
        const down = (part + 1 - j / rows) / hex.length;
        const row = Array.from({ length: n + 1 }, (_, k): P3 => {
          const f = k / n;
          // It hangs down more than it flies, in folds that run from the pole's top outwards.
          const fold = Math.sin(f * 11 - down * 3.4 + x) * 0.13 * f;
          return [
            fold + (back ? -0.004 : 0.004),
            HIGH - 0.12 - down * DROP - f * f * 0.62,
            0.05 + WIDE * f * (0.82 - 0.24 * down * f),
          ];
        });
        return back ? row : row.reverse();
      });
    for (const back of [false, true]) {
      const o = { code: CODE.cloth, open: true };
      near(
        cloth(14, 8, back).map((q) => q.map(at)),
        () => colour,
        o,
      );
      far(
        cloth(4, 1, back).map((q) => q.map(at)),
        () => colour,
        o,
      );
    }
  });
}

/** A pump of cast iron over a trough. */
function pump(m: HdMasonry, x: number, y: number, z: number, yaw: number): void {
  const at = frame(x, y, z, yaw);
  const { near, far } = m.rounded(x, z);
  const post: [number, number][] = [
    [0.36, -0.1],
    [0.36, 0.12],
    [0.3, 0.16],
    [0.29, 0.3],
    [0.2, 0.38],
    [0.17, 0.52],
    [0.15, 1.45],
    [0.2, 1.5],
    [0.2, 1.58],
    [0.15, 1.63],
    [0.145, 2.02],
    [0.21, 2.08],
    [0.21, 2.16],
    [0.16, 2.28],
    [0.06, 2.4],
    [0.035, 2.44],
    [0.06, 2.5],
    [0.045, 2.56],
    [0.003, 2.6],
  ];
  const fine = shapes(near, at, IRON, 0.5);
  fine(turned(post, 20));
  shapes(far, at, IRON, 0.5)(turned(post, 7));
  fine(
    tube(
      [
        [0, 1.2, 0.08],
        [0, 1.28, 0.28],
        [0, 1.27, 0.42],
        [0, 1.18, 0.52],
        [0, 1.04, 0.54],
      ],
      [0.055, 0.045, 0.042, 0.045, 0.05],
      10,
    ),
  );
  fine(
    tube(
      [
        [0, 1.86, -0.1],
        [0, 1.98, -0.32],
        [0, 1.86, -0.6],
        [0, 1.4, -0.74],
        [0, 0.95, -0.7],
        [0, 0.88, -0.69],
        [0, 0.83, -0.685],
      ],
      [0.035, 0.03, 0.026, 0.022, 0.02, 0.035, 0.004],
      8,
    ),
  );
  m.goto(x, z, true);
  m.box(x, y - 0.3, z, [2.6, 0.4, 2.6], -yaw, 'concrete', 0x9c9890);
  const [tx, , tz] = at([0, 0, 0.72]);
  m.box(tx, y + 0.1, tz, [0.96, 0.44, 0.62], -yaw, 'concrete', 0x87837b);
  m.box(tx, y + 0.5, tz, [0.8, 0.045, 0.46], -yaw, 'sheet', 0x3a474c);
}

/** One jet of the fountain, straight out of the paving, that breaks into drops at its top. */
function jet(m: HdMasonry, x: number, y: number, z: number, high: number, i: number): void {
  const at = frame(x, y, z, i * 1.7);
  const { near, far } = m.rounded(x, z);
  const water: Shape = (rings) =>
    near(
      rings.map((q) => q.map(at)),
      () => WATER,
      { code: CODE.cloth, gloss: 0.85 },
    );
  near(
    turned(
      [
        [0.17, -0.05],
        [0.17, 0.012],
        [0.15, 0.018],
        [0.003, 0.018],
      ],
      14,
    ).map((q) => q.map(at)),
    () => 0x5c6264,
    { code: CODE.cloth, gloss: 0.4 },
  );
  const wobble = (k: number) => 0.008 * Math.sin(k * 2.7 + i * 2);
  water(
    tube(
      Array.from({ length: 9 }, (_, k): P3 => [wobble(k), (high * k) / 8, wobble(k + 3)]),
      Array.from({ length: 9 }, (_, k) => 0.026 + 0.007 * Math.sin(k * 3.1 + i) - k * 0.0008),
      7,
    ),
  );
  for (let k = 0; k < 9; k++) {
    // Thrown out and falling back.
    const a = k * 2.4;
    const [out, up, fall] = [0.08 + (k % 3) * 0.05, 0.05 + (k % 2) * 0.06, 0.2 + (k % 4) * 0.09];
    const arc = [0, 0.3, 0.6, 0.85, 1].map((t): P3 => [
      Math.cos(a) * out * t,
      high - 0.03 + up * 4 * t * (1 - t) - fall * t * t,
      Math.sin(a) * out * t,
    ]);
    water(tube(arc, [0.015, 0.009, 0.007, 0.006, 0.001], 4));
  }
  far(
    tube(
      [
        [0, 0, 0],
        [0, high * 0.7, 0],
        [0, high, 0],
        [0, high + 0.05, 0],
      ],
      [0.03, 0.026, 0.09, 0.01],
      4,
    ).map((q) => q.map(at)),
    () => WATER,
    { code: CODE.cloth, gloss: 0.85 },
  );
}

export function buildStatues(m: HdMasonry, terrain: RealTerrain): void {
  const h = (x: number, z: number) => terrain.heightAt(x, z);
  kielek(m, terrain);
  pump(m, 31, h(31, -9), -9, Math.PI);
  for (let i = 0; i < 10; i++) {
    const [x, z] = [22 + (i % 5) * 1.8, 4 + Math.floor(i / 5) * 2.4];
    jet(m, x, h(x, z), z, 0.9 + ((i * 7) % 5) * 0.3, i);
  }
  // The coach's side is towards the street.
  coachMonument(m, -739, h(-739, -424), -424, Math.atan2(0.38, -0.92));
  // Of Kielce, Europe and Poland.
  [[0xc41e3a], [0x24489c], [0xf2f1ee, 0xd21f3c]].forEach((hex, i) => {
    const [x, z] = [-724 + i * 3.4, -404 + i * 2.6];
    flag(m, x, h(x, z), z, 2.77, hex);
  });
}
