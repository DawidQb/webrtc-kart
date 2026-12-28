import { RYNEK } from './carved-rynek';
import { SIENKIEWICZA } from './carved-sienkiewicza';
import type { Carver, Hole, Joint, Patch, Skew } from './carver';

/**
 * What is carved out of the photograph of a house front, in % of the picture (see ./carver). The
 * places were read off the pictures in `packs/kielce-hd/`, the depths estimated from the
 * photographs they were made of.
 */
export interface Picture {
  /** Where the eaves are in the picture, if not at its top. */
  top?: number;
  /** Where the pavement is, if not at its bottom. */
  bottom?: number;
  /** Where the photograph is askew; every other place is then one on the straightened picture. */
  skew?: Skew;
  /** Windows and doors, set back into the wall. */
  holes: Hole[];
  /** The joints of its stones. */
  joints?: Joint[];
  /** Where the wall shows another part of the picture. */
  patches?: Patch[];
  /** Gables above the eaves: their outline from left to right, and how far they stand out (m). */
  gables?: { line: [x: number, y: number][]; out: number }[];
  carve?(c: Carver): void;
}

const ALL = { ...RYNEK, ...SIENKIEWICZA };
export type PictureName = keyof typeof ALL;
export const PICTURES: Record<PictureName, Picture> = ALL;
