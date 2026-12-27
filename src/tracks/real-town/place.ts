import * as THREE from 'three';
import { Kit } from '../kit';
import type { TownMap } from './map';
import type { LayerName, Masonry } from './masonry';
import type { RealTerrain } from './terrain';

/** Helpers for putting buildings modelled by hand into a real town. */

type P2 = [x: number, z: number];

/** The turn that makes a model's front (-z) face (dx, dz). */
export const facing = (dx: number, dz: number) => Math.atan2(-dx, -dz);

/** Stand a Kit model on the ground at (x, z). */
export function standKit(
  m: Masonry,
  terrain: RealTerrain,
  build: (k: Kit) => void,
  surface: (hex: number) => LayerName,
  [x, z]: P2,
  turn: number,
  scale: [number, number, number] = [1, 1, 1],
  sink = 0.2,
): void {
  const k = new Kit();
  build(k);
  const r = 9;
  const y = Math.min(
    ...[-r, 0, r].flatMap((a) => [-r, 0, r].map((b) => terrain.heightAt(x + a, z + b))),
  );
  m.goto(x, z);
  m.kit(
    k,
    new THREE.Matrix4().compose(
      new THREE.Vector3(x, y - sink, z),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turn),
      new THREE.Vector3(...scale),
    ),
    surface,
  );
}

const area2 = (ring: P2[]) =>
  ring.reduce((s, [x, z], i) => {
    const [u, w] = ring[(i + 1) % ring.length];
    return s + x * w - u * z;
  }, 0);

/**
 * Walls round an outline from y0 up to y1. `tile` is the size of one repeat of the surface
 * (m); with `fit`, long walls take a whole number of them. `lean` pushes the top outwards
 * (from the outline's middle).
 */
export function walls(
  m: Masonry,
  outline: P2[],
  [y0, y1]: [number, number],
  layer: LayerName,
  hex: number,
  tile: [number, number],
  o: { fit?: boolean; lean?: number } = {},
): void {
  const ring = area2(outline) > 0 ? [...outline].reverse() : outline;
  const cx = ring.reduce((s, p) => s + p[0], 0) / ring.length;
  const cz = ring.reduce((s, p) => s + p[1], 0) / ring.length;
  const top = ring.map(([x, z]) => {
    const l = Math.hypot(x - cx, z - cz) || 1;
    const k = 1 + (o.lean ?? 0) / l;
    return [cx + (x - cx) * k, cz + (z - cz) * k];
  });
  let run = 0;
  const v = (y1 - y0) / tile[1];
  ring.forEach((p, i) => {
    const j = (i + 1) % ring.length;
    const q = ring[j];
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (l < 0.05) return;
    const n = o.fit ? Math.max(1, Math.round(l / tile[0])) : l / tile[0];
    const u = o.fit ? 0 : run;
    run += n;
    m.face(
      [
        [p[0], y0, p[1]],
        [q[0], y0, q[1]],
        [top[j][0], y1, top[j][1]],
        [top[i][0], y1, top[i][1]],
      ],
      [
        [u, 0],
        [u + n, 0],
        [u + n, v],
        [u, v],
      ],
      layer,
      hex,
    );
  });
}

/** A flat roof (or terrace) over an outline. */
export function deck(m: Masonry, ring: P2[], y: number, layer: LayerName, hex: number): void {
  m.cap(
    ring,
    () => y,
    (x, z) => [x / 5, z / 5],
    layer,
    hex,
  );
}

/** The corners of a w × d rectangle round (x, z), its long side turned by `a`. */
export function plan([x, z]: P2, w: number, d: number, a: number): P2[] {
  const [c, s] = [Math.cos(a), Math.sin(a)];
  return (
    [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ] as P2[]
  ).map(([i, j]) => [x + (i * w * c) / 2 - (j * d * s) / 2, z + (i * w * s) / 2 + (j * d * c) / 2]);
}

/** A hip roof over a w × d rectangle (w ≥ d), eaves at y, overhanging by `over`. */
export function hip(
  m: Masonry,
  at: P2,
  w: number,
  d: number,
  a: number,
  y: number,
  h: number,
  hex: number,
  over = 0.5,
): void {
  const p = plan(at, w + 2 * over, d + 2 * over, a);
  const [e, f] = plan(at, Math.max(0.2, w - d), 0.02, a);
  const slope = Math.hypot(d / 2 + over, h);
  const face = (r: number[][], len: number) =>
    m.face(
      r,
      r.map((_, i) =>
        r.length === 3
          ? [
              [0, 0],
              [len / 2.6, 0],
              [len / 5.2, slope / 2.6],
            ][i]
          : [
              [0, 0],
              [len / 2.6, 0],
              [(len - d / 2) / 2.6, slope / 2.6],
              [d / 5.2, slope / 2.6],
            ][i],
      ),
      'tiles',
      hex,
    );
  const lo = (q: P2) => [q[0], y, q[1]];
  const hi = (q: P2) => [q[0], y + h, q[1]];
  face([lo(p[1]), lo(p[0]), hi(e), hi(f)], w);
  face([lo(p[3]), lo(p[2]), hi(f), hi(e)], w);
  face([lo(p[2]), lo(p[1]), hi(f)], d);
  face([lo(p[0]), lo(p[3]), hi(e)], d);
}

/** Things sorted into squares of the map by the box around them: is any near (x, z) such? */
export function squares<T extends { box: [x0: number, x1: number, z0: number, z1: number] }>(
  things: T[],
): (x: number, z: number, r: number, such: (thing: T) => boolean) => boolean {
  const SIZE = 24;
  const at = (v: number) => Math.floor(v / SIZE);
  const map = new Map<number, T[]>();
  const each = ([x0, x1, z0, z1]: T['box'], visit: (key: number) => boolean) => {
    for (let i = at(x0); i <= at(x1); i++)
      for (let j = at(z0); j <= at(z1); j++) if (visit(i * 100_003 + j)) return true;
    return false;
  };
  for (const thing of things)
    each(thing.box, (key) => {
      const list = map.get(key);
      if (list) list.push(thing);
      else map.set(key, [thing]);
      return false;
    });
  return (x, z, r, such) =>
    each([x - r, x + r, z - r, z + r], (key) => map.get(key)?.some(such) ?? false);
}

/** The box around a ring, for `squares`. */
export function bounds(ring: P2[]): [x0: number, x1: number, z0: number, z1: number] {
  const [xs, zs] = [0, 1].map((k) => ring.map((p) => p[k]));
  return [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
}

/** True where no building of the map stands within r of (x, z). */
export type FreeGround = (x: number, z: number, r: number) => boolean;
export function freeGround(map: TownMap): FreeGround {
  const collect = () =>
    squares(
      map
        .buildings()
        .filter((b) => b.dist < 60)
        .map((b) => {
          const ring = Array.from({ length: b.ring.length / 2 }, (_, i): P2 => [
            b.ring[i * 2],
            b.ring[i * 2 + 1],
          ]);
          return { ring, box: bounds(ring) };
        }),
    );
  let near: ReturnType<typeof collect> | null = null;
  return (x, z, r) => {
    near ??= collect();
    return !near(x, z, r, (b) => {
      const [x0, x1, z0, z1] = b.box;
      if (x < x0 - r || x > x1 + r || z < z0 - r || z > z1 + r) return false;
      let inside = false;
      for (let i = 0, j = b.ring.length - 1; i < b.ring.length; j = i++) {
        const [p, q] = [b.ring[i], b.ring[j]];
        if (p[1] > z !== q[1] > z && x < ((q[0] - p[0]) * (z - p[1])) / (q[1] - p[1]) + p[0])
          inside = !inside;
        const [dx, dz] = [q[0] - p[0], q[1] - p[1]];
        const k = Math.max(
          0,
          Math.min(1, ((x - p[0]) * dx + (z - p[1]) * dz) / (dx * dx + dz * dz || 1)),
        );
        if (Math.hypot(p[0] + dx * k - x, p[1] + dz * k - z) < r) return true;
      }
      return inside;
    });
  };
}

/** A surface of revolution round (x, z): a profile of radius and height above y, from below. */
export function revolve(
  m: Masonry,
  [x, z]: P2,
  y: number,
  profile: [r: number, h: number][],
  sides: number,
  layer: LayerName,
  hex: number,
  tile: number | [number, number] = 4,
): void {
  const n = m.fine ? sides * 2 : sides;
  const [tu, tv] = Array.isArray(tile) ? tile : [tile, tile];
  const at = (r: number, h: number, i: number) => {
    const a = (i / n) * Math.PI * 2;
    return [x + Math.cos(a) * r, y + h, z + Math.sin(a) * r];
  };
  let v = 0;
  for (let k = 0; k + 1 < profile.length; k++) {
    const [[r0, h0], [r1, h1]] = [profile[k], profile[k + 1]];
    const w = (Math.max(r0, r1) * Math.PI * 2) / n / tu;
    const v1 = v + Math.hypot(r1 - r0, h1 - h0) / tv;
    for (let i = 0; i < n; i++)
      m.face(
        [at(r0, h0, i + 1), at(r0, h0, i), at(r1, h1, i), at(r1, h1, i + 1)],
        [
          [(i + 1) * w, v],
          [i * w, v],
          [i * w, v1],
          [(i + 1) * w, v1],
        ],
        layer,
        hex,
      );
    v = v1;
  }
}

/** A gable roof over a w × d rectangle, its ridge along w, with the two gable walls. */
export function gable(
  m: Masonry,
  at: P2,
  w: number,
  d: number,
  a: number,
  y: number,
  h: number,
  roof: number,
  [layer, hex]: [LayerName, number],
  over = 0.4,
): void {
  const p = plan(at, w + 2 * over, d + 2 * over, a);
  const ridge = plan(at, w + 2 * over, 0.001, a);
  const drop = (over * h) / (d / 2);
  const slope = Math.hypot(d / 2 + over, h + drop) / 2.6;
  const lo = (q: P2) => [q[0], y - drop, q[1]];
  const hi = (q: P2) => [q[0], y + h, q[1]];
  const uv = [
    [0, 0],
    [w / 2.6, 0],
    [w / 2.6, slope],
    [0, slope],
  ];
  m.face([lo(p[1]), lo(p[0]), hi(ridge[0]), hi(ridge[1])], uv, 'tiles', roof);
  m.face([lo(p[3]), lo(p[2]), hi(ridge[1]), hi(ridge[0])], uv, 'tiles', roof);
  const q = plan(at, w, d, a);
  const top = plan(at, w, 0.001, a);
  const end = [
    [0, 0],
    [d / 5, 0],
    [d / 10, h / 5],
  ];
  const g = (c: P2, up = 0) => [c[0], y + up, c[1]];
  m.face([g(q[2]), g(q[1]), g(top[1], h)], end, layer, hex);
  m.face([g(q[0]), g(q[3]), g(top[0], h)], end, layer, hex);
}
