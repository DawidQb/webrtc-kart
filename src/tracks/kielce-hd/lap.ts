import { MAP, type PlaceName } from '../kielce-real/data';
import type { Building } from '../real-town/map';
import type { P2 } from '../real-town/roof';
import type { Stretch, Town } from '../real-town/spec';

/**
 * The lap of Kielce High-Res: that of the true-scale Kielce, but for a turn off Sienkiewicza into
 * Plac Artystów. It goes down the square straight at Kiełek, round before him, and back
 * to the street on the side of the pillars.
 */

type P3 = [x: number, y: number, z: number];

/** The points of the lap round the square, in place of those between these two of the street. */
const [LEAVES, JOINS] = [42, 47];
const SQUARE: P3[] = [
  [-230.43, 13.29, 48.02],
  [-233.83, 13.17, 46.91],
  [-237.4, 13.07, 46.84],
  [-240.83, 13, 47.83],
  [-243.82, 12.95, 49.78],
  [-246.1, 12.93, 52.53],
  [-247.47, 12.95, 55.82],
  [-248.63, 13.03, 60.43],
  [-249.78, 13.14, 65.04],
  [-250.93, 13.25, 69.65],
  [-252.09, 13.32, 74.26],
  [-253.49, 13.34, 77.73],
  [-255.8, 13.33, 80.68],
  [-258.84, 13.29, 82.87],
  [-262.36, 13.21, 84.13],
  [-266.1, 13.1, 84.37],
  [-269.76, 12.97, 83.57],
  [-273.05, 12.84, 81.79],
  [-275.72, 12.72, 79.17],
  [-277.56, 12.62, 75.91],
  [-278.43, 12.54, 72.27],
  [-278.25, 12.48, 68.53],
  [-277.05, 12.44, 64.98],
  [-274.34, 12.41, 59.59],
  [-271.62, 12.36, 54.21],
  [-268.91, 12.3, 48.82],
  [-266.2, 12.24, 43.44],
  [-265.16, 12.22, 40.48],
  [-264.93, 12.18, 37.35],
  [-265.52, 12.13, 34.28],
  [-266.88, 12.07, 31.46],
  [-268.92, 11.99, 29.08],
  [-271.51, 11.91, 27.32],
];

export const LAP: P3[] = [...MAP.lap.slice(0, LEAVES + 1), ...SQUARE, ...MAP.lap.slice(JOINS)];

const span = (points: P3[]) =>
  points
    .slice(1)
    .reduce((sum, [x, , z], i) => sum + Math.hypot(x - points[i][0], z - points[i][2]), 0);
/** Metres: the whole lap as it was, to where it leaves the street, and where it joins again. */
const WHOLE = span([...MAP.lap, MAP.lap[0]]);
const FROM = span(MAP.lap.slice(0, LEAVES + 1));
const TO = span(MAP.lap.slice(0, JOINS + 1));
/** How much longer it is now. */
const MORE = span(LAP.slice(LEAVES, LEAVES + SQUARE.length + 2)) - (TO - FROM);
/** Metres round, as near as makes no difference. */
export const LENGTH = WHOLE + MORE;

/** Where a place on the plain Kielce's lap is on this one (both as fractions). */
export function moved(at: number): number {
  const s = at * WHOLE;
  const on = s <= FROM ? 0 : s >= TO ? MORE : (MORE * (s - FROM)) / (TO - FROM);
  return (s + on) / LENGTH;
}

const stretch = ([from, to]: Stretch): Stretch => [moved(from), moved(to)];
const ends = <T extends { from: number; to: number }>(o: T): T => ({
  ...o,
  from: moved(o.from),
  to: moved(o.to),
});

export const PLACES = Object.fromEntries(
  Object.entries(MAP.places).map(([name, at]) => [name, moved(at)]),
) as Record<PlaceName, number>;

/** Everything a town has along its lap, moved to where it is on this one. */
export const alongLap = (town: Town): Town => ({
  ...town,
  sections: town.sections.map(ends),
  bridges: Object.fromEntries(Object.entries(town.bridges).map(([k, b]) => [k, ends(b)])),
  crossings: town.crossings.map(moved),
  zebras: town.zebras.map(moved),
  green: town.green.map(stretch),
  grass: town.grass.map(stretch),
  treeless: town.treeless.map(stretch),
  lamps: town.lamps.map(ends),
  poles: town.poles.map(stretch),
  busStops: town.busStops.map(([at, side]) => [moved(at), side]),
  signs: town.signs.map((s) => ({ ...s, at: moved(s.at) })),
  shops: town.shops?.map((s) => ({ ...s, on: stretch(s.on) })),
  parked: town.parked?.map(([from, to, side]) => [moved(from), moved(to), side]),
  people: town.people?.map(([from, to, every]) => [moved(from), moved(to), every]),
  strips: town.strips?.map((s) => ({ ...s, on: stretch(s.on) })),
});

/** The square's houses are nearer to the race than the map says (which knows the street only). */
export function nearer(b: Building): Building {
  if (b.dist > 300) return b;
  let least = b.dist;
  const { ring } = b;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const [ax, az] = [ring[j], ring[j + 1]];
    if (Math.abs(ax - SQUARE[0][0]) > 400 || Math.abs(az - SQUARE[0][2]) > 400) return b;
    const [ex, ez] = [ring[i] - ax, ring[i + 1] - az];
    for (const [x, , z] of SQUARE) {
      const f = ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1);
      const k = Math.max(0, Math.min(1, f));
      least = Math.min(least, Math.hypot(ax + ex * k - x, az + ez * k - z));
    }
  }
  const dist = Math.floor(least / 5) * 5;
  return dist < b.dist ? { ...b, dist } : b;
}

/** The way down the square, on the side of Kapitulna, and the one back, by the pillars. */
export const EAST = SQUARE.slice(0, 15);
export const WEST = SQUARE.slice(14);

/** How far a place in the square is from the middle of the race's way round it (or a part of it). */
export function offLap([x, z]: P2, way = SQUARE): number {
  return Math.min(
    ...way.slice(1).map(([bx, , bz], i) => {
      const [ax, , az] = way[i];
      const [ex, ez] = [bx - ax, bz - az];
      const f = ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez);
      const k = Math.max(0, Math.min(1, f));
      return Math.hypot(ax + ex * k - x, az + ez * k - z);
    }),
  );
}

/** Where the sun of the photographed sky is, seen from the ground. */
export const SUN: [x: number, y: number, z: number] = [-64.4, 62.7, 48.2];
