import type { Net } from './masonry';
import { CODE } from './materials';
import { ovals, type P3 } from './people';

/** Tools for sculptures of round bodies. */

export type At = (p: P3) => number[];
export type Shape = (rings: P3[][], hex?: number | Tint, gloss?: number) => void;
/** The colour of a point of a ring. */
export type Tint = (ring: number, point: number) => number;

/** Puts points (to the left, up, forwards) of something at (x, y, z) that looks along `yaw`. */
export const frame = (x: number, y: number, z: number, yaw: number, size = 1): At => {
  const [s, c] = [Math.sin(yaw) * size, Math.cos(yaw) * size];
  return ([u, h, f]) => [x + u * c + f * s, y + h * size, z + f * c - u * s];
};

export const shapes =
  (net: Net, at: At, tint: number, shine: number): Shape =>
  (rings, hex = tint, gloss = shine) =>
    net(
      rings.map((q) => q.map(at)),
      typeof hex === 'number' ? () => hex : hex,
      { code: CODE.cloth, gloss, bold: true },
    );

/** A round body from its lowest ring up. */
export const turned = (rows: [r: number, h: number][], n: number) =>
  ovals(
    rows.map(([r, h]) => [h, r, r, -r]),
    n,
  );

/** Rows between the given ones, so that a body has no edges. */
export function smooth(rows: number[][], n: number): number[][] {
  const row = (i: number) => rows[Math.max(0, Math.min(rows.length - 1, i))];
  return Array.from({ length: (rows.length - 1) * n + 1 }, (_, k) => {
    const [i, t] = [Math.floor(k / n), (k % n) / n];
    const [a, b, c, d] = [row(i - 1), row(i), row(i + 1), row(i + 2)];
    return b.map((v, j) => {
      const [p, q] = [(c[j] - a[j]) / 2, (d[j] - v) / 2];
      const [t2, t3] = [t * t, t * t * t];
      return (
        v * (2 * t3 - 3 * t2 + 1) + p * (t3 - 2 * t2 + t) + c[j] * (3 * t2 - 2 * t3) + q * (t3 - t2)
      );
    });
  });
}
