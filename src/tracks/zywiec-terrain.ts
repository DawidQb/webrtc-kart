import type { Track } from './track';
import { DAM_Y, LAKE_Y, ZYWIEC_DAM } from './zywiec';

/**
 * The Żywiec Basin as a height field (visual only: karts drive on the track's own heights).
 * The valley floor holds the town, the lake fills a basin north of it, held by the dam; below
 * the dam the ground drops into the river valley, and hills rise all round.
 *
 * Near the road the ground follows the road (just below it), except along the dam, where the
 * lake and the valley come right up to the dam's walls.
 */

/** Lake outline: a superellipse (|dx/rx|^4 + |dz/rz|^4 = 1). */
export const LAKE = { cx: 50, cz: -160, rx: 110, rz: 72 };
/** Bottom of the river valley below the dam. */
export const VALLEY_Y = -8;

/**
 * The ground's extent. The grid is fine (`step`) over the area round the track (`inner`) and
 * coarser further out, its cells growing by `grow` up to `maxStep`: distant hills need few
 * triangles, and software renderers (and slow GPUs) draw the whole basin every frame.
 */
export const TERRAIN = {
  minX: -660,
  minZ: -760,
  size: 1400,
  step: 8,
  grow: 1.3,
  maxStep: 64,
  inner: { minX: -184, maxX: 264, minZ: -320, maxZ: 240 },
};

/** Grid lines along one axis: `step` apart in [lo, hi], growing apart outside it to [min, max]. */
export function gridAxis(min: number, max: number, lo: number, hi: number): Float32Array {
  const { step, grow, maxStep } = TERRAIN;
  const mid: number[] = [];
  for (let v = lo; v <= hi + 1e-6; v += step) mid.push(v);
  const out = (from: number, to: number, dir: number) => {
    const res: number[] = [];
    let v = from;
    let s = step;
    while (dir * (to - v) > 1e-6) {
      s = Math.min(maxStep, s * grow);
      // Never leave a sliver of a cell at the edge.
      v = dir * (to - (v + dir * s)) < s * 0.5 ? to : v + dir * s;
      res.push(v);
    }
    return res;
  };
  const hiEnd = mid[mid.length - 1];
  return Float32Array.from([...out(lo, min, -1).reverse(), ...mid, ...out(hiEnd, max, 1)]);
}

/** Index of the cell (between lines i and i + 1) holding v, clamped to the grid. */
function cellOf(lines: Float32Array, v: number): number {
  let lo = 0;
  let hi = lines.length - 2;
  while (lo < hi) {
    const m = (lo + hi + 1) >> 1;
    if (lines[m] <= v) lo = m;
    else hi = m - 1;
  }
  return lo;
}
/** Ground stays at road level this far from the centre line, then blends to the land. */
const FLAT = 4;
const BLEND = 22;
/** How far from the road the road still shapes the ground. */
const REACH = 40;

/** 1 on the lake's shore line, < 1 inside. */
export function lakeE(x: number, z: number): number {
  const dx = Math.abs(x - LAKE.cx) / LAKE.rx;
  const dz = Math.abs(z - LAKE.cz) / LAKE.rz;
  return Math.pow(dx ** 4 + dz ** 4, 0.25);
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Cheap smooth value noise in [-1, 1]. */
function noise(x: number, z: number): number {
  return (
    Math.sin(x * 0.021 + Math.sin(z * 0.013) * 2) * 0.5 +
    Math.sin(z * 0.017 - x * 0.007 + 1.3) * 0.35 +
    Math.sin((x + z) * 0.043) * 0.15
  );
}

/** The land without the road: valley floor, lake basin, river valley, hills. */
export function landHeight(x: number, z: number): number {
  const r = Math.hypot(x - 40, z + 90);
  // Rolling valley floor, rising into hills and then the first mountain slopes.
  let h = 0.6 + noise(x, z) * 1.2 * smooth(60, 220, r);
  h += smooth(260, 560, r) * (45 + noise(x * 0.6, z * 0.6) * 25);
  // The lake basin, with a low rim so the shore stands above the water.
  const e = lakeE(x, z);
  if (e < 1) return LAKE_Y - 1 - 5 * (1 - e);
  h = Math.max(h, LAKE_Y + 0.5 - (e - 1) * 10);
  // Below the dam the ground drops into the river valley, closed by mountains further north.
  const across = Math.abs(x - 60);
  const valley =
    smooth(-232, -239, z) * (1 - smooth(-430, -600, z)) * (1 - smooth(70, 150, across));
  return h * (1 - valley) + VALLEY_Y * valley;
}

export interface Terrain {
  /** Grid lines along x and z. */
  readonly xs: Float32Array;
  readonly zs: Float32Array;
  /** xs.length × zs.length heights, row-major in z then x. */
  readonly heights: Float32Array;
  /** Ground height at (x, z), exactly as the mesh's triangles have it. */
  heightAt(x: number, z: number): number;
  /** Is lap sample i on the dam? */
  isDam(i: number): boolean;
}

export function buildTerrain(t: Track): Terrain {
  const { minX, minZ, size, inner } = TERRAIN;
  const xs = gridAxis(minX, minX + size, inner.minX, inner.maxX);
  const zs = gridAxis(minZ, minZ + size, inner.minZ, inner.maxZ);
  const n = xs.length;
  const nz = zs.length;
  const dist = new Float32Array(n * nz).fill(Infinity);
  const roadY = new Float32Array(n * nz);
  const dam = new Uint8Array(n * nz);
  const damFrom = ZYWIEC_DAM.from * t.length;
  const damTo = ZYWIEC_DAM.to * t.length;
  const isDam = (i: number) => {
    const s = t.sAt(i);
    return s >= damFrom && s <= damTo;
  };
  // Stamp every centre-line sample onto the vertices around it.
  for (let i = 0; i < t.n; i++) {
    const b0 = cellOf(xs, t.px[i] - REACH);
    const b1 = cellOf(xs, t.px[i] + REACH) + 1;
    const a0 = cellOf(zs, t.pz[i] - REACH);
    const a1 = cellOf(zs, t.pz[i] + REACH) + 1;
    for (let a = a0; a <= a1; a++) {
      for (let b = b0; b <= b1; b++) {
        const v = a * n + b;
        const d = Math.hypot(xs[b] - t.px[i], zs[a] - t.pz[i]);
        if (d < dist[v]) {
          dist[v] = d;
          roadY[v] = t.py[i];
          dam[v] = isDam(i) ? 1 : 0;
        }
      }
    }
  }
  const wall = t.wallOffset;
  const heights = new Float32Array(n * nz);
  for (let a = 0; a < nz; a++) {
    for (let b = 0; b < n; b++) {
      const v = a * n + b;
      const land = landHeight(xs[b], zs[a]);
      const d = dist[v];
      if (d === Infinity) {
        heights[v] = land;
        continue;
      }
      const under = roadY[v] - 0.35;
      let h = dam[v] ? land : under + (land - under) * smooth(wall + FLAT, wall + BLEND, d);
      // Never above the road inside the corridor (and a little beyond it).
      if (d < wall + FLAT) h = Math.min(h, under);
      heights[v] = h;
    }
  }
  return {
    xs,
    zs,
    heights,
    isDam,
    heightAt(x, z) {
      const b = cellOf(xs, x);
      const a = cellOf(zs, z);
      // Position in the cell, 0..1 (cells are rectangles, so this is exact).
      const u = (x - xs[b]) / (xs[b + 1] - xs[b]);
      const w = (z - zs[a]) / (zs[a + 1] - zs[a]);
      const h00 = heights[a * n + b];
      const h10 = heights[a * n + b + 1];
      const h01 = heights[(a + 1) * n + b];
      const h11 = heights[(a + 1) * n + b + 1];
      // Two triangles per quad, split along (b+1, a)–(b, a+1), as in the mesh.
      return u + w <= 1
        ? h00 + (h10 - h00) * u + (h01 - h00) * w
        : h11 + (h01 - h11) * (1 - u) + (h10 - h11) * (1 - w);
    },
  };
}

export { DAM_Y, LAKE_Y };
