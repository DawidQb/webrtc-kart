import * as THREE from 'three';
import type { Track } from './track';

/**
 * Ground shaped round a road, for tracks with their own landscape (visual only: karts drive
 * on the track's own heights). Far from the road the ground is the track's land; near it the
 * ground follows the road, just below it, and blends out into the land.
 */

/**
 * The ground's extent. The grid is fine (`step`) over the area round the track (`inner`) and
 * coarser further out, its cells growing by `grow` up to `maxStep`: distant hills need few
 * triangles, and software renderers (and slow GPUs) draw the whole ground every frame.
 */
export interface GridSpec {
  minX: number;
  minZ: number;
  size: number;
  step: number;
  grow: number;
  maxStep: number;
  inner: { minX: number; maxX: number; minZ: number; maxZ: number };
}

/** Grid lines along one axis: `step` apart in [lo, hi], growing apart outside it to [min, max]. */
export function gridAxis(
  spec: GridSpec,
  min: number,
  max: number,
  lo: number,
  hi: number,
): Float32Array {
  const { step, grow, maxStep } = spec;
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

export const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export interface Terrain {
  /** Grid lines along x and z. */
  readonly xs: Float32Array;
  readonly zs: Float32Array;
  /** xs.length × zs.length heights, row-major in z then x. */
  readonly heights: Float32Array;
  /** Ground height at (x, z), exactly as the mesh's triangles have it. */
  heightAt(x: number, z: number): number;
}

export interface RoadTerrainOptions {
  /** Lap samples where the land is left as it is right up to the road (e.g. a dam). */
  keep?: (i: number) => boolean;
  /** Ground stays at road level this far beyond the barrier, then blends to the land by `blend`. */
  flat?: number;
  blend?: number;
  /** How far from the road centre the road still shapes the ground. */
  reach?: number;
}

export function buildRoadTerrain(
  t: Track,
  spec: GridSpec,
  land: (x: number, z: number) => number,
  { keep, flat = 4, blend = 22, reach = 40 }: RoadTerrainOptions = {},
): Terrain {
  const { minX, minZ, size, inner } = spec;
  const xs = gridAxis(spec, minX, minX + size, inner.minX, inner.maxX);
  const zs = gridAxis(spec, minZ, minZ + size, inner.minZ, inner.maxZ);
  const n = xs.length;
  const nz = zs.length;
  const dist = new Float32Array(n * nz).fill(Infinity);
  const roadY = new Float32Array(n * nz);
  const kept = new Uint8Array(n * nz);
  // Stamp every centre-line sample onto the vertices around it.
  for (let i = 0; i < t.n; i++) {
    const b0 = cellOf(xs, t.px[i] - reach);
    const b1 = cellOf(xs, t.px[i] + reach) + 1;
    const a0 = cellOf(zs, t.pz[i] - reach);
    const a1 = cellOf(zs, t.pz[i] + reach) + 1;
    const k = keep?.(i) ? 1 : 0;
    for (let a = a0; a <= a1; a++) {
      for (let b = b0; b <= b1; b++) {
        const v = a * n + b;
        const d = Math.hypot(xs[b] - t.px[i], zs[a] - t.pz[i]);
        if (d < dist[v]) {
          dist[v] = d;
          roadY[v] = t.py[i];
          kept[v] = k;
        }
      }
    }
  }
  const wall = t.wallOffset;
  const heights = new Float32Array(n * nz);
  for (let a = 0; a < nz; a++) {
    for (let b = 0; b < n; b++) {
      const v = a * n + b;
      const ground = land(xs[b], zs[a]);
      const d = dist[v];
      if (d === Infinity) {
        heights[v] = ground;
        continue;
      }
      const under = roadY[v] - 0.35;
      let h = kept[v] ? ground : under + (ground - under) * smooth(wall + flat, wall + blend, d);
      // Never above the road inside the corridor (and a little beyond it).
      if (d < wall + flat) h = Math.min(h, under);
      heights[v] = h;
    }
  }
  return {
    xs,
    zs,
    heights,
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

/**
 * The ground as one flat-shaded mesh, coloured per vertex by `paint` (which sets `out`), with
 * a little brightness jitter so slopes are not flat colour.
 */
export function terrainMesh(
  terrain: Terrain,
  paint: (x: number, y: number, z: number, out: THREE.Color) => void,
): THREE.Mesh {
  const { xs, zs, heights } = terrain;
  const n = xs.length;
  const nz = zs.length;
  const pos = new Float32Array(n * nz * 3);
  const col = new Float32Array(n * nz * 3);
  const c = new THREE.Color();
  for (let a = 0; a < nz; a++) {
    for (let b = 0; b < n; b++) {
      const v = a * n + b;
      const y = heights[v];
      pos.set([xs[b], y, zs[a]], v * 3);
      paint(xs[b], y, zs[a], c);
      const j = (Math.sin(v * 12.9898) * 43758.5453) % 1;
      c.offsetHSL(0, 0, j * 0.03);
      col.set([c.r, c.g, c.b], v * 3);
    }
  }
  const idx: number[] = [];
  for (let a = 0; a < nz - 1; a++) {
    for (let b = 0; b < n - 1; b++) {
      const v00 = a * n + b;
      const v10 = v00 + 1;
      const v01 = v00 + n;
      const v11 = v01 + 1;
      // Split along v10–v01 (as Terrain.heightAt assumes); faces point up.
      idx.push(v00, v01, v10, v10, v01, v11);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true }),
  );
  mesh.name = 'ground';
  mesh.receiveShadow = true;
  return mesh;
}
