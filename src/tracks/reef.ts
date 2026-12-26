import type { TrackDef } from './types';

/** The Blue Hole: the road winds up its wall, once round and a quarter (x is east, -z north). */
export const HOLE = { x: -184, z: 200, r: 36, from: -39.6, to: -5.6, turns: 1.25 } as const;

/** The road in the Blue Hole: in from the west, southwards; out at its northern end, eastwards. */
function spiral(): [number, number, number][] {
  const n = 25;
  return Array.from({ length: n + 1 }, (_, i): [number, number, number] => {
    const f = i / n;
    const a = Math.PI + f * HOLE.turns * Math.PI * 2;
    // Eased at both ends, so that the road does not break.
    const e = f - (0.1 * Math.sin(f * Math.PI * 2)) / (Math.PI * 2);
    return [
      Math.round((HOLE.x + Math.cos(a) * HOLE.r) * 10) / 10,
      Math.round((HOLE.from + (HOLE.to - HOLE.from) * e) * 100) / 100,
      Math.round((HOLE.z + Math.sin(a) * HOLE.r) * 10) / 10,
    ];
  });
}

/**
 * From a sunny coral reef through a kelp forest and a sunken ship down into a trench where only
 * fish and lamps shine, on along the back of a whale, and up the Blue Hole into the light again
 * (y = 0 is the reef, some 25 m below the surface).
 *
 * It is the home of a great colony of clownfish: schools of them swim round the lap and carry
 * along whoever drives through them, and others hold the lanterns that show the way in the dark.
 * On the last lap it is the night of the year on which the corals spawn.
 */
export const reef: TrackDef = {
  id: 'reef',
  points: [
    // The reef.
    [0, 0, 0],
    [30, 0, 0],
    [60, 0.3, 2],
    [90, 1, 10],
    [118, 2, 24],
    [146, 2.4, 34],
    [176, 2, 32],
    [204, 1, 20],
    [232, 0, 10],
    [262, -0.5, 12],
    [290, -1.5, 24],
    [313, -3, 44],
    // The kelp forest.
    [328, -5.5, 70],
    [334, -8.7, 98],
    [336, -12, 126],
    // The sunken ship.
    [337, -14.6, 151],
    [337, -16.2, 176],
    [337, -17.4, 201],
    [337, -18.6, 226],
    [337, -20.4, 251],
    // The edge of the reef: a wall on the right, nothing on the left.
    [331, -23.3, 278],
    [317, -26.6, 302],
    [296, -29.8, 321],
    [270, -33, 335],
    [242, -36.2, 346],
    [214, -39.2, 355],
    [187, -41.8, 366],
    // The trench.
    [161, -43.6, 379],
    [135, -44.8, 391],
    [108, -45.4, 396],
    [81, -45.6, 390],
    [56, -45.6, 377],
    [30, -45.6, 366],
    [2, -45.6, 362],
    [-26, -45.6, 366],
    [-52, -45.6, 376],
    [-78, -45.4, 381],
    [-104, -44.6, 379],
    // The whale.
    [-130, -43.2, 371],
    [-154, -41.9, 358],
    [-175, -41, 341],
    [-192, -40.4, 320],
    [-205, -40.1, 297],
    [-213.5, -40, 272],
    [-218, -40, 248],
    [-220, -39.9, 224],
    ...spiral(),
    // The garden of anemones.
    [-157, -3.4, 162.5],
    [-130, -1.6, 155],
    [-107, -0.6, 139],
    [-93, -0.1, 115],
    [-88, 0, 88],
    [-86, 0, 60],
    [-76, 0, 34],
    [-57, 0, 14],
    [-31, 0, 2.5],
  ],
  halfWidth: 6.5,
  shoulder: 2,
  ramps: [{ at: 0.128, length: 8, height: 1.5, halfWidth: 3.2, offset: 1.5 }],
  boostPads: [
    { at: 0.055, offset: -2.5 },
    { at: 0.212, offset: 0 },
    { at: 0.395, offset: 2 },
    { at: 0.533, offset: -2 },
    { at: 0.86, offset: 0 },
  ],
  itemRows: [
    { at: 0.09, count: 4 },
    { at: 0.185, count: 4 },
    { at: 0.3, count: 4 },
    { at: 0.45, count: 4 },
    { at: 0.62, count: 4 },
    { at: 0.75, count: 4 },
    { at: 0.92, count: 4 },
  ],
  theme: {
    sky: 0x2aa3bd,
    skyTop: 0x8fe6ee,
    fog: 0x2aa3bd,
    fogNear: 18,
    fogFar: 170,
    ground: 0xe6d5a2,
    road: 0xe9d9a8,
    roadLine: 0xffffff,
    offroad: 0xcdb88a,
    curbA: 0xff7a1a,
    curbB: 0xffffff,
    barrierA: 0xff7a1a,
    barrierB: 0xffffff,
    night: false,
    view: { near: 0.2, far: 320 },
    light: { sun: 0xe8fff4, intensity: 2.2, sky: 0xbff4ff, ground: 0x4f8f8a, dir: [30, 100, 24] },
  },
  laps: 3,
  ambience: 'reef',
  world: 'reef',
  seed: 1758,
};
