interface RawGrid {
  x: number;
  z: number;
  step: number;
  nx: number;
  nz: number;
  h: string;
}

/** A town's data.json, as written by scripts/real-map. */
export interface RawMap {
  lap: [number, number, number][];
  places: Record<string, number>;
  terrain: { core: RawGrid; outer: RawGrid };
  water: { k: 'r' | 'p' | 'l'; p: string; y: string; s: number }[];
  ground: [string, string][];
  roads: [string, number, string][];
  rails: string[];
  buildings: { count: number; meta: string; verts: string };
  landmarks: Record<string, [number, number, number, number, number]>;
  outlines?: Record<string, string>;
  trees: { count: number; pos: string; kind: string; size: string };
  horizon: {
    cx: number;
    cz: number;
    az: number;
    /** The eye's height the angles were measured from (default 16). */
    eye?: number;
    radii: number[];
    angle: string;
    peaks: Record<string, [number, number, number]>;
  };
  satellite: { x: number; z: number; size: number; jpeg: string };
}

function bytes(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

function int16(b64: string): Int16Array {
  const b = bytes(b64);
  return new Int16Array(b.buffer, 0, b.length >> 1);
}

/** Flat [x0, z0, x1, z1, …] in metres, from tenths. */
function coords(b64: string, scale = 0.1): Float32Array {
  return Float32Array.from(int16(b64), (v) => v * scale);
}

export interface Grid {
  x: number;
  z: number;
  step: number;
  nx: number;
  nz: number;
  h: Float32Array;
}

const grid = (g: RawGrid, unit: number): Grid => ({
  ...g,
  h: Float32Array.from(int16(g.h), (v) => v / unit),
});

export interface Water {
  kind: 'river' | 'pond' | 'lake';
  outline: Float32Array;
  /** Surface height at each outline point (rivers fall along their course). */
  y: Float32Array;
}

export const BUILDING_TYPES = [
  'house',
  'tenement',
  'block',
  'industrial',
  'retail',
  'shed',
  'church',
  'public',
] as const;
export type BuildingType = (typeof BUILDING_TYPES)[number];

export interface Building {
  type: BuildingType;
  floors: number;
  roof: 'flat' | 'gable' | 'hip';
  /** Direction of the ridge, radians from +x towards +z. */
  angle: number;
  /** 0..31, picks the colours. */
  look: number;
  /** What the satellite sees: 1 = a red roof, 2 = a pale one. */
  tone: number;
  /** The castle wing that the road drives through. */
  gate: boolean;
  /** One of several parts of an L- or U-shaped building. */
  part: boolean;
  /** Part of the New Castle: one level for all its wings, no shops. */
  castle: boolean;
  /** Distance to the road centre (m, in steps of 5). */
  dist: number;
  /** Footprint, x and z alternating. */
  ring: Float32Array;
}

/** Tree kinds, as numbered in the data. */
export const TREE_KINDS = ['broadleaf', 'conifer', 'riverside', 'park', 'lime', 'birch'] as const;
export type TreeKind = (typeof TREE_KINDS)[number];

/**
 * A real town, exported from open map data by scripts/real-map (see its README): building
 * footprints, streets, rivers, heights, trees and the horizon.
 * Frame: x = metres east, z = metres south of the start square, y = metres above a base level.
 */
export class TownMap<Place extends string = string> {
  constructor(private readonly data: RawMap) {}

  get lap() {
    return this.data.lap;
  }
  /** Where things are along the lap (fractions, in driving order). */
  get places() {
    return this.data.places as Record<Place, number>;
  }
  /** Landmarks: centre x, z, turn of the long side, length, width of the real footprint. */
  get landmarks() {
    return this.data.landmarks;
  }
  /** The exact outline of a landmark (only some have one). */
  outline(name: string): [x: number, z: number][] {
    const c = coords(this.data.outlines?.[name] ?? '');
    return Array.from({ length: c.length / 2 }, (_, i) => [c[i * 2], c[i * 2 + 1]]);
  }
  get horizon() {
    return this.data.horizon;
  }
  get satellite() {
    return this.data.satellite;
  }

  terrain(): { core: Grid; outer: Grid } {
    const { core, outer } = this.data.terrain;
    return { core: grid(core, 50), outer: grid(outer, 30) };
  }

  water(): Water[] {
    return this.data.water.map((w) => ({
      kind: w.k === 'r' ? 'river' : w.k === 'l' ? 'lake' : 'pond',
      outline: coords(w.p, w.s === 2 ? 0.2 : w.k === 'l' ? 1 : 0.1),
      y: Float32Array.from(int16(w.y), (v) => v / 50),
    }));
  }

  ground() {
    return this.data.ground.map(([kind, p]) => ({ kind, ring: coords(p) }));
  }
  roads() {
    return this.data.roads.map(([kind, w, p]) => ({ kind, width: w / 10, line: coords(p) }));
  }
  rails() {
    return this.data.rails.map((p) => coords(p));
  }

  buildings(): Building[] {
    const { count, meta, verts } = this.data.buildings;
    const m = bytes(meta);
    const v = coords(verts);
    const out: Building[] = [];
    let at = 0;
    for (let i = 0; i < count; i++) {
      const [a, b, angle, look, dist, n] = m.subarray(i * 6, i * 6 + 6);
      const bits = b >> 2;
      out.push({
        type: BUILDING_TYPES[a & 15],
        floors: a >> 4,
        roof: (['flat', 'gable', 'hip'] as const)[b & 3],
        angle: (angle / 250) * Math.PI,
        look,
        tone: bits & 3,
        gate: (bits & 4) !== 0,
        part: (bits & 8) !== 0,
        castle: (bits & 16) !== 0,
        dist: dist * 5,
        ring: v.subarray(at, at + n * 2),
      });
      at += n * 2;
    }
    return out;
  }

  trees() {
    const { count, pos, kind, size } = this.data.trees;
    return { count, pos: coords(pos), kind: bytes(kind), size: bytes(size) };
  }

  /** Elevation angles (radians) of the land round the town, ring by ring outwards. */
  horizonAngles(): Float32Array {
    return Float32Array.from(int16(this.data.horizon.angle), (v) => v / 60000);
  }
}
