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

export const TERRAIN = { minX: -660, minZ: -760, size: 1400, step: 8 };
const N = TERRAIN.size / TERRAIN.step; // quads per side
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
  /** (N + 1)² heights, row-major in z then x. */
  readonly heights: Float32Array;
  readonly n: number;
  /** Ground height at (x, z), exactly as the mesh's triangles have it. */
  heightAt(x: number, z: number): number;
  /** Is lap sample i on the dam? */
  isDam(i: number): boolean;
}

export function buildTerrain(t: Track): Terrain {
  const n = N + 1;
  const { minX, minZ, step } = TERRAIN;
  const dist = new Float32Array(n * n).fill(Infinity);
  const roadY = new Float32Array(n * n);
  const dam = new Uint8Array(n * n);
  const damFrom = ZYWIEC_DAM.from * t.length;
  const damTo = ZYWIEC_DAM.to * t.length;
  const isDam = (i: number) => {
    const s = t.sAt(i);
    return s >= damFrom && s <= damTo;
  };
  // Stamp every centre-line sample onto the vertices around it.
  const reach = Math.ceil(REACH / step);
  for (let i = 0; i < t.n; i++) {
    const gx = Math.round((t.px[i] - minX) / step);
    const gz = Math.round((t.pz[i] - minZ) / step);
    for (let a = gz - reach; a <= gz + reach; a++) {
      if (a < 0 || a >= n) continue;
      for (let b = gx - reach; b <= gx + reach; b++) {
        if (b < 0 || b >= n) continue;
        const v = a * n + b;
        const d = Math.hypot(minX + b * step - t.px[i], minZ + a * step - t.pz[i]);
        if (d < dist[v]) {
          dist[v] = d;
          roadY[v] = t.py[i];
          dam[v] = isDam(i) ? 1 : 0;
        }
      }
    }
  }
  const wall = t.wallOffset;
  const heights = new Float32Array(n * n);
  for (let a = 0; a < n; a++) {
    for (let b = 0; b < n; b++) {
      const v = a * n + b;
      const land = landHeight(minX + b * step, minZ + a * step);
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
    heights,
    n,
    isDam,
    heightAt(x, z) {
      const fx = (x - minX) / step;
      const fz = (z - minZ) / step;
      const b = Math.min(N - 1, Math.max(0, Math.floor(fx)));
      const a = Math.min(N - 1, Math.max(0, Math.floor(fz)));
      const u = fx - b;
      const w = fz - a;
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
