import * as THREE from 'three';
import { Kit } from '../kit';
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
