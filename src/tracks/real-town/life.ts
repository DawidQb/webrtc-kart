import type { Track } from '../track';
import { mulberry32 } from '../../util/rng';
import { beam, type Masonry } from './masonry';
import { revolve, squares, type FreeGround } from './place';
import { contains, type P2 } from './roof';
import type { Town } from './spec';
import type { RealTerrain } from './terrain';
import { car, PAINTS, van } from './vehicles';

/** What makes a town look lived in: people by the road, cars on its car parks, sports pitches. */

const COATS = [
  0x2f4a6b, 0xb8372f, 0xe7e2d6, 0x3f6b4a, 0xe0a83a, 0x6b4a7a, 0x23282d, 0x8fb3c9, 0xd77a8f,
  0x9a9f97,
];
const TROUSERS = [0x2b3444, 0x4a4238, 0x1f2225, 0x6f7a86, 0x8c7d64];
const HAIR = [0x2a1d14, 0x5a3a22, 0x8a6a3c, 0xc7a869, 0x8f8a84, 0x1a1614];
const SKIN = [0xe6b793, 0xdca67f, 0xf0c6a6];

/** Somebody standing at (x, y, z), looking along `yaw` (0 = +z). `r`: four chances (0..1). */
export function person(
  m: Masonry,
  [x, y, z]: [number, number, number],
  yaw: number,
  r: [number, number, number, number],
): void {
  const pick = (a: number[], v: number) => a[Math.floor(v * a.length) % a.length];
  const tall = 0.92 + r[3] * 0.14;
  const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
  /** `u` to the person's left, `h` up, `f` forwards. */
  const at = (u: number, h: number, f: number) => [
    x + (u * c + f * s) * tall,
    y + h * tall,
    z + (f * c - u * s) * tall,
  ];
  const round = (u: number, f: number, n: number, p: [number, number][], hex: number) => {
    const [px, , pz] = at(u, 0, f);
    const scaled = p.map(([a, h]): [number, number] => [a * tall, h * tall]);
    revolve(m, [px, pz], y, scaled, n, 'plaster', hex);
  };
  const coat = pick(COATS, r[0]);
  const legs = pick(TROUSERS, r[1]);
  const skin = pick(SKIN, r[2] * 7.3);
  for (const u of [-0.095, 0.095]) {
    round(
      u,
      0,
      5,
      [
        [0.075, 0.02],
        [0.075, 0.45],
        [0.1, 0.86],
      ],
      legs,
    );
    const [fx, fy, fz] = at(u, 0, 0.05);
    m.box(fx, fy, fz, [0.1, 0.08, 0.26], -yaw, 'plaster', 0x2a2522);
  }
  round(
    0,
    0,
    7,
    [
      [0.17, 0.78],
      [0.185, 0.95],
      [0.2, 1.3],
      [0.15, 1.42],
      [0.05, 1.47],
    ],
    coat,
  );
  round(
    0,
    0.01,
    7,
    [
      [0.045, 1.42],
      [0.06, 1.5],
      [0.1, 1.6],
      [0.085, 1.7],
      [0.02, 1.76],
    ],
    skin,
  );
  const hair = pick(HAIR, r[2]);
  round(
    0,
    -0.024,
    7,
    [
      [0.1, 1.6],
      [0.113, 1.66],
      [0.1, 1.74],
      [0.02, 1.795],
    ],
    hair,
  );
  if (r[2] * 10 - Math.floor(r[2] * 10) < 0.45) {
    const [hx, hy, hz] = at(0, 1.4, -0.085);
    m.box(hx, hy, hz, [0.19, 0.28, 0.07], -yaw, 'plaster', hair);
  }
  // Arms: down, on the railing, or up and cheering.
  const pose = r[1] < 0.25 ? 'up' : r[1] < 0.6 ? 'front' : 'down';
  for (const u of [-1, 1]) {
    const shoulder = at(u * 0.2, 1.36, 0);
    const up = pose === 'up' && (u > 0 || r[0] < 0.5);
    const elbow = up ? at(u * 0.4, 1.5, 0.06) : at(u * 0.28, 1.08, pose === 'front' ? 0.06 : 0);
    const hand = up
      ? at(u * 0.36, 1.86, 0.12)
      : pose === 'front'
        ? at(u * 0.16, 1.06, 0.3)
        : at(u * 0.27, 0.82, 0.05);
    beam(m, shoulder, elbow, [0.09, 0.09], 'plaster', coat);
    beam(m, elbow, hand, [0.075, 0.075], 'plaster', r[3] < 0.5 ? skin : coat);
  }
}

/** Is a road of the map (`more` metres wider than drawn) at the point? Only near the race. */
export function sideRoads(town: Town, t: Track): (p: P2, more: number) => boolean {
  const pieces: { a: P2; b: P2; w: number; box: [number, number, number, number] }[] = [];
  const near = new Set<string>();
  for (let i = 0; i < t.n; i += 8)
    for (const dx of [-40, 0, 40])
      for (const dz of [-40, 0, 40])
        near.add(`${Math.floor((t.px[i] + dx) / 40)},${Math.floor((t.pz[i] + dz) / 40)}`);
  for (const { kind, width, line } of town.map.roads()) {
    if (kind !== 'r') continue;
    for (let i = 0; i < line.length - 2; i += 2) {
      const [ax, az, bx, bz] = line.subarray(i, i + 4);
      const close = [0, 0.5, 1].some((f) =>
        near.has(
          `${Math.floor((ax + (bx - ax) * f) / 40)},${Math.floor((az + (bz - az) * f) / 40)}`,
        ),
      );
      if (!close) continue;
      const w = width / 2;
      pieces.push({
        a: [ax, az],
        b: [bx, bz],
        w,
        box: [
          Math.min(ax, bx) - w,
          Math.max(ax, bx) + w,
          Math.min(az, bz) - w,
          Math.max(az, bz) + w,
        ],
      });
    }
  }
  const find = squares(pieces);
  return ([x, z], more) =>
    find(x, z, Math.max(0, more), ({ a, b, w }) => {
      const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
      const k = Math.max(
        0,
        Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)),
      );
      return Math.hypot(a[0] + dx * k - x, a[1] + dz * k - z) < w + more;
    });
}

/** The height to stand at beside the road: on its shoulder, or on the ground beyond. */
function footing(t: Track, terrain: RealTerrain, x: number, z: number, y: number, d: number) {
  const own = Math.abs(d) - t.wallOffset;
  return own < 3 ? y + 0.05 : terrain.heightAt(x, z);
}

/** Spectators and passers-by, alone and in little groups, behind the barriers. */
export function standPeople(
  m: Masonry,
  t: Track,
  town: Town,
  terrain: RealTerrain,
  free: FreeGround,
  road: (p: P2, more: number) => boolean,
  figure: (...a: Parameters<typeof person>) => void = person,
): void {
  const rnd = mulberry32(1812);
  const keep = [...town.signs.map((s) => [s.at, s.side]), ...town.busStops];
  const { count, pos } = town.map.trees();
  const spots = Array.from({ length: count }, (_, i): P2 => [pos[i * 2], pos[i * 2 + 1]]);
  for (const [x, z] of town.trees) spots.push([x, z]);
  const trunk = squares(
    spots.map((p) => ({ p, box: [p[0], p[0], p[1], p[1]] as [number, number, number, number] })),
  );
  const stood: P2[] = [];
  for (const [from, to, every] of town.people ?? [])
    for (let s = from * t.length + rnd() * every; s < to * t.length; s += every * (0.5 + rnd())) {
      const sd = rnd() < 0.5 ? 1 : -1;
      const n = 1 + Math.floor(rnd() * rnd() * 4.5);
      const back = 0.75 + rnd() * rnd() * 1.6;
      for (let k = 0; k < n; k++) {
        const chance: [number, number, number, number] = [rnd(), rnd(), rnd(), rnd()];
        const d = sd * (t.wallOffset + back + rnd() * 0.35);
        const at = s + k * (0.62 + rnd() * 0.2);
        const p = t.pointAt(at, d);
        if (keep.some(([f, side]) => side === sd && Math.abs(f * t.length - at) < 3.4)) continue;
        if (road([p.x, p.z], 0.3) || m.blocked(p.x, p.z, 0.25)) continue;
        if (!free(p.x, p.z, 0.45) || trunk(p.x, p.z, 0.8, ({ p: q }) => near(q, p, 0.8))) continue;
        if (stood.some((q) => near(q, p, 0.5))) continue;
        stood.push([p.x, p.z]);
        // Most of them watch the race come; a few talk to each other.
        const c = t.pointAt(at - 7 + rnd() * 6, 0);
        const yaw = Math.atan2(c.x - p.x, c.z - p.z) + (chance[3] < 0.15 ? 1.4 : 0);
        m.goto(p.x, p.z, true);
        figure(m, [p.x, footing(t, terrain, p.x, p.z, p.y, d), p.z], yaw, chance);
      }
    }
}
const near = (q: P2, p: { x: number; z: number }, r: number) =>
  Math.hypot(q[0] - p.x, q[1] - p.z) < r;

const ringOf = (o: Float32Array | number[]): P2[] =>
  Array.from({ length: o.length / 2 }, (_, i): P2 => [o[i * 2], o[i * 2 + 1]]);

/** The longest side of an outline: its direction. */
function grain(ring: P2[]): P2 {
  let best = 0;
  let dir: P2 = [1, 0];
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length];
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (l > best) [best, dir] = [l, [(q[0] - p[0]) / l, (q[1] - p[1]) / l]];
  });
  return dir;
}

/** Rows of cars on the car parks that can be seen from the race. */
export function fillCarParks(
  m: Masonry,
  t: Track,
  town: Town,
  terrain: RealTerrain,
  free: FreeGround,
): void {
  if (!town.carParks) return;
  const rnd = mulberry32(5151);
  const { count, pos } = town.map.trees();
  const trunk = squares(
    Array.from({ length: count }, (_, i) => {
      const [x, z] = [pos[i * 2], pos[i * 2 + 1]];
      return { p: [x, z] as P2, box: [x, x, z, z] as [number, number, number, number] };
    }),
  );
  for (const { kind, ring: o } of town.map.ground()) {
    if (kind !== 'a') continue;
    const ring = ringOf(o);
    const mid = ring.reduce(([a, b], [x, z]): P2 => [a + x / ring.length, b + z / ring.length], [
      0, 0,
    ] as P2);
    const pr = t.project(mid[0], terrain.heightAt(...mid), mid[1]);
    const c = t.pointAt(pr.s, 0);
    if (Math.hypot(mid[0] - c.x, mid[1] - c.z) > 95) continue;
    const [ux, uz] = grain(ring);
    const us = ring.map(([x, z]) => x * ux + z * uz);
    const vs = ring.map(([x, z]) => -x * uz + z * ux);
    const [u0, u1, v0, v1] = [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)];
    const at = (u: number, v: number): P2 => [u * ux - v * uz, u * uz + v * ux];
    const a = Math.atan2(uz, ux) + Math.PI / 2;
    // Two rows nose to nose, an aisle, two rows, …
    for (let v = v0 + 2.7, row = 0; v < v1 - 2.4; v += row % 2 ? 11 : 5.1, row++)
      for (let u = u0 + 1.6; u < u1 - 1.2; u += 2.65) {
        const [full, look, turn, slip] = [rnd(), rnd(), rnd(), rnd()];
        if (full > town.carParks) continue;
        const p = at(u, v + (slip - 0.5) * 0.4);
        const corners = [-1, 1].flatMap((i) => [-2.4, 2.4].map((j) => at(u + i, v + j)));
        if (!corners.every((q) => contains(ring, q))) continue;
        if (!free(p[0], p[1], 2.4)) continue;
        if (trunk(p[0], p[1], 2.2, ({ p: q }) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 2.2))
          continue;
        const d = t.pointAt(t.project(p[0], terrain.heightAt(...p), p[1]).s, 0);
        const off = Math.hypot(p[0] - d.x, p[1] - d.z);
        if (off < t.wallOffset + 4) continue;
        m.goto(p[0], p[1], true);
        const place: [number, number, number] = [p[0], terrain.heightAt(...p) + 0.05, p[1]];
        const way = a + (turn < 0.5 ? Math.PI : 0) + (slip - 0.5) * 0.05;
        const paint = PAINTS[Math.floor(look * PAINTS.length)];
        if (full < 0.05) van(m, place, way, 0xe9ebea);
        else car(m, place, way, paint, off > 32);
      }
  }
}

/** White lines and goals on the school and estate pitches. */
export function markPitches(m: Masonry, t: Track, town: Town, terrain: RealTerrain): void {
  for (const { kind, ring: o } of town.map.ground()) {
    if (kind !== 's') continue;
    const ring = ringOf(o);
    if (ring.length !== 4) continue;
    const mid: P2 = [0, 1].map((k) => ring.reduce((s, p) => s + p[k] / 4, 0)) as P2;
    const c = t.pointAt(t.project(mid[0], terrain.heightAt(...mid), mid[1]).s, 0);
    if (Math.hypot(mid[0] - c.x, mid[1] - c.z) > 170) continue;
    // (Not one that the race cuts across.)
    const raced = ring.some((p, i) =>
      [0, 0.25, 0.5, 0.75].some((f) => {
        const q = ring[(i + 1) % 4];
        const [x, z] = [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f];
        const o = t.pointAt(t.project(x, terrain.heightAt(x, z), z).s, 0);
        return Math.hypot(x - o.x, z - o.z) < t.wallOffset + 1;
      }),
    );
    if (raced) continue;
    const [ux, uz] = grain(ring);
    const hu = Math.max(...ring.map(([x, z]) => Math.abs((x - mid[0]) * ux + (z - mid[1]) * uz)));
    const hv = Math.max(...ring.map(([x, z]) => Math.abs((z - mid[1]) * ux - (x - mid[0]) * uz)));
    const [lu, lv] = [hu - 1.4, hv - 1.4];
    if (lv < 4) continue;
    m.goto(mid[0], mid[1], true);
    const at = (u: number, v: number, up = 0.1): number[] => {
      const [x, z] = [mid[0] + u * ux - v * uz, mid[1] + u * uz + v * ux];
      return [x, terrain.heightAt(x, z) + up, z];
    };
    const line = (a: P2, b: P2) => {
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const [du, dv] = [(-(b[1] - a[1]) / l) * 0.06, ((b[0] - a[0]) / l) * 0.06];
      const n = Math.ceil(l / 3);
      for (let k = 0; k < n; k++) {
        const [p, q] = [k / n, (k + 1) / n].map((f): P2 => [
          a[0] + (b[0] - a[0]) * f,
          a[1] + (b[1] - a[1]) * f,
        ]);
        m.face(
          [
            at(p[0] - du, p[1] - dv),
            at(p[0] + du, p[1] + dv),
            at(q[0] + du, q[1] + dv),
            at(q[0] - du, q[1] - dv),
          ],
          [
            [0, 0],
            [0.02, 0],
            [0.02, 0.1],
            [0, 0.1],
          ],
          'plaster',
          0xf2f2ec,
        );
      }
    };
    const box = (u0: number, u1: number, v: number) => {
      line([u0, -v], [u1, -v]);
      line([u1, -v], [u1, v]);
      line([u1, v], [u0, v]);
    };
    line([-lu, -lv], [lu, -lv]);
    line([lu, -lv], [lu, lv]);
    line([lu, lv], [-lu, lv]);
    line([-lu, lv], [-lu, -lv]);
    line([0, -lv], [0, lv]);
    const r = Math.min(3, lv * 0.45);
    for (let k = 0; k < 16; k++) {
      const [a, b] = [k, k + 1].map((q) => (q / 16) * Math.PI * 2);
      line([Math.cos(a) * r, Math.sin(a) * r], [Math.cos(b) * r, Math.sin(b) * r]);
    }
    for (const sd of [-1, 1]) {
      box(sd * lu, sd * (lu - Math.min(6, lu * 0.4)), Math.min(5.5, lv * 0.7));
      // A goal: two posts, a bar, and the frame of the net behind.
      const w = 1.5;
      const bar = (p: number[], q: number[], thick: number) =>
        beam(m, p, q, [thick, thick], 'plaster', 0xf4f4f0);
      const [front, back] = [sd * lu, sd * (lu + 0.9)];
      for (const v of [-w, w]) {
        bar(at(front, v, -0.1), at(front, v, 2), 0.09);
        bar(at(front, v, 2), at(back, v, 0), 0.05);
      }
      bar(at(front, -w, 2), at(front, w, 2), 0.09);
      bar(at(back, -w, 0.03), at(back, w, 0.03), 0.05);
    }
  }
}
