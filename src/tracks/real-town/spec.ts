import type { GridSpec } from '../terrain';
import type { Track } from '../track';
import type { TownMap, TreeKind } from './map';
import type { Masonry } from './masonry';
import type { RealTerrain } from './terrain';

/** What stands along the edge of the road. */
export type Barrier =
  | 'railing'
  | 'crowd'
  | 'guardrail'
  | 'gardens'
  | 'iron'
  | 'rail'
  | 'bridge'
  | 'foot'
  | 'hedge'
  | 'wall';

export interface Section {
  name: string;
  from: number;
  to: number;
  surface: 'asphalt' | 'asphaltOld' | 'alley' | 'setts' | 'planks';
  /** What lies beside the road: town pavement, a grass verge or a bridge deck. */
  side: 'pavement' | 'verge' | 'deck';
  left: Barrier;
  right: Barrier;
  /** Painted lines: centre dashes, edge lines. */
  lines: boolean;
}

export interface Sign {
  /** Lap fraction, side (+1 = left), size in metres. */
  at: number;
  side: number;
  w: number;
  h: number;
  y: number;
  bg: string;
  fg: string;
  text: string[];
  round?: boolean;
}

/** Lettering on a building: where its middle is, and which way it faces (x, z). */
export interface Lettering {
  x: number;
  z: number;
  /** Height above the ground at `ground` (or below the letters). */
  up: number;
  ground?: [x: number, z: number];
  face: [dx: number, dz: number];
  w: number;
  h: number;
  /** Radius of the round wall it follows. */
  bend?: number;
  fg: string;
  text: string;
}

/** A stretch of the lap, as fractions of it. */
export type Stretch = [from: number, to: number];

/** A train running there and back between two points beside the longest railway line. */
export interface TrainRun {
  from: [x: number, z: number];
  to: [x: number, z: number];
  halt: [x: number, z: number];
  /** Metres kept clear at both ends. */
  trim: [number, number];
}

/**
 * Everything the shared scenery needs to know about one real town: its map, and how the lap
 * is dressed. Places along the lap are fractions of it, everything else is in metres.
 */
export interface Town {
  map: TownMap;
  /** The ground mesh: fine cells along the lap, coarser further out. */
  grid: GridSpec;
  /** The part of the map painted in detail, and its canvas width in pixels. */
  paint: { x: number; z: number; w: number; h: number; px: number };
  /** The lap, section by section, in driving order. */
  sections: Section[];
  /** Where the road leaves the ground, and how deep the deck is. */
  bridges: Record<string, { from: number; to: number; deep: number }>;
  /** Level crossings; the first has barriers. */
  crossings: number[];
  zebras: number[];
  /** Grass painted along the road, and grass that grows there. */
  green: Stretch[];
  grass: Stretch[];
  /** Trees that are not in the map (x, z, kind, size in %), and where none may stand. */
  trees: [number, number, TreeKind, number][];
  treeless: Stretch[];
  lamps: {
    from: number;
    to: number;
    step: number;
    kind: 'lantern' | 'tall' | 'crook';
    shift?: number;
  }[];
  /** Low-voltage lines on poles. */
  poles: Stretch[];
  busStops: [at: number, side: 1 | -1][];
  /** Old log houses among the small ones, as in the highlands. */
  logHouses?: boolean;
  /** Wrought-iron balconies on the town houses along the race. */
  balconies?: boolean;
  /** Paved ground that the map doesn't show: x, z, radius (m), CSS colour. */
  patches?: [x: number, z: number, r: number, colour: string][];
  /** A tint for the ground between houses in a dense city (CSS colour). */
  wash?: string;
  signs: Sign[];
  letters?: Lettering[];
  /** Race banners: background, lettering, words. */
  banners: [string, string, string][];
  trains: TrainRun[];
  /** The river's direction (x, z). */
  flow: [number, number];
  /** A mast on one of the horizon's peaks (m). */
  mast: { peak: string; height: number };
  /** Where to read the ground level that all wings of the castle share. */
  castle?: [x: number, z: number];
  /** What is modelled by hand. */
  landmarks(m: Masonry, t: Track, terrain: RealTerrain): void;
}
