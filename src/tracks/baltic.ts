import type { TrackDef } from './types';

/**
 * The Baltic at Sopot, true to scale: the square, the pier, the marina's breakwater and the
 * beach are where they are on the map (metres east, metres south; y = 0 is the mean sea level).
 * Start between the pavilions → along the pier → round its head and down the breakwater → over
 * a floating pontoon back to the beach → by the water's edge, or over the boardwalk on stilts →
 * past the church and the lighthouse → back to the square.
 *
 * The weather turns during the race: a summer day, then clouds, then a storm with the sea level
 * of 23 November 2004, when the way along the water's edge is under water (see baltic/sea.ts).
 */
export const DECK = 3.6;
/** Where the two ways part, above the beach. */
const LANDING = 2.3;

export const baltic: TrackDef = {
  id: 'baltic',
  points: [
    // The pier (511.5 m long in all).
    [128, DECK, 4.6],
    [175, DECK, -22.8],
    [230, DECK, -55],
    [287, DECK, -88.5],
    [375, DECK, -140],
    [440, DECK, -178],
    [475, DECK, -196],
    [505, DECK, -205],
    [535, DECK, -221],
    [560, DECK, -237],
    // The breakwater round the marina.
    [580, 3.5, -243],
    [597, 3.3, -234],
    [609, 3.1, -213],
    [640, 3, -160],
    [656, 3, -131],
    [665, 2.8, -103],
    [667, 2.2, -76],
    // The pontoon.
    [660, 1.2, -50],
    [640, 0.8, -28],
    [610, 0.8, -14],
    [575, 0.8, -8],
    [540, 0.8, 2],
    [508, 0.8, 26],
    [474, 0.8, 48],
    [438, 0.9, 56],
    [402, 1.5, 60],
    [370, LANDING, 76],
    [341, LANDING, 100],
    // Down to the water's edge.
    [318, 1.5, 124],
    [303, 0.68, 154],
    [289, 0.62, 186],
    [262, 1.2, 212],
    [222, 2.7, 222],
    [182, DECK, 212],
    // Past the church and the lighthouse, back to the square.
    [150, DECK, 196],
    [122, DECK, 180],
    [98, DECK, 168],
    [78, DECK, 152],
    [62, DECK, 134],
    [52, DECK, 115],
    [54, DECK, 98],
    [65, DECK, 82],
    [74, DECK, 63],
    [84, DECK, 43],
    [103, DECK, 21],
  ],
  detour: {
    points: [
      [341, LANDING, 100],
      [319, 2.7, 109],
      [295, 3.4, 103],
      [273, 3.6, 88],
      [249, 3.6, 85],
      [231, 3.6, 97],
      [225, 3.6, 119],
      [231, 3.6, 143],
      [240, 3.6, 165],
      [237, 3.5, 188],
      [218, 3.4, 207],
      [188, 3.4, 213.5],
    ],
  },
  halfWidth: 5.7,
  shoulder: 0.8,
  ramps: [],
  boostPads: [
    { at: 0.135, offset: 0 },
    // On the hard wet sand: the reward for the way along the water.
    { at: 0.715, offset: 0 },
  ],
  itemRows: [
    { at: 0.085, count: 4 },
    { at: 0.36, count: 4 },
    { at: 0.725, count: 3, detour: true },
    { at: 0.875, count: 4 },
  ],
  theme: {
    sky: 0xd6ecf8,
    fog: 0xcfe5f1,
    fogNear: 320,
    fogFar: 1500,
    ground: 0xe6d3a3,
    road: 0xb98d5f,
    roadLine: 0xffffff,
    offroad: 0xcfa877,
    curbA: 0xd7263d,
    curbB: 0xffffff,
    barrierA: 0xffffff,
    barrierB: 0xffffff,
    night: false,
    skyTop: 0x3f8fd6,
    view: { near: 0.3, far: 1900 },
    // A July morning: the sun stands over the bay.
    light: { sun: 0xfff2d6, intensity: 2.7, sky: 0xdcefff, ground: 0xb9a882, dir: [52, 74, 50] },
  },
  world: 'sea',
  ambience: 'sea',
  credits: 'Overture Maps, © OpenStreetMap contributors',
  seed: 2004,
};

/** Places along the lap (x, z), for the sections that differ in what they are built of. */
export const PLACES = {
  /** Where the pier leaves the square, and where its deck meets the head. */
  pierFrom: [146, -6],
  /** From here on there is water under the pier. */
  pierWater: [262, -74],
  pierTo: [470, -193],
  /** The breakwater ends, the pontoon begins; it floats freely, and ends at the landing. */
  breakwaterTo: [666, -72],
  pontoonFrom: [663, -56],
  floatFrom: [625, -20],
  floatTo: [442, 55],
  pontoonTo: [388, 65],
  /** Sand under the wheels. */
  sandFrom: [324, 118],
  sandTo: [205, 219],
} as const satisfies Record<string, readonly [number, number]>;
