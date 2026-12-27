import type { Track } from '../track';
import { mulberry32 } from '../../util/rng';
import type { LayerName, Masonry } from './masonry';
import type { FreeGround } from './place';
import type { Town } from './spec';

/** Parked cars, vans and city buses. Lengths run along `a` (radians from +x towards +z). */

type P2 = [number, number];

/** A body of constant section across: its side view (length, height; counter-clockwise). */
function slice(
  m: Masonry,
  [x, y, z]: [number, number, number],
  a: number,
  side: P2[],
  w: number,
  hex: number,
  layer: LayerName = 'plaster',
  /** Its two sides alone, with nothing between them. */
  flat = false,
): void {
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const at = ([u, h]: P2, v: number) => [x + u * c - v * s, y + h, z + u * s + v * c];
  const pane = layer === 'industrial';
  const uv = side.map(([u, h]) => (pane ? [0.32 + u / 500, 0.86 + h / 500] : [u / 5, h / 5]));
  m.face(
    side.map((p) => at(p, w / 2)),
    uv,
    layer,
    hex,
  );
  m.face(side.map((p) => at(p, -w / 2)).reverse(), uv, layer, hex);
  if (flat) return;
  side.forEach((p, i) => {
    const q = side[(i + 1) % side.length];
    if (p[1] === q[1] && p[1] < 0.4) return; // the underside
    m.face(
      [at(q, w / 2), at(p, w / 2), at(p, -w / 2), at(q, -w / 2)],
      [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ].map(([u, v]) => (pane ? [0.31 + u / 60, 0.85 + v / 60] : [u / 10, v / 10])),
      layer,
      hex,
    );
  });
}

/** Glass that shows the sky: a pane of the industrial windows' picture. */
function glass(m: Masonry, at: [number, number, number], a: number, side: P2[], w: number): void {
  slice(m, at, a, side, w, 0xffffff, 'industrial');
}

export const PAINTS = [
  0x23272b, 0x3a4046, 0x9ea4a8, 0xd9dbdb, 0xeef0ef, 0x2c4568, 0x7c2126, 0x5f676c, 0x1f3f36,
  0xb8a98c, 0x14171a, 0x6d8fa8,
];

function wheels(
  m: Masonry,
  at: [number, number, number],
  a: number,
  axles: number[],
  w: number,
  r = 0.33,
  far = false,
) {
  const n = far ? 6 : 10;
  const disc = (u: number, size: number) =>
    Array.from({ length: n }, (_, i): P2 => {
      const q = ((i + 0.5) / n) * Math.PI * 2;
      return [u + Math.cos(q) * size, r + Math.sin(q) * size];
    });
  for (const u of axles) {
    slice(m, at, a, disc(u, r), w, 0x17191b, 'plaster', far);
    if (!far) slice(m, at, a, disc(u, r * 0.58), w + 0.03, 0x9ba0a3, 'plaster', true);
  }
}

/** Lamps at both ends of a vehicle: at `front` and `back` along it, `v` to either side. */
function lamps(
  m: Masonry,
  [x, y, z]: [number, number, number],
  a: number,
  [back, front]: [number, number],
  h: number,
  v: number,
): void {
  const [c, s] = [Math.cos(a), Math.sin(a)];
  for (const w of [-v, v])
    for (const [u, hex] of [
      [front, 0xf4f3e6],
      [back, 0xa81c22],
    ])
      m.box(x + u * c - w * s, y + h, z + u * s + w * c, [0.06, 0.14, 0.34], a, 'plaster', hex);
}

/** A car; `far` leaves out what does not show from the other side of a car park. */
export function car(
  m: Masonry,
  at: [number, number, number],
  a: number,
  hex: number,
  far = false,
): void {
  if (m.cars) {
    m.cars.push({ at, a, hex });
    return;
  }
  const body = (side: P2[], w: number, colour: number) => slice(m, at, a, side, w, colour);
  body(
    [
      [-2.12, 0.3],
      [2.08, 0.3],
      [2.18, 0.5],
      [2.12, 0.7],
      [1.12, 0.92],
      [-1.95, 0.96],
      [-2.18, 0.8],
      [-2.2, 0.5],
    ],
    1.78,
    hex,
  );
  // Sills and bumpers of dark plastic.
  if (!far)
    body(
      [
        [-2.22, 0.26],
        [2.16, 0.26],
        [2.2, 0.42],
        [-2.24, 0.42],
      ],
      1.8,
      0x25282b,
    );
  glass(
    m,
    at,
    a,
    [
      [-1.9, 0.95],
      [1.08, 0.92],
      [0.28, 1.42],
      [-1.35, 1.44],
    ],
    1.54,
  );
  // The pillars between the windows, and the roof.
  if (!far)
    for (const [u, lean] of [
      [-0.42, 0],
      [-1.48, 0.28],
    ])
      body(
        [
          [u, 0.94],
          [u + 0.1, 0.94],
          [u + 0.1 + lean, 1.44],
          [u + lean, 1.44],
        ],
        1.56,
        hex,
      );
  body(
    [
      [-1.4, 1.42],
      [0.34, 1.4],
      [0.2, 1.48],
      [-1.26, 1.5],
    ],
    1.5,
    hex,
  );
  if (!far) lamps(m, at, a, [-2.18, 2.13], 0.62, 0.66);
  wheels(m, at, a, [-1.32, 1.34], 1.82, 0.33, far);
}

export function van(m: Masonry, at: [number, number, number], a: number, hex: number): void {
  if (m.cars) {
    m.cars.push({ at, a, hex, van: true });
    return;
  }
  slice(
    m,
    at,
    a,
    [
      [-2.7, 0.35],
      [2.6, 0.35],
      [2.65, 1],
      [2, 1.22],
      [1.35, 2.2],
      [-2.7, 2.3],
    ],
    1.95,
    hex,
  );
  glass(
    m,
    at,
    a,
    [
      [0.55, 1.25],
      [2.02, 1.25],
      [1.42, 2.1],
      [0.55, 2.1],
    ],
    1.98,
  );
  slice(
    m,
    at,
    a,
    [
      [-2.74, 0.3],
      [2.64, 0.3],
      [2.7, 0.55],
      [-2.76, 0.55],
    ],
    1.98,
    0x2a2d30,
  );
  lamps(m, at, a, [-2.7, 2.62], 0.78, 0.76);
  wheels(m, at, a, [-1.7, 1.75], 1.98);
}

/** A touring coach at its stand, with a band of colour along the side. */
export function coach(
  m: Masonry,
  at: [number, number, number],
  a: number,
  hex: number,
  band: number,
): void {
  const [x, y, z] = at;
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const body: P2[] = [
    [-5.95, 0.38],
    [5.8, 0.38],
    [6, 0.6],
    [6, 1.35],
    [5.62, 3.0],
    [5.3, 3.2],
    [-5.8, 3.2],
    [-5.98, 3],
  ];
  m.lacquer = true;
  slice(m, at, a, body, 2.5, hex);
  // The band, the row of windows with their pillars, and the slanting windscreen.
  slice(
    m,
    at,
    a,
    [
      [-5.9, 0.85],
      [5.9, 0.85],
      [5.9, 1.2],
      [-5.9, 1.02],
    ],
    2.53,
    band,
  );
  const pane = (side: P2[], w: number) => glass(m, at, a, side, w);
  for (let k = 0; k < 6; k++) {
    const u = -5.7 + k * 1.72;
    pane(
      [
        [u, 1.45],
        [u + 1.62, 1.45],
        [u + 1.62, 2.72],
        [u, 2.72],
      ],
      2.54,
    );
  }
  pane(
    [
      [4.62, 0.7],
      [5.4, 0.7],
      [5.3, 2.72],
      [4.62, 2.72],
    ],
    2.54,
  );
  pane(
    [
      [5.9, 1.4],
      [6.03, 1.4],
      [5.68, 2.9],
      [5.55, 2.9],
    ],
    2.3,
  );
  pane(
    [
      [-6.02, 1.6],
      [-5.9, 1.6],
      [-5.9, 2.8],
      [-6, 2.8],
    ],
    2.1,
  );
  for (const v of [-0.95, 0.95]) {
    m.box(x + 6 * c - v * s, y + 0.72, z + 6 * s + v * c, [0.06, 0.2, 0.4], a, 'plaster', 0xf6f2dc);
    m.box(x - 6 * c - v * s, y + 0.9, z - 6 * s + v * c, [0.06, 0.4, 0.2], a, 'plaster', 0xb3202a);
    // Mirrors like a snail's horns.
    const [u, w] = [6.15, v * 1.38];
    m.box(x + u * c - w * s, y + 2.1, z + u * s + w * c, [0.12, 0.5, 0.2], a, 'plaster', 0x1a1d1f);
  }
  m.box(x - 1.4 * c, y + 3.18, z - 1.4 * s, [2.6, 0.22, 1.7], a, 'plaster', 0xdfe2e2);
  wheels(m, at, a, [-3.5, 3.55], 2.52, 0.5);
  m.lacquer = false;
}

/** One of Berlin's yellow buses: a double-decker, or (with `decks` 1) an articulated one. */
export function bus(m: Masonry, [x, y, z]: [number, number, number], a: number, decks: 1 | 2) {
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const yellow = 0xf2c515;
  const part = (from: number, to: number, h: number) => {
    const mid = (from + to) / 2;
    const at: [number, number, number] = [x + mid * c, y, z + mid * s];
    const l = to - from;
    m.box(at[0], y + 0.3, at[2], [l, h - 0.3, 2.5], a, 'plaster', yellow);
    m.box(at[0], y + 1.15, at[2], [l - 0.5, 1.15, 2.54], a, 'plaster', 0x20262b);
    if (h > 4) m.box(at[0], y + 2.75, at[2], [l - 0.3, 0.95, 2.54], a, 'plaster', 0x20262b);
    // The windscreen, and the bright line of its destination board.
    m.box(x + to * c, y + 1, z + to * s, [0.08, h - 1.35, 2.3], a, 'plaster', 0x20262b);
    m.box(x + to * c, y + 2.42, z + to * s, [0.12, 0.24, 1.5], a, 'plaster', 0xffb54a);
    wheels(m, [x, y, z], a, [from + 2.4, to - 2.7], 2.54);
  };
  if (decks === 2) part(-6.8, 6.8, 4.1);
  else {
    part(-0.6, 9, 3);
    m.box(x - 1 * c, y + 0.4, z - 1 * s, [0.9, 2.5, 2.3], a, 'plaster', 0x2b2f32);
    part(-9, -1.4, 3);
  }
}

/** Cars at the kerb, behind the barriers, wherever houses, trees and signs leave room. */
export function parkCars(m: Masonry, t: Track, town: Town, free: FreeGround): void {
  const rnd = mulberry32(3030);
  const len = t.length;
  const taken = [...town.signs.map((s) => s.at), ...town.busStops.map((b) => b[0]), ...town.zebras];
  const near = (s: number) =>
    taken.some((f) => {
      const d = s - f * len;
      return d > -7 && d < 9;
    });
  const { count, pos } = town.map.trees();
  const trees = new Set<string>();
  for (let i = 0; i < count; i++)
    trees.add(`${Math.round(pos[i * 2] / 2)},${Math.round(pos[i * 2 + 1] / 2)}`);
  const trunk = (x: number, z: number) => {
    for (const i of [-1, 0, 1])
      for (const j of [-1, 0, 1])
        if (trees.has(`${Math.round(x / 2) + i},${Math.round(z / 2) + j}`)) return true;
    return false;
  };
  for (const [from, to, side] of town.parked ?? [])
    for (const sd of side ? [side] : [-1, 1])
      for (let s = from * len + 4; s < to * len - 4; s += 5.5 + rnd() * 1.2) {
        const [u, v, w] = [rnd(), rnd(), rnd()];
        if (u < 0.2 || near(s)) continue;
        const p = t.pointAt(s, sd * (t.wallOffset + 1.95));
        const ends = [-2.2, 2.2].map((k) => t.pointAt(s + k, sd * (t.wallOffset + 1.95)));
        if (![p, ...ends].every((q) => free(q.x, q.z, 1.05) && !m.blocked(q.x, q.z, 0.95)))
          continue;
        if (trunk(p.x, p.z)) continue;
        for (const q of [p, ...ends]) m.busy.push([q.x, q.z, 0.95]);
        m.goto(p.x, p.z, true);
        // The driver's right side faces with the race, the other one against it.
        const a = -p.yaw + Math.PI / 2 + (sd > 0 ? Math.PI : 0);
        const at: [number, number, number] = [p.x, p.y + 0.06, p.z];
        if (v < 0.13) van(m, at, a, w < 0.6 ? 0xeceeed : PAINTS[Math.floor(w * PAINTS.length)]);
        else car(m, at, a, PAINTS[Math.floor(w * PAINTS.length)]);
      }
}
