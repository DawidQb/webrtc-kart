import type { TrackDef } from './types';

/**
 * Coastal Circuit: sunny seaside track.
 * Start straight → wide right-hand sweeper → hilly S-curves along the back →
 * hairpin → jump straight → final bends back to the line.
 */
export const coastal: TrackDef = {
  id: 'coastal',
  points: [
    [0, 0, 0],
    [70, 0, 0],
    [140, 0, -4],
    [185, 0, -25],
    [205, 1, -70],
    [190, 2, -120],
    [150, 3, -145],
    [100, 4, -142],
    [60, 5, -164],
    [18, 6, -142],
    [-25, 5, -164],
    [-70, 4, -146],
    [-115, 3, -158],
    [-155, 2, -152],
    [-172, 1, -130],
    [-160, 0, -108],
    [-125, 0, -102],
    [-85, 0, -100],
    [-60, 0, -75],
    [-58, 0, -40],
    [-40, 0, -10],
  ],
  halfWidth: 7,
  shoulder: 6,
  ramps: [{ at: 0.81, length: 9, height: 1.3, halfWidth: 3, offset: 0 }],
  boostPads: [
    { at: 0.08, offset: 2.5 },
    { at: 0.44, offset: -2 },
  ],
  itemRows: [
    { at: 0.2, count: 4 },
    { at: 0.62, count: 4 },
  ],
  theme: {
    sky: 0x8fd3ff,
    fog: 0xbfe6ff,
    fogNear: 150,
    fogFar: 600,
    ground: 0x6cbf4a,
    road: 0x5a5d66,
    roadLine: 0xf2f2f2,
    offroad: 0x8cc152,
    curbA: 0xe53935,
    curbB: 0xffffff,
    barrierA: 0x1e88e5,
    barrierB: 0xffffff,
    night: false,
  },
  seed: 1337,
};
