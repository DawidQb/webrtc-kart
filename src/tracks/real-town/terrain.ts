import { buildRoadTerrain, type Terrain } from '../terrain';
import type { Track } from '../track';
import type { Grid } from './map';
import type { Town } from './spec';

function sample(g: Grid, x: number, z: number): number {
  const u = Math.min(g.nx - 1.001, Math.max(0, (x - g.x) / g.step));
  const v = Math.min(g.nz - 1.001, Math.max(0, (z - g.z) / g.step));
  const i = Math.floor(u);
  const j = Math.floor(v);
  const a = u - i;
  const b = v - j;
  const k = j * g.nx + i;
  return (
    (g.h[k] * (1 - a) + g.h[k + 1] * a) * (1 - b) +
    (g.h[k + g.nx] * (1 - a) + g.h[k + g.nx + 1] * a) * b
  );
}

export interface RealTerrain extends Terrain {
  /** The land as surveyed, without the road. */
  land(x: number, z: number): number;
}

export function onBridge(t: Track, town: Town, i: number): boolean {
  const f = t.sAt(i) / t.length;
  return Object.values(town.bridges).some((b) => f > b.from && f < b.to);
}

const cache = new WeakMap<Track, RealTerrain>();

/** The real land (river beds included), shaped to meet the road. */
export function buildTerrain(t: Track, town: Town): RealTerrain {
  const cached = cache.get(t);
  if (cached) return cached;
  const { core, outer } = town.map.terrain();
  const x1 = core.x + (core.nx - 1) * core.step;
  const z1 = core.z + (core.nz - 1) * core.step;
  const land = (x: number, z: number) => {
    // Distance inside the fine grid: fade over the last 60 m.
    const inside = Math.min(x - core.x, x1 - x, z - core.z, z1 - z) / 60;
    if (inside <= 0) return sample(outer, x, z);
    const h = sample(core, x, z);
    return inside >= 1 ? h : h * inside + sample(outer, x, z) * (1 - inside);
  };
  const base = buildRoadTerrain(t, town.grid, land, {
    keep: (i) => onBridge(t, town, i),
    flat: 5,
    blend: 24,
    reach: 40,
  });
  const terrain = { ...base, land };
  cache.set(t, terrain);
  return terrain;
}
