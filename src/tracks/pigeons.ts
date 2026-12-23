import type { TrackDef } from './types';

/**
 * Pigeon World: a town square as a pigeon sees it, with karts the size of toys. Pigeons as big
 * as lorries strut beside the road, sit on it until the karts come, and wheel overhead.
 * Start by the fountain → through a giant bread ring → through a nest with its two eggs → up onto
 * the tiled roofs, past the aerials where the collared doves call → a hop over the gutter →
 * down past the dovecote → round the square, over the spilled grain, back to the line.
 *
 * x is east, -z is north.
 */
export const pigeons: TrackDef = {
  id: 'pigeons',
  points: [
    // The square, heading east (start).
    [0, 0, 92],
    [40, 0, 92],
    [80, 0, 89],
    [112, 0, 78],
    [131, 0, 54],
    [133, 0, 26],
    // Through the nest.
    [124, 0, 2],
    [111, 0, -22],
    [103, 0, -48],
    [84, 0.2, -76],
    // Up onto the roofs.
    [50, 2.2, -94],
    [10, 5.6, -100],
    [-30, 8.4, -98],
    [-72, 9.4, -92],
    [-112, 9.4, -78],
    [-138, 9.4, -52],
    [-142, 9.4, -22],
    [-126, 9.2, 4],
    [-98, 8.8, 8],
    // Down again, past the dovecote.
    [-68, 7.4, -8],
    [-36, 4.8, -20],
    [-2, 1.8, -20],
    [28, 0.2, -8],
    [46, 0, 16],
    [38, 0, 42],
    [10, 0, 52],
    // The market: grain everywhere.
    [-30, 0, 44],
    [-68, 0, 46],
    [-94, 0, 60],
    [-94, 0, 82],
    [-72, 0, 94],
    [-36, 0, 93],
  ],
  halfWidth: 6.5,
  shoulder: 3,
  // Tiles underfoot on the roofs.
  paved: [[0.345, 0.603]],
  // A loose tile to jump from.
  ramps: [{ at: 0.435, length: 9, height: 1.4, halfWidth: 3, offset: 0 }],
  boostPads: [
    { at: 0.06, offset: 0 },
    { at: 0.62, offset: -1.5 },
  ],
  itemRows: [
    { at: 0.225, count: 4 },
    { at: 0.77, count: 4 },
  ],
  theme: {
    sky: 0xf6e3cf,
    fog: 0xf0e0d2,
    fogNear: 170,
    fogFar: 760,
    ground: 0xb9b0a4,
    road: 0x7b7168,
    setts: [0xa8604a, 0x9d5743],
    roadLine: 0xfaf6ea,
    offroad: 0xa89f92,
    curbA: 0xe2574c,
    curbB: 0xfaf3e6,
    barrierA: 0xd9a441,
    barrierB: 0xfaf3e6,
    night: false,
    skyTop: 0x6fb3e8,
    // A spring morning, the sun just over the roofs in the south-east.
    light: { sun: 0xfff0d0, intensity: 2.5, sky: 0xe4efff, ground: 0x9a8672, dir: [60, 62, 45] },
  },
  ambience: 'pigeons',
  seed: 3131,
};

/** Lap ranges (fractions) of the sections. */
export const PIGEONS = {
  /** The bread ring over the road. */
  ring: 0.052,
  /** The wire over the road, with its sitters. */
  wire: 0.262,
  nest: { from: 0.158, to: 0.215 },
  roofs: { from: 0.37, to: 0.55 },
  /** Where a flock sits on the road until the karts come. */
  flocks: [0.118, 0.297, 0.68, 0.835],
};

/** The nest the road runs through, and its two eggs. */
export const NEST = { cx: 114, cz: -16, r: 34 };
/** Big things standing on the square. */
export const SITES = {
  dovecote: { x: -28, z: 13, r: 11 },
  fountain: { x: 86, z: 38, r: 15 },
  monument: { x: -150, z: 70, r: 12 },
  bench: { x: 18, z: -56, r: 17 },
  sack: { x: -40, z: 70, r: 9 },
};
