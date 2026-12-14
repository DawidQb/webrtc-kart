import { QUARRY, SILNICA } from './kielce';
import { buildRoadTerrain, smooth, type GridSpec, type Terrain } from './terrain';
import type { Track } from './track';

/**
 * Kielce's ground (visual only: karts drive on the track's own heights): the city on a gentle
 * plateau, Castle Hill rising in the west, the Silnica's shallow valley and channel crossing
 * Sienkiewicza Street, the Kadzielnia quarry sunk into the ground south-east of the centre,
 * and the Świętokrzyskie hills far round.
 */
export const TERRAIN: GridSpec = {
  minX: -655,
  minZ: -705,
  size: 1600,
  step: 8,
  grow: 1.3,
  maxStep: 64,
  inner: { minX: -264, maxX: 560, minZ: -112, maxZ: 304 },
};

/** The Szmaragdowe pond on the quarry floor, and Skałka Geologów (a rock pillar) beside it. */
export const POND = { cx: 412, cz: 214, r: 20, y: QUARRY.floorY + 0.4 };
export const SKALKA = { cx: 352, cz: 220, r: 9, top: QUARRY.rimY + 3 };

/**
 * The City Garden on Castle Hill's southern slope, inside the lap (a level lawn with a pond),
 * and Karczówka: a forested hill west of the city with the monastery on its top.
 */
export const GARDEN = { cx: -118, cz: 12, r: 34, y: 9, pond: 13 };
export const KARCZOWKA = { cx: -470, cz: 150, r: 85, h: 46 };

/** 1 on the quarry's rim line, < 1 inside (a superellipse). */
export function quarryE(x: number, z: number): number {
  const dx = Math.abs(x - QUARRY.cx) / QUARRY.rx;
  const dz = Math.abs(z - QUARRY.cz) / QUARRY.rz;
  return Math.pow(dx ** 4 + dz ** 4, 0.25);
}

/** How strongly (0..1) the Silnica's valley shapes the ground at (x, z). */
function silnica(x: number, z: number, width: number): number {
  // North–south, from the town's northern edge down to just short of the quarry.
  return (
    Math.exp(-(((x - SILNICA.x) / width) ** 2)) * (1 - smooth(60, 100, z)) * smooth(-330, -230, z)
  );
}

/** Cheap smooth value noise in [-1, 1]. */
function noise(x: number, z: number): number {
  return (
    Math.sin(x * 0.019 + Math.sin(z * 0.011) * 2) * 0.5 +
    Math.sin(z * 0.015 - x * 0.006 + 0.7) * 0.35 +
    Math.sin((x - z) * 0.041) * 0.15
  );
}

/** The land without the road. */
export function landHeight(x: number, z: number): number {
  // The plateau, Castle Hill, and the hills far round.
  let h = 5 + noise(x, z) * 0.8;
  h += 10 * Math.exp(-((x + 165) ** 2 + (z + 62) ** 2) / (2 * 75 ** 2));
  const r = Math.hypot(x - 145, z - 95);
  h += smooth(480, 820, r) * (38 + noise(x * 0.5, z * 0.5) * 22);
  // Karczówka.
  h +=
    KARCZOWKA.h * Math.exp(-((x - KARCZOWKA.cx) ** 2 + (z - KARCZOWKA.cz) ** 2) / KARCZOWKA.r ** 2);
  // The City Garden: a level lawn, the pond sunk into it.
  const dg = Math.hypot(x - GARDEN.cx, z - GARDEN.cz);
  if (dg < GARDEN.r + 16) {
    h += (GARDEN.y - h) * smooth(GARDEN.r + 16, GARDEN.r, dg);
    h -= 1.2 * smooth(GARDEN.pond + 3, GARDEN.pond - 3, dg);
  }
  // The Silnica: a shallow valley with a channel in its floor.
  h -= 4.5 * silnica(x, z, 34);
  if (Math.abs(x - SILNICA.x) < 7 && z < 80 && z > -300) h = Math.min(h, SILNICA.y - 0.8);
  // Kadzielnia: steep walls down to the quarry floor, a low rim round it.
  const e = quarryE(x, z);
  if (e < 1.1) {
    // Near-vertical walls (the cliffs stand on this step), a gentler lip above.
    const wall = smooth(0.935, 0.975, e);
    h = QUARRY.floorY + (Math.max(h, QUARRY.rimY) - QUARRY.floorY) * wall;
    // The pond, sunk into the floor, and Skałka Geologów standing out of it.
    const dp = Math.hypot(x - POND.cx, z - POND.cz);
    if (dp < POND.r + 4) h = Math.min(h, POND.y - 1.2 * smooth(POND.r + 4, POND.r - 4, dp));
    const ds = Math.hypot(x - SKALKA.cx, z - SKALKA.cz);
    h = Math.max(
      h,
      QUARRY.floorY + (SKALKA.top - QUARRY.floorY) * smooth(SKALKA.r - 1, SKALKA.r - 5, ds),
    );
  }
  return h;
}

/** The ground round the lap. The bridge leaves the river channel open under the road. */
export function buildTerrain(t: Track): Terrain {
  return buildRoadTerrain(t, TERRAIN, landHeight, { keep: (i) => onBridge(t, i) });
}

/** Is lap sample i on the Silnica bridge? */
export function onBridge(t: Track, i: number): boolean {
  return Math.abs(t.px[i] - SILNICA.x) < 9 && t.pz[i] < 80;
}
