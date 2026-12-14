import type { TrackDef } from './types';

/**
 * Kielce: a spring May morning lap through the city centre.
 * Start on Castle Hill (the Bishops' Palace and the Cathedral to the north) → down to the
 * Rynek → **Sienkiewicza Street**, the long promenade east, dipping over the Silnica bridge →
 * south to **Kadzielnia**: down into the old limestone quarry, round the pond and Skałka
 * Geologów → climb back west through the parks to Castle Hill.
 *
 * x is east, -z is north.
 */
export const kielce: TrackDef = {
  id: 'kielce',
  points: [
    // Castle Hill: the crest, heading east past the Palace (start).
    [-140, 15.4, -56],
    [-110, 15, -54],
    [-88, 13.6, -46],
    // Down to the Rynek and across it.
    [-70, 11.2, -30],
    [-45, 9, -20],
    [-20, 8, -16],
    [10, 8, -16],
    [35, 7.8, -8],
    // Sienkiewicza Street: east, gently down, with mild kinks.
    [65, 7.5, 0],
    [110, 7, 2],
    [160, 6.4, 0],
    [210, 5.8, 4],
    [260, 5.2, 4],
    [300, 4.6, 2],
    // The dip over the Silnica bridge, and up to the Paderewskiego crossing.
    [330, 3.4, 2],
    [350, 2.6, 3],
    [370, 3.4, 4],
    [395, 4.2, 6],
    [430, 4.4, 8],
    [465, 4.2, 18],
    // South, to Kadzielnia.
    [490, 3.6, 45],
    [495, 2.4, 85],
    // Down into the quarry; winding west between the walls, round the pond and Skałka.
    [480, 0, 120],
    [455, -3.6, 148],
    [420, -6, 166],
    [385, -6.5, 160],
    [350, -6.5, 178],
    [320, -6, 200],
    // Climbing out to the south-west.
    [290, -4.4, 222],
    [250, -2, 235],
    // Back west through the parks, climbing to Castle Hill.
    [195, 0.6, 222],
    [140, 2.6, 192],
    [90, 4.2, 162],
    [30, 5.6, 140],
    [-30, 7.6, 120],
    [-90, 9.6, 96],
    [-140, 11.6, 62],
    [-180, 13.2, 22],
    // Over the top of the hill and round onto the crest.
    [-206, 14.2, -10],
    [-198, 15, -42],
    [-172, 15.3, -55],
  ],
  // City streets: a little narrower than the other tracks.
  halfWidth: 6.2,
  shoulder: 3,
  ramps: [],
  // Granite setts on the Rynek and Sienkiewicza Street (visual only).
  paved: [[0.065, 0.375]],
  boostPads: [
    { at: 0.2, offset: 0 }, // Sienkiewicza
    { at: 0.6, offset: -1.5 }, // the climb out of the quarry
  ],
  itemRows: [
    { at: 0.095, count: 4 }, // Rynek
    { at: 0.49, count: 4 }, // Kadzielnia
  ],
  theme: {
    sky: 0xd6e6ef,
    fog: 0xd3e2ea,
    fogNear: 140,
    fogFar: 720,
    ground: 0x86b85e,
    road: 0x66676b,
    roadLine: 0xf2f2ea,
    offroad: 0x9fb07a,
    curbA: 0xc23b33,
    curbB: 0xf4f1ea,
    barrierA: 0xe9e6df,
    barrierB: 0x5f7f9a,
    night: false,
    skyTop: 0x82b4e4,
    // Granite setts: red and grey.
    setts: [0x77655f, 0x6c6b6e],
    // A soft, low morning sun from the east.
    light: { sun: 0xfff0d2, intensity: 2.4, sky: 0xdcecff, ground: 0x6f7f55, dir: [90, 40, -25] },
  },
  seed: 2505,
};

/** Lap ranges (fractions) of the sections. */
export const KIELCE = {
  rynek: { from: 0.074, to: 0.12 },
  sienkiewicza: { from: 0.12, to: 0.375 },
  bridge: { from: 0.303, to: 0.314 },
  quarry: { from: 0.451, to: 0.598 },
};

/** Kadzielnia: the quarry floor, and the walls' rim around it. */
export const QUARRY = { cx: 395, cz: 185, rx: 120, rz: 72, floorY: -7.5, rimY: 6 };
/** The Silnica river: its channel runs north–south under Sienkiewicza Street. */
export const SILNICA = { x: 350, y: -0.6 };
