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
): void {
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const at = ([u, h]: P2, v: number) => [x + u * c - v * s, y + h, z + u * s + v * c];
  const uv = side.map(([u, h]) => [u / 5, h / 5]);
  m.face(
    side.map((p) => at(p, w / 2)),
    uv,
    layer,
    hex,
  );
  m.face(side.map((p) => at(p, -w / 2)).reverse(), uv, layer, hex);
  side.forEach((p, i) => {
    const q = side[(i + 1) % side.length];
    if (p[1] === q[1] && p[1] < 0.4) return; // the underside
    m.face(
      [at(q, w / 2), at(p, w / 2), at(p, -w / 2), at(q, -w / 2)],
      [
        [0, 0],
        [0.1, 0],
        [0.1, 0.1],
        [0, 0.1],
      ],
      layer,
      hex,
    );
  });
}

const PAINTS = [
  0x23272b, 0x3a4046, 0x9ea4a8, 0xd9dbdb, 0xeef0ef, 0x2c4568, 0x7c2126, 0x5f676c, 0x1f3f36,
  0xb8a98c, 0x14171a, 0x6d8fa8,
];

function wheels(m: Masonry, at: [number, number, number], a: number, axles: number[], w: number) {
  const r = 0.33;
  const ring = Array.from({ length: 8 }, (_, i): P2 => {
    const q = ((i + 0.5) / 8) * Math.PI * 2;
    return [Math.cos(q) * r, r + Math.sin(q) * r];
  });
  for (const u of axles)
    slice(
      m,
      at,
      a,
      ring.map(([p, h]) => [p + u, h]),
      w,
      0x17191b,
      'plaster',
    );
}

export function car(m: Masonry, at: [number, number, number], a: number, hex: number): void {
  slice(
    m,
    at,
    a,
    [
      [-2.12, 0.28],
      [2.1, 0.28],
      [2.16, 0.66],
      [1.12, 0.92],
      [-1.95, 0.96],
      [-2.18, 0.76],
    ],
    1.78,
    hex,
  );
  slice(
    m,
    at,
    a,
    [
      [-1.86, 0.95],
      [1.06, 0.92],
      [0.28, 1.42],
      [-1.35, 1.44],
    ],
    1.52,
    0x1d2328,
  );
  slice(
    m,
    at,
    a,
    [
      [-1.4, 1.42],
      [0.34, 1.4],
      [0.2, 1.48],
      [-1.26, 1.5],
    ],
    1.46,
    hex,
  );
  wheels(m, at, a, [-1.32, 1.34], 1.82);
}

export function van(m: Masonry, at: [number, number, number], a: number, hex: number): void {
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
  slice(
    m,
    at,
    a,
    [
      [0.55, 1.25],
      [1.92, 1.25],
      [1.4, 2.02],
      [0.55, 2.05],
    ],
    1.99,
    0x1d2328,
  );
  wheels(m, at, a, [-1.7, 1.75], 1.98);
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
        if (![p, ...ends].every((q) => free(q.x, q.z, 1.05)) || trunk(p.x, p.z)) continue;
        m.goto(p.x, p.z, true);
        // The driver's right side faces with the race, the other one against it.
        const a = -p.yaw + Math.PI / 2 + (sd > 0 ? Math.PI : 0);
        const at: [number, number, number] = [p.x, p.y + 0.06, p.z];
        if (v < 0.13) van(m, at, a, w < 0.6 ? 0xeceeed : PAINTS[Math.floor(w * PAINTS.length)]);
        else car(m, at, a, PAINTS[Math.floor(w * PAINTS.length)]);
      }
}
