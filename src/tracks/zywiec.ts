import type { TrackDef } from './types';

/**
 * Żywiec: golden-hour autumn lap through a town in the Beskid mountains.
 * Start on the north side of the Rynek (market square) → around the town-hall block →
 * castle park S-bends → the road climbs east out of town → lakeshore sweepers north →
 * **dam crossing** (a long straight on the dam crest, lake on the left, a drop on the
 * right) → down the hill on the west shore back into town.
 *
 * x is east, -z is north. The lake lies north of the town, held by the dam on its
 * north side.
 */
export const zywiec: TrackDef = {
  id: 'zywiec',
  points: [
    // Rynek: north side heading east (start), clockwise round the town-hall block.
    [-11, 0, -33],
    [14, 0, -33],
    [30, 0, -25],
    [34, 0, -2],
    [30, 0, 21],
    [11, 0, 32],
    [-14, 0, 33],
    [-32, 0, 44],
    // Castle park S-bends, heading south then east.
    [-39, 0.2, 70],
    [-23, 0.4, 92],
    [4, 0.6, 95],
    [26, 0.8, 111],
    [55, 1, 107],
    // Out of town: a flowing road climbing north-east.
    [88, 1.6, 92],
    [128, 2.4, 81],
    [164, 3.2, 55],
    [181, 3.6, 16],
    // Lakeshore sweepers along the east shore.
    [180, 3.8, -30],
    [194, 4, -74],
    [181, 4.2, -118],
    [194, 4.4, -160],
    [176, 4.8, -197],
    // Onto the dam (boost pad) and the crest heading west.
    [158, 5, -221],
    [135, 5, -227],
    [100, 5, -227],
    [65, 5, -227],
    [30, 5, -227],
    [-5, 5, -227],
    [-36, 5, -226],
    // The hill on the west shore, back down into town.
    [-68, 4.8, -211],
    [-93, 4.2, -181],
    [-99, 3.4, -139],
    [-83, 2.6, -102],
    [-92, 1.8, -67],
    [-69, 0.8, -40],
    [-39, 0, -33],
  ],
  halfWidth: 7,
  shoulder: 3.5,
  ramps: [],
  // The Rynek (market square): cobbled, visual only.
  paved: [
    [0, 0.12],
    [0.975, 1],
  ],
  boostPads: [
    { at: 0.6, offset: 0 }, // leading onto the dam
    { at: 0.3, offset: 2 },
  ],
  itemRows: [
    { at: 0.06, count: 4 }, // Rynek
    { at: 0.47, count: 4 }, // lakeshore
  ],
  theme: {
    sky: 0xf4c27a,
    fog: 0xe8b77d,
    fogNear: 120,
    fogFar: 650,
    ground: 0x8a9a4b,
    road: 0x60605e,
    roadLine: 0xf5e6c8,
    offroad: 0x9c8f5a,
    curbA: 0xb3412e,
    curbB: 0xf1e7d0,
    barrierA: 0xd8d2c2,
    barrierB: 0x8a5a3c,
    night: false,
    skyTop: 0x7fa3c9,
    // Golden hour: a warm, low sun from the south-west, long shadows.
    light: { sun: 0xffc27a, intensity: 2.5, sky: 0xffdcae, ground: 0x5b4a33, dir: [-70, 42, 50] },
  },
  seed: 1448,
};

/** The dam crest, as fractions of the lap (straight and level at y = DAM_Y). */
export const ZYWIEC_DAM = { from: 0.632, to: 0.743 };
export const DAM_Y = 5;
/** Lake surface: just under the dam crest. */
export const LAKE_Y = 2.6;
