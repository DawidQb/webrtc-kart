import { type Kit, type Outline } from '../kit';

/**
 * Models at full size, after photographs on Wikimedia Commons. Each works in its own frame:
 * the main front faces -z, the base is at y = 0, sizes in metres.
 */

export const TONES = {
  brick: 0x9a4a39,
  brickLight: 0xb06a50,
  stone: 0xd8cdb6,
  roof: 0x7a4a3d,
  copper: 0x5b9480,
  dark: 0x26292c,
  bronze: 0x3f3d39,
  slate: 0x4a4e52,
} as const;
const T = TONES;

/** A tall pointed window. */
const lancet = (w: number, h: number, x = 0, y = 0): Outline => [
  [x - w / 2, y],
  [x + w / 2, y],
  [x + w / 2, y + h * 0.7],
  [x + w * 0.28, y + h * 0.88],
  [x, y + h],
  [x - w * 0.28, y + h * 0.88],
  [x - w / 2, y + h * 0.7],
];

/** An eight-sided copper spire with a cross on top. */
function spire(k: Kit, r: number, h: number, x: number, y: number, z: number) {
  k.cyl(0.12, r, h, 8, T.copper, x, y, z);
  k.box(0.14, h * 0.12, 0.14, T.dark, x, y + h, z);
  k.box(h * 0.055, 0.14, 0.14, T.dark, x, y + h * 1.075, z);
}

/**
 * The church of the Holy Cross (1902–39): neo-Gothic, red brick, with two 60-metre towers
 * under green copper spires, a long nave, a transept and slim turrets over the crossing.
 */
export function holyCross(k: Kit): void {
  // Nave, aisles, transept, chancel.
  k.box(13, 17, 50, T.brick, 0, 0, -1);
  k.gableRoof(50, 14.4, 10, T.roof, 0, 17, -1, Math.PI / 2);
  k.box(25, 8.4, 34, T.brick, 0, 0, -4);
  k.box(25.8, 0.5, 34.6, T.stone, 0, 8.4, -4);
  for (const sx of [-1, 1]) k.box(5.6, 2.6, 34, T.roof, sx * 9.2, 8.8, -4);
  k.box(36, 16, 12, T.brick, 0, 0, 9);
  k.gableRoof(36.6, 13.4, 9, T.roof, 0, 16, 9);
  k.cyl(6.4, 6.4, 15, 8, T.brick, 0, 0, 25);
  k.cyl(0.2, 7, 9, 8, T.roof, 0, 15, 25);
  // Buttresses, lancets of the aisles and the clerestory.
  for (const sx of [-1, 1])
    k.at(sx * 12.5, 0, 0, sx > 0 ? -Math.PI / 2 : Math.PI / 2, () => {
      for (let i = 0; i < 6; i++) {
        const x = (-18 + i * 5.6) * sx;
        k.box(1, 9.6, 1.5, T.brickLight, x - 2.8, 0, -0.5);
        k.slab(lancet(1.7, 4.8, x, 2.2), 0.16, T.dark, 0, 0, -0.03);
        k.slab(lancet(1.5, 5, x, 10.6), 0.16, T.dark, 0, 0, 5.97);
      }
    });
  // The gables of the transept.
  for (const sx of [-1, 1])
    k.at(sx * 18, 0, 9, sx > 0 ? -Math.PI / 2 : Math.PI / 2, () => {
      k.slab(lancet(4, 10.5, 0, 4.2), 0.2, T.dark, 0, 0, -0.05);
      k.slab(lancet(5.2, 11.8, 0, 3.6), 0.4, T.stone, 0, 0, -0.05, 0, [lancet(4, 10.5, 0, 4.2)]);
      for (const x of [-6, 6]) {
        k.box(1.6, 19, 1.6, T.brickLight, x, 0, 0);
        k.cyl(0.1, 1.1, 4.4, 4, T.copper, x, 19, 0);
      }
    });
  for (const x of [-3.6, 3.6]) {
    k.cyl(1.2, 1.3, 9, 8, T.brickLight, x, 23, 9);
    spire(k, 1.6, 11, x, 32, 9);
  }
  // The front: a gable with a rose window over the portal, between the towers.
  k.box(14, 21, 5, T.brick, 0, 0, -28);
  k.slab(
    [
      [-6.4, 21],
      [6.4, 21],
      [0, 30],
    ],
    2.4,
    T.brick,
    0,
    0,
    -29.2,
  );
  const rose: Outline = Array.from({ length: 16 }, (_, i) => {
    const a = (i / 16) * Math.PI * 2;
    return [Math.cos(a) * 2.7, 15.6 + Math.sin(a) * 2.7];
  });
  k.slab(rose, 0.3, T.stone, 0, 0, -30.6);
  k.slab(
    rose.map(([x, y]) => [x * 0.8, 15.6 + (y - 15.6) * 0.8]),
    0.3,
    T.dark,
    0,
    0,
    -30.7,
  );
  k.slab(lancet(6, 9.4), 1.4, T.stone, 0, 0, -31, 0, [lancet(3.6, 7)]);
  k.slab(lancet(3.6, 7), 0.4, T.dark, 0, 0, -30.6);
  for (const sx of [-1, 1])
    k.at(sx * 10.6, 0, -27.6, 0, () => {
      const a = 8.2;
      k.box(a, 38, a, T.brick);
      for (const y of [9, 20.5, 29.5, 37.6]) k.box(a + 0.6, 0.6, a + 0.6, T.stone, 0, y);
      for (const x of [-1, 1])
        for (const z of [-1, 1]) {
          k.box(1.7, 39.5, 1.7, T.brickLight, (x * a) / 2, 0, (z * a) / 2);
          k.cyl(0.08, 1.15, 5.4, 4, T.copper, (x * a) / 2, 39.5, (z * a) / 2);
        }
      for (let s = 0; s < 4; s++)
        k.at(0, 0, 0, (s * Math.PI) / 2, () => {
          const z = -a / 2 - 0.02;
          k.slab(lancet(1.5, 5.4, 0, 12.5), 0.2, T.dark, 0, 0, z);
          for (const x of [-1.3, 1.3]) {
            k.slab(lancet(1.5, 6, x, 22.4), 0.2, T.dark, 0, 0, z);
            k.slab(lancet(1.5, 6.2, x, 30.8), 0.2, T.dark, 0, 0, z);
          }
          // The gablets at the foot of the spire.
          k.slab(
            [
              [-2.6, 38.2],
              [2.6, 38.2],
              [0, 44],
            ],
            0.7,
            T.brickLight,
            0,
            0,
            z + 0.4,
          );
        });
      spire(k, 4.3, 21, 0, 38.2, 0);
    });
}

/** Kiełek, the wild boar that gave Kielce its name, on his plinth. */
export function boar(k: Kit): void {
  k.box(2.6, 0.5, 1.6, C_GRANITE);
  k.at(0, 0.5, 0, 0, () => {
    for (const x of [-0.55, 0.5])
      for (const z of [-0.18, 0.18]) k.cyl(0.08, 0.06, 0.5, 6, T.bronze, x, 0, z);
    k.box(1.5, 0.62, 0.55, T.bronze, 0, 0.42);
    k.box(0.75, 0.42, 0.44, T.bronze, -0.42, 0.86);
    k.box(0.55, 0.46, 0.42, T.bronze, -0.9, 0.5);
    k.box(0.4, 0.24, 0.24, T.bronze, -1.28, 0.5);
    for (const z of [-0.15, 0.15]) {
      k.box(0.05, 0.16, 0.05, 0xd9d2c0, -1.3, 0.68, z);
      k.box(0.1, 0.2, 0.08, T.bronze, -0.75, 0.94, z);
    }
    k.box(1.1, 0.1, 0.06, T.bronze, -0.2, 1.27);
  });
}
const C_GRANITE = 0x9a9894;

/** The monument of an old round-nosed coach and its passengers, on a wall of slate. */
export function oldBus(k: Kit): void {
  k.box(17, 1.2, 5, T.slate);
  k.at(1.4, 1.2, 0.3, 0, () => {
    k.box(8.2, 1.15, 2.3, T.bronze, 0, 0.45);
    k.box(7.8, 0.75, 2.2, 0x23272a, 0, 1.6);
    for (let i = 0; i < 8; i++) k.box(0.12, 0.78, 2.26, T.bronze, -3.6 + i * 1.03, 1.58);
    k.box(7.9, 0.3, 2.2, T.bronze, 0, 2.34);
    k.box(6.8, 0.16, 1.7, T.bronze, 0, 2.62);
    // The round nose.
    k.cyl(1.12, 1.12, 1.6, 10, T.bronze, -4, 0.45);
    for (const x of [-2.7, 2.5])
      for (const z of [-1.1, 1.1])
        k.slab(
          Array.from({ length: 10 }, (_, i): [number, number] => {
            const a = (i / 10) * Math.PI * 2;
            return [x + Math.cos(a) * 0.48, 0.48 + Math.sin(a) * 0.48];
          }),
          0.2,
          0x1b1d1f,
          0,
          0,
          z,
        );
  });
  const people: [number, number][] = [
    [-5.4, -0.6],
    [-6, 0.2],
    [-5.9, -1.3],
    [-7.4, 0.6],
    [-3.4, -1.7],
    [3.2, -1.6],
    [7, -0.4],
  ];
  for (const [x, z] of people) {
    k.box(0.42, 1.25, 0.3, T.bronze, x, 1.2, z, x);
    k.cyl(0.13, 0.15, 0.32, 6, T.bronze, x, 2.48, z);
  }
}
