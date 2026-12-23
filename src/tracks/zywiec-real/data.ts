import raw from './data.json';

/**
 * The real Żywiec, exported from open map data by scripts/zywiec-map (see its README):
 * building footprints, streets, rivers, heights, trees and the mountain horizon.
 * Frame: x = metres east, z = metres south of the Rynek, y = metres above 340 m a.s.l.
 */
interface RawGrid {
  x: number;
  z: number;
  step: number;
  nx: number;
  nz: number;
  h: string;
}

export type PlaceName =
  | 'rynekTo'
  | 'komorowskich'
  | 'witosa'
  | 'rondo'
  | 'kopernika'
  | 'railSporysz'
  | 'bridgeFrom'
  | 'bridgeTo'
  | 'sporyskaTo'
  | 'grojec'
  | 'climbFrom'
  | 'climbTo'
  | 'amfiteatr'
  | 'footFrom'
  | 'footTo'
  | 'railPark'
  | 'witosaPark'
  | 'aleja'
  | 'alejaTo'
  | 'pond'
  | 'castleGarden'
  | 'gateFrom'
  | 'gateTo'
  | 'kosciuszki'
  | 'rynekFrom';

interface Raw {
  lap: [number, number, number][];
  places: Record<PlaceName, number>;
  terrain: { core: RawGrid; outer: RawGrid };
  water: { k: 'r' | 'p' | 'l'; p: string; y: string; s: number }[];
  ground: [string, string][];
  roads: [string, number, string][];
  rails: string[];
  buildings: { count: number; meta: string; verts: string };
  landmarks: Record<string, [number, number, number, number, number]>;
  trees: { count: number; pos: string; kind: string; size: string };
  horizon: {
    cx: number;
    cz: number;
    az: number;
    radii: number[];
    angle: string;
    peaks: Record<string, [number, number, number]>;
  };
  satellite: { x: number; z: number; size: number; jpeg: string };
}

const data = raw as unknown as Raw;

export const LAP = data.lap;
/** Where things are along the lap (fractions, in driving order). */
export const PLACES = data.places;
/** Landmarks: centre x, z, turn of the long side, length, width of the real footprint. */
export const LANDMARK_SITES = data.landmarks;
export const HORIZON = data.horizon;
export const SATELLITE = data.satellite;

function bytes(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export function int16(b64: string): Int16Array {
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

export const loadTerrain = () => ({
  core: grid(data.terrain.core, 50),
  outer: grid(data.terrain.outer, 30),
});

export interface Water {
  kind: 'river' | 'pond' | 'lake';
  outline: Float32Array;
  /** Surface height at each outline point (rivers fall along their course). */
  y: Float32Array;
}

export const loadWater = (): Water[] =>
  data.water.map((w) => ({
    kind: w.k === 'r' ? 'river' : w.k === 'l' ? 'lake' : 'pond',
    outline: coords(w.p, w.s === 2 ? 0.2 : w.k === 'l' ? 1 : 0.1),
    y: Float32Array.from(int16(w.y), (v) => v / 50),
  }));

export const loadGround = () => data.ground.map(([kind, p]) => ({ kind, ring: coords(p) }));
export const loadRoads = () =>
  data.roads.map(([kind, w, p]) => ({ kind, width: w / 10, line: coords(p) }));
export const loadRails = () => data.rails.map((p) => coords(p));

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

export function loadBuildings(): Building[] {
  const { count, meta, verts } = data.buildings;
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

/** Tree kinds, as numbered in the data. */
export const TREE_KINDS = ['broadleaf', 'conifer', 'riverside', 'park', 'lime', 'birch'] as const;

export const loadTrees = () => ({
  count: data.trees.count,
  pos: coords(data.trees.pos),
  kind: bytes(data.trees.kind),
  size: bytes(data.trees.size),
});

/** Elevation angles (radians) of the land round the town, ring by ring outwards. */
export const loadHorizon = () => Float32Array.from(int16(data.horizon.angle), (v) => v / 60000);
