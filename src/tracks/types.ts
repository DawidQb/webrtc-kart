/** Every track, in menu order. */
export const TRACK_IDS = [
  'coastal',
  'neon',
  'zywiec',
  'kielce',
  'zywiec-real',
  'kielce-real',
  'neukoelln-real',
  'pigeons',
  'baltic',
  'malta',
  'paintings',
  'reef',
  'kielce-hd',
] as const;
export type TrackId = (typeof TRACK_IDS)[number];

export function isTrackId(x: unknown): x is TrackId {
  return TRACK_IDS.includes(x as TrackId);
}

/** A ramp on the road: height rises linearly over `length` metres, then drops. */
export interface RampDef {
  /** Fraction of the lap (0..1) where the ramp starts. */
  at: number;
  length: number;
  height: number;
  /** Half of the ramp's width (metres), centred on `offset`. */
  halfWidth: number;
  /** Lateral offset of the ramp centre from the road centre (metres, + = left). */
  offset: number;
}

export interface PadDef {
  /** Fraction of the lap (0..1). */
  at: number;
  /** Lateral offset (metres, + = left). */
  offset: number;
}

export interface ItemRowDef {
  at: number;
  count: number;
  /** On the detour instead of the lap itself (`at` is still a fraction of the lap). */
  detour?: boolean;
}

/**
 * A second way round part of the lap: it leaves the lap at its first point and joins it again
 * at its last one (both must lie on the lap, at the lap's height). As wide as the lap.
 */
export interface DetourDef {
  points: [number, number, number][];
}

export interface TrackTheme {
  sky: number;
  fog: number;
  fogNear: number;
  fogFar: number;
  ground: number;
  road: number;
  roadLine: number;
  offroad: number;
  curbA: number;
  curbB: number;
  barrierA: number;
  barrierB: number;
  night: boolean;
  /** Colour at the top of the sky, for a gradient down to `sky` at the horizon. */
  skyTop?: number;
  /** How near and far the camera sees (m), for wide-open landscapes. */
  view?: { near: number; far: number };
  /** Sunlight other than the default midday sun. */
  light?: TrackLight;
  /** Bright light rolls off softly, as on film, at this exposure (default: colours as they are). */
  film?: number;
  /** The two colours of paved setts (default: two shades of the road colour). */
  setts?: [number, number];
}

export interface TrackLight {
  sun: number;
  intensity: number;
  /** Hemisphere fill: colour from the sky and from the ground. */
  sky: number;
  ground: number;
  /** How strong that is (default 1.3). */
  fill?: number;
  /** Direction towards the sun (any length). */
  dir: [number, number, number];
  /** Shadows as far as this (m), sharp close by (default: only round the kart). */
  shadows?: number;
}

export interface TrackDef {
  id: TrackId;
  /** Closed loop control points [x, y (elevation), z] in metres. The first point is the start line. */
  points: [number, number, number][];
  /** Road half-width (metres). */
  halfWidth: number;
  /** Width of the drivable off-road strip on each side, before the barrier. */
  shoulder: number;
  ramps: RampDef[];
  boostPads: PadDef[];
  itemRows: ItemRowDef[];
  theme: TrackTheme;
  detour?: DetourDef;
  /** Lap ranges (fractions, from < to) drawn as cobblestones. Visual only: drives like road. */
  paved?: [number, number][];
  /** Laps in a race (default 3): one is enough for a very long lap. */
  laps?: number;
  /** Who made the map data the track is built from (names, the same in every language). */
  credits?: string;
  /** Sounds that belong to the place, heard throughout the race. */
  ambience?: 'pigeons' | 'sea' | 'malta' | 'reef';
  /**
   * What takes part in the race besides the karts. `sea`: the weather worsens lap by lap, and
   * the sea floods the shore. `malta`: a whole day passes, and the Azure Window falls.
   * `museum`: on the last lap the clock strikes midnight, and the paintings get mixed up.
   * `reef`: schools of clownfish swim round the lap and carry along whoever drives through them,
   * a whale swims under the road; on the last lap the corals spawn.
   */
  world?: 'sea' | 'malta' | 'museum' | 'reef';
  /** Pictures too big to come with the game (see pack-loader.ts): loaded before the race. */
  pack?: string;
  /** Seed for scenery placement. */
  seed: number;
}
