import type { TrackDef } from './types';

/**
 * Malta and Gozo in one lap, not to scale: the places stand in the order in which a tour round
 * the islands meets them, with some road to breathe between them (x is east, -z is north, the
 * sea is at y = 0).
 *
 * Valletta (Triton Fountain, Republic Street, St John's, Upper Barrakka) → Grand Harbour →
 * Marsaxlokk → the Blue Grotto → Ħaġar Qim → Dingli Cliffs → Mdina → Mosta → Popeye Village →
 * the Red Tower → the ferry → Ġgantija → the Citadel → the Azure Window → the Blue Lagoon →
 * St Julian's → Sliema → over the harbour, back to Valletta.
 *
 * Two laps, one day: morning at the start, fireworks at the end (see malta/day.ts). On the
 * second lap the Azure Window falls, as it did on 8 March 2017.
 */
export const malta: TrackDef = {
  id: 'malta',
  points: [
    // Valletta.
    [0, 16, 0],
    [39, 16, 0],
    [82, 16.3, 2],
    [129, 17, 2],
    [172, 17.5, -2],
    [206, 17.5, 3],
    [225, 17.5, 24],
    [227, 17.2, 53],
    [218, 16.2, 84],
    // Down to the Grand Harbour.
    [225, 13.4, 115],
    [249, 10.4, 138],
    [277, 7.4, 158],
    [292, 5, 186],
    [291, 3.4, 217],
    [284, 2.8, 251],
    [292, 2.4, 286],
    // Marsaxlokk.
    [311, 2.2, 318],
    [316, 2.1, 353],
    [301, 2.1, 384],
    [272, 2.1, 401],
    [239, 2.1, 404],
    // The Blue Grotto, just above the water.
    [205, 1.9, 416],
    [175, 1.5, 440],
    [143, 1.3, 454],
    [108, 1.9, 451],
    // Up to Ħaġar Qim and Dingli.
    [77, 4.2, 435],
    [46, 7.6, 420],
    [14, 11, 416],
    [-21, 15, 425],
    [-57, 19.6, 440],
    [-95, 24, 447],
    [-134, 28, 440],
    [-170, 30.6, 421],
    [-203, 32.2, 394],
    // Mdina.
    [-230, 33, 359],
    [-249, 33.4, 322],
    [-251, 33.6, 284],
    [-234, 33.8, 253],
    [-206, 34, 232],
    [-194, 34, 203],
    [-213, 34, 175],
    [-220, 33.6, 146],
    [-200, 32, 120],
    // Mosta.
    [-169, 29, 105],
    [-139, 26, 83],
    [-126, 23.6, 50],
    [-138, 21.4, 17],
    [-169, 18.6, 2],
    [-203, 15.2, 3],
    [-237, 11.6, -5],
    // Popeye Village.
    [-267, 8, -28],
    [-284, 5.4, -58],
    [-298, 4.2, -91],
    [-325, 4.6, -112],
    // The Red Tower.
    [-356, 7.4, -114],
    [-384, 11, -127],
    [-401, 14.4, -155],
    [-401, 16.4, -187],
    [-384, 15, -217],
    [-365, 11.6, -244],
    [-356, 8, -275],
    // The ferry.
    [-361, 5.8, -306],
    [-370, 5.2, -337],
    [-376, 6.1, -360],
    [-385, 6.2, -394],
    [-391, 4.9, -414],
    [-397, 4.6, -436],
    // Gozo: Ġgantija, and the climb to the Citadel.
    [-401, 5.6, -468],
    [-401, 8.6, -501],
    [-416, 11.8, -530],
    [-447, 14.6, -542],
    [-480, 17.4, -535],
    [-506, 20.4, -514],
    [-509, 23, -483],
    [-535, 25.4, -468],
    [-562, 27, -483],
    [-566, 28, -514],
    [-588, 27, -538],
    // Down to Dwejra and the Azure Window.
    [-621, 23.6, -538],
    [-652, 19.8, -523],
    [-683, 15.6, -516],
    [-712, 11.2, -531],
    [-728, 7, -561],
    [-731, 3.8, -593],
    [-724, 2.4, -626],
    [-705, 2.8, -654],
    [-676, 4.2, -671],
    // The salt pans on the north coast.
    [-638, 4.6, -676],
    [-597, 4.2, -667],
    [-554, 3.6, -664],
    [-511, 3.6, -673],
    [-468, 4.2, -674],
    [-425, 4.8, -662],
    [-384, 4.8, -642],
    // Comino: through the shallows of the Blue Lagoon.
    [-344, 3, -617],
    [-308, 1.2, -593],
    [-273, 0, -566],
    [-241, -0.22, -537],
    [-206, 0, -513],
    [-169, 1.6, -499],
    [-129, 3, -487],
    // St Julian's.
    [-91, 3.6, -468],
    [-57, 3.8, -440],
    [-29, 4, -408],
    [-22, 4, -370],
    [-3, 4, -337],
    [31, 4.2, -325],
    [65, 4.4, -310],
    // Sliema.
    [89, 4.4, -280],
    [100, 4.4, -244],
    [105, 4.4, -206],
    [105, 4.9, -169],
    // Over Marsamxett Harbour, up to Valletta.
    [95, 6.8, -132],
    [71, 9.6, -103],
    [36, 12.2, -84],
    [-3, 14.2, -76],
    [-41, 15.6, -65],
    [-67, 16, -40],
    [-64, 16, -10],
    [-36, 16, 0],
  ],
  halfWidth: 5.7,
  shoulder: 0.8,
  ramps: [
    // Off the ferry's bow.
    { at: 0.5196, length: 10, height: 1.9, halfWidth: 5.7, offset: 0 },
  ],
  boostPads: [
    { at: 0.022, offset: 0 },
    { at: 0.262, offset: 1.5 },
    { at: 0.4985, offset: 0 },
    { at: 0.757, offset: 0 },
    { at: 0.944, offset: -1.5 },
  ],
  itemRows: [
    { at: 0.045, count: 4 },
    { at: 0.165, count: 4 },
    { at: 0.29, count: 4 },
    { at: 0.41, count: 4 },
    { at: 0.545, count: 4 },
    { at: 0.72, count: 4 },
    { at: 0.86, count: 4 },
  ],
  theme: {
    sky: 0xffe3c4,
    fog: 0xf3dcc6,
    fogNear: 260,
    fogFar: 1500,
    ground: 0xd8c08a,
    road: 0x8a8378,
    roadLine: 0xffffff,
    offroad: 0xcdb98c,
    curbA: 0xcf142b,
    curbB: 0xffffff,
    barrierA: 0xe3cf9f,
    barrierB: 0xd9c391,
    night: false,
    skyTop: 0x5b9fdc,
    view: { near: 0.3, far: 1900 },
    light: { sun: 0xffe2b8, intensity: 2.5, sky: 0xdbe9ff, ground: 0xc0a878, dir: [70, 45, 30] },
  },
  laps: 2,
  world: 'malta',
  ambience: 'malta',
  seed: 2017,
};

/** Where the sights are along the lap: the point of the road next to each of them. */
export const SIGHTS = {
  triton: [22, 0],
  republic: [105, 2],
  cathedral: [190, 0],
  barrakka: [220, 74],
  angelo: [287, 235],
  marsaxlokk: [316, 353],
  grotto: [150, 451],
  hagarQim: [10, 416],
  dingli: [-150, 432],
  mdina: [-250, 300],
  mosta: [-128, 55],
  popeye: [-300, -93],
  redTower: [-401, -175],
  ferry: [-380, -377],
  ggantija: [-430, -537],
  citadel: [-550, -472],
  window: [-731, -593],
  lagoon: [-241, -537],
  julians: [-22, -372],
  sliema: [104, -215],
} as const satisfies Record<string, readonly [number, number]>;
export type Sight = keyof typeof SIGHTS;
