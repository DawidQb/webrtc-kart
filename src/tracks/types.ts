export type TrackId = 'coastal' | 'neon';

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
  /** Seed for scenery placement. */
  seed: number;
}
