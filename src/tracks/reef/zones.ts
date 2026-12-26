import type { Track } from '../track';

/** What the lap leads through, in order. */
export const ZONE_IDS = [
  'reef',
  'kelp',
  'wreck',
  'wall',
  'trench',
  'whale',
  'hole',
  'garden',
] as const;
export type ZoneId = (typeof ZONE_IDS)[number];

/** Where each begins (x, y, z on the road). */
const GATES: Record<ZoneId, readonly [number, number, number]> = {
  reef: [0, 0, 0],
  kelp: [319, -3.9, 54],
  wreck: [337, -14.6, 151],
  wall: [335, -21.7, 264],
  trench: [161, -43.6, 379],
  whale: [-122, -43.6, 374],
  hole: [-220, -39.8, 215],
  garden: [-160, -3.6, 163],
};

export interface Zone {
  id: ZoneId;
  /** Lap distance (m). */
  from: number;
  to: number;
  length: number;
}

const known = new WeakMap<Track, Zone[]>();

export function zonesOf(t: Track): Zone[] {
  let zones = known.get(t);
  if (!zones) {
    const from = ZONE_IDS.map((id, i) => (i ? t.project(...GATES[id]).s : 0));
    zones = ZONE_IDS.map((id, i) => {
      const to = from[i + 1] ?? t.length;
      return { id, from: from[i], to, length: to - from[i] };
    });
    known.set(t, zones);
  }
  return zones;
}

export const zone = (t: Track, id: ZoneId): Zone => zonesOf(t)[ZONE_IDS.indexOf(id)];

/** The zone at lap distance `s`, and how far into it that is (m). */
export function zoneAt(t: Track, s: number): { zone: Zone; into: number } {
  const at = t.wrapS(s);
  const zones = zonesOf(t);
  const z = zones.find((q) => at < q.to) ?? zones[zones.length - 1];
  return { zone: z, into: at - z.from };
}

export const smooth = (a: number, b: number, x: number): number => {
  const f = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return f * f * (3 - 2 * f);
};

/** How dark it is on the way (0: a sunny reef, 1: only what shines itself can be seen). */
export function darkness(t: Track, s: number): number {
  const at = t.wrapS(s);
  const [wreck, wall, trench, whale, hole] = (
    ['wreck', 'wall', 'trench', 'whale', 'hole'] as const
  ).map((id) => zone(t, id));
  const down =
    0.3 * smooth(wreck.from - 70, wreck.to, at) + 0.7 * smooth(wall.from, trench.from + 10, at);
  const up =
    0.42 * smooth(whale.from - 25, whale.from + 60, at) +
    0.58 * smooth(hole.from - 10, hole.from + hole.length * 0.8, at);
  return Math.max(0, down - up);
}
