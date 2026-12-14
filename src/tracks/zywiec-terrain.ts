import { buildRoadTerrain, smooth, type GridSpec, type Terrain as BaseTerrain } from './terrain';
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

/** The ground's extent (see GridSpec). */
export const TERRAIN: GridSpec = {
  minX: -660,
  minZ: -760,
  size: 1400,
  step: 8,
  grow: 1.3,
  maxStep: 64,
  inner: { minX: -184, maxX: 264, minZ: -320, maxZ: 240 },
};

/** 1 on the lake's shore line, < 1 inside. */
export function lakeE(x: number, z: number): number {
  const dx = Math.abs(x - LAKE.cx) / LAKE.rx;
  const dz = Math.abs(z - LAKE.cz) / LAKE.rz;
  return Math.pow(dx ** 4 + dz ** 4, 0.25);
}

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

export interface Terrain extends BaseTerrain {
  /** Is lap sample i on the dam? */
  isDam(i: number): boolean;
}

export function buildTerrain(t: Track): Terrain {
  const damFrom = ZYWIEC_DAM.from * t.length;
  const damTo = ZYWIEC_DAM.to * t.length;
  const isDam = (i: number) => {
    const s = t.sAt(i);
    return s >= damFrom && s <= damTo;
  };
  // Along the dam the lake and the valley come right up to the dam's walls.
  return { ...buildRoadTerrain(t, TERRAIN, landHeight, { keep: isDam }), isDam };
}

export { DAM_Y, LAKE_Y };
