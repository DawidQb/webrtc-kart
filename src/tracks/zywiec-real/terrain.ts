import { buildRoadTerrain, type GridSpec, type Terrain } from '../terrain';
import type { Track } from '../track';
import { loadTerrain, PLACES, type Grid } from './data';

/** The ground's extent: 10 m cells along the lap, coarser out to about 2.5 km. */
export const TERRAIN: GridSpec = {
  minX: -2600,
  minZ: -2300,
  size: 6000,
  step: 10,
  grow: 1.18,
  maxStep: 90,
  inner: { minX: -400, maxX: 1060, minZ: -260, maxZ: 1760 },
};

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

/** Lap ranges (fractions) of the two river bridges: the road leaves the ground there. */
export const BRIDGES = {
  sporyski: { from: PLACES.bridgeFrom, to: PLACES.bridgeTo },
  footbridge: { from: PLACES.footFrom, to: PLACES.footTo },
} as const;

export function onBridge(t: Track, i: number): boolean {
  const f = t.sAt(i) / t.length;
  return Object.values(BRIDGES).some((b) => f > b.from && f < b.to);
}

let cached: { track: Track; terrain: RealTerrain } | null = null;

/** The real land (river beds included), shaped to meet the road. */
export function buildTerrain(t: Track): RealTerrain {
  if (cached?.track === t) return cached.terrain;
  const { core, outer } = loadTerrain();
  const x1 = core.x + (core.nx - 1) * core.step;
  const z1 = core.z + (core.nz - 1) * core.step;
  const land = (x: number, z: number) => {
    // Distance inside the fine grid: fade over the last 60 m.
    const inside = Math.min(x - core.x, x1 - x, z - core.z, z1 - z) / 60;
    if (inside <= 0) return sample(outer, x, z);
    const h = sample(core, x, z);
    return inside >= 1 ? h : h * inside + sample(outer, x, z) * (1 - inside);
  };
  const base = buildRoadTerrain(t, TERRAIN, land, {
    keep: (i) => onBridge(t, i),
    flat: 5,
    blend: 24,
    reach: 40,
  });
  const terrain = { ...base, land };
  cached = { track: t, terrain };
  return terrain;
}
