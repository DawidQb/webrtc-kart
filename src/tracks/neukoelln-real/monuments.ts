import type { Kit, Outline } from '../kit';

/**
 * Models at full size, after photographs on Wikimedia Commons. Each works in its own frame:
 * the main front faces -z, the base is at y = 0, sizes in metres.
 */

export const TONES = {
  brick: 0xc0684f,
  brickDark: 0x9c4f3c,
  roof: 0x5e4038,
  copper: 0x6fae9c,
  gold: 0xd9a531,
  stone: 0xb9b2a4,
  sett: 0x8f8980,
  dark: 0x26292c,
  white: 0xf1efe8,
  lead: 0x76828a,
  bronze: 0x4d5a50,
} as const;
const T = TONES;

/** A round-headed window. */
const arch = (w: number, h: number, x = 0, y = 0): Outline => {
  const r = w / 2;
  const top: Outline = Array.from({ length: 7 }, (_, i) => {
    const a = (i / 6) * Math.PI;
    return [x + Math.cos(a) * r, y + h - r + Math.sin(a) * r];
  });
  return [[x - r, y], [x + r, y], ...top];
};

/** One of the two dancers, in gold: `s` is the side they stand on. */
function dancer(k: Kit, s: 1 | -1): void {
  k.at(s * 0.32, 0, 0, s * 0.5, () => {
    // One leg planted, the other flung back.
    k.box(0.17, 1.02, 0.19, T.gold, 0, 0, 0);
    k.box(0.16, 0.6, 0.17, T.gold, s * 0.2, 0.52, 0.12, 0.3);
    k.box(0.14, 0.15, 0.62, T.gold, s * 0.24, 0.42, 0.42);
    // The skirt or trousers, the body, the head.
    k.cyl(0.21, s > 0 ? 0.42 : 0.26, 0.45, 10, T.gold, 0, 0.82, 0);
    k.cyl(0.29, 0.2, 0.66, 10, T.gold, 0, 1.22, 0);
    k.cyl(0.15, 0.16, 0.34, 8, T.gold, -s * 0.05, 1.94, 0);
    // Arms: one round the partner, one up in the air.
    k.box(0.62, 0.13, 0.14, T.gold, -s * 0.36, 1.6, -0.06);
    k.box(0.13, 0.78, 0.13, T.gold, s * 0.36, 1.72, 0);
    k.box(0.3, 0.13, 0.13, T.gold, s * 0.24, 1.68, 0);
  });
}

/** "Das tanzende Paar" (Joachim Schmettau, 1985): it once turned to music on the hour. */
export function dancers(k: Kit): void {
  for (let i = 0; i < 3; i++) k.cyl(3.1 - i * 0.42, 3.1 - i * 0.42, 0.2, 24, T.sett, 0, i * 0.2);
  k.box(1.9, 2.1, 1.9, T.stone, 0, 0.6);
  k.box(2.1, 0.14, 2.1, T.sett, 0, 2.7);
  k.box(1.55, 1.75, 1.55, T.stone, 0, 2.84);
  k.box(1.7, 0.12, 1.7, T.sett, 0, 4.59);
  k.cyl(0.62, 0.66, 1.75, 20, T.stone, 0, 4.7);
  k.cyl(0.74, 0.74, 0.14, 20, T.sett, 0, 6.45);
  k.at(0, 6.6, 0, 0.4, () => {
    dancer(k, 1);
    dancer(k, -1);
  });
}

/** Fritz-Reuter-Brunnen on Reuterplatz: a bowl on a round basin, before a long arbour. */
export function reuterFountain(k: Kit): void {
  const stone = 0xd2c6ae;
  k.cyl(3.6, 3.7, 0.75, 28, stone, 0, 0, 0);
  k.cyl(3.2, 3.2, 0.06, 28, 0x9cc0cc, 0, 0.72, 0);
  k.lathe(
    [
      [0.5, 0.7],
      [0.42, 1.2],
      [1.7, 1.75],
      [1.75, 1.9],
      [0.35, 1.9],
      [0.3, 3.4],
      [0.42, 3.5],
    ],
    20,
    stone,
  );
  k.box(0.4, 0.95, 0.4, T.bronze, 0, 3.5, 0);
  k.cyl(0.14, 0.16, 0.3, 8, T.bronze, 0, 4.45, 0);
  const green = 0x7fa595;
  const n = 26;
  const [r0, r1] = [11, 13.4];
  const at = (i: number, r: number): [number, number] => {
    const a = Math.PI * (0.06 + (0.88 * i) / n);
    return [Math.cos(a) * r, Math.sin(a) * r];
  };
  for (let i = 0; i <= n; i++) {
    for (const r of [r0, r1]) {
      const [x, z] = at(i, r);
      if (i % 2 === 0) k.box(0.12, 2.6, 0.12, green, x, 0, z);
      if (i < n) {
        const [u, w] = at(i + 1, r);
        const a = -Math.atan2(w - z, u - x);
        for (const y of [0.9, 1.8, 2.6])
          k.box(Math.hypot(u - x, w - z), 0.08, 0.08, green, (x + u) / 2, y, (z + w) / 2, a);
      }
    }
    // The vaulted trellis on top.
    const [x, z] = at(i, (r0 + r1) / 2);
    const a = -Math.atan2(z, x);
    k.box(1.5, 0.07, 0.07, green, x, 3.35, z, a);
    for (const s of [-1, 1]) {
      const [u, w] = at(i, (r0 + r1) / 2 + s * 0.95);
      k.box(0.7, 0.07, 0.07, green, u, 3.02, w, a);
    }
  }
}

/** Genezarethkirche (1905): red brick, a cross plan, and a broad tower that lost its spire. */
export function genezareth(k: Kit): void {
  const roof = T.roof;
  k.box(14, 13.5, 34, T.brick, 0, 0, 1);
  k.gableRoof(34, 14.6, 10.5, roof, 0, 13.5, 1, Math.PI / 2);
  k.box(34, 13.5, 13, T.brick, 0, 0, 3);
  k.gableRoof(34.4, 13.6, 10, roof, 0, 13.5, 3);
  // The gable ends, stepping above the roofs.
  k.slab(
    [
      [-7.4, 0],
      [7.4, 0],
      [7.4, 14],
      [0, 25.4],
      [-7.4, 14],
    ],
    0.8,
    T.brick,
    0,
    0,
    -16.2,
  );
  for (const s of [-1, 1])
    k.at(s * 17.2, 0, 3, s > 0 ? -Math.PI / 2 : Math.PI / 2, () => {
      k.slab(
        [
          [-6.9, 0],
          [6.9, 0],
          [6.9, 14],
          [0, 24.6],
          [-6.9, 14],
        ],
        0.8,
        T.brick,
      );
      for (const x of [-3.2, 0, 3.2])
        k.slab(arch(1.6, x ? 7 : 8.6, x, 4), 0.2, T.dark, 0, 0, -0.48);
    });
  // The tower over the crossing: two sound holes a side, a low roof since the war.
  k.box(11.5, 30, 11.5, T.brick, 0, 0, 3);
  for (let i = 0; i < 4; i++)
    k.at(0, 0, 3, (i * Math.PI) / 2, () => {
      for (const x of [-2, 2]) {
        k.slab(arch(1.9, 4.6, x, 23.4), 0.2, T.dark, 0, 0, -5.86);
        k.box(2.6, 0.3, 0.3, T.brickDark, x, 23, -5.8);
      }
      for (const x of [-5.4, 5.4]) k.box(1.2, 29, 0.7, T.brickDark, x, 0, -5.8);
      k.box(12.3, 0.8, 0.5, T.brickDark, 0, 29.3, -5.8);
    });
  k.pyramid(12, 12, 3, roof, 0, 30, 3);
  // The front: a round window above tall lancets, turrets at the corners.
  k.slab(
    Array.from({ length: 16 }, (_, i): [number, number] => {
      const a = (i / 16) * Math.PI * 2;
      return [Math.cos(a) * 2.1, 15.6 + Math.sin(a) * 2.1];
    }),
    0.2,
    T.dark,
    0,
    0,
    -16.68,
  );
  for (const x of [-2.6, -0.9, 0.9, 2.6]) k.slab(arch(1.2, 7.6, x, 4.6), 0.2, T.dark, 0, 0, -16.68);
  for (const s of [-1, 1]) {
    k.slab(arch(1.1, 7, s * 5.2, 4.6), 0.2, T.dark, 0, 0, -16.68);
    k.cyl(2.6, 2.6, 9.5, 8, T.brick, s * 9.2, 0, -12);
    k.cyl(0.1, 3, 6, 8, T.lead, s * 9.2, 9.5, -12);
  }
  // The apse.
  k.cyl(7, 7, 12.5, 8, T.brick, 0, 0, 18);
  k.cyl(0.2, 7.6, 7.5, 8, roof, 0, 12.5, 18);
  for (let i = 0; i < 4; i++) {
    const a = Math.PI * (0.125 + i * 0.25);
    k.at(Math.cos(a) * 6.55, 0, 18 + Math.sin(a) * 6.55, -a - Math.PI / 2, () =>
      k.slab(arch(1.7, 6.4, 0, 4.2), 0.3, 0x3f6f8f),
    );
  }
  // The glazed café and parish hall of 2007.
  k.box(16, 4.2, 7, 0x59666d, 0, 0, -20);
  k.box(16.8, 0.4, 8, T.white, 0, 4.2, -20);
}

/** Bethlehemskirche on Richardplatz: a village church, its slate tower with a curved cap. */
export function bethlehem(k: Kit): void {
  const wall = 0xe6e0cc;
  const tiles = 0xb35a3c;
  const slate = 0x62696e;
  k.box(9, 6.2, 21, wall, 0, 0, 4);
  k.gableRoof(21, 10, 7, tiles, 0, 6.2, 4, Math.PI / 2);
  k.cyl(4.4, 4.4, 5.8, 6, wall, 0, 0, 14.5);
  k.cyl(0.2, 5, 5.6, 6, tiles, 0, 5.8, 14.5);
  k.box(10.6, 6.6, 9, wall, 0, 0, -10);
  k.pyramid(11.6, 10, 9.5, tiles, 0, 6.6, -10);
  k.box(4.9, 10.5, 4.9, slate, 0, 8.5, -10);
  k.box(5.4, 0.35, 5.4, 0x474d51, 0, 19, -10);
  // The cap: two bends and a lantern.
  k.cyl(2.2, 3.7, 1.9, 4, slate, 0, 19.3, -10);
  k.cyl(0.5, 2.2, 1.1, 4, slate, 0, 21.2, -10);
  k.cyl(0.45, 0.45, 0.9, 8, 0xb9c4c4, 0, 22.2, -10);
  k.cyl(0.05, 0.6, 1, 8, slate, 0, 23.1, -10);
  k.box(0.07, 1.7, 0.07, T.gold, 0, 24, -10);
  for (let i = 0; i < 4; i++)
    k.at(0, 0, -10, (i * Math.PI) / 2, () => {
      k.slab(arch(1.3, 2, 0, 12.6), 0.1, T.dark, 0, 0, -2.47);
      const dial = Array.from({ length: 16 }, (_, j): [number, number] => {
        const a = (j / 16) * Math.PI * 2;
        return [Math.cos(a) * 0.85, 17.2 + Math.sin(a) * 0.85];
      });
      k.slab(dial, 0.1, T.white, 0, 0, -2.5);
      k.box(0.1, 0.7, 0.06, T.dark, 0, 17.2, -2.57);
      k.box(0.5, 0.1, 0.06, T.dark, 0.25, 17.15, -2.57);
    });
  k.slab(arch(1.7, 2.9), 0.2, 0x4b3527, 0, 0, -14.55);
  for (const s of [-1, 1])
    for (let i = 0; i < 4; i++)
      k.at(s * 4.55, 0, -2 + i * 4.4, s > 0 ? -Math.PI / 2 : Math.PI / 2, () =>
        k.slab(arch(1.2, 3, 0, 2), 0.12, T.dark),
      );
}

/** Şehitlik-Moschee (1999–2005): a domed prayer hall in the Ottoman style, two minarets. */
export function mosque(k: Kit): void {
  const w = T.white;
  k.box(19, 9.4, 18, w, 0, 0, 1);
  k.box(19.6, 0.5, 18.6, 0xdad7cc, 0, 9.4, 1);
  // Four round arches full of small windows carry the drum.
  for (let i = 0; i < 4; i++)
    k.at(0, 0, 1, (i * Math.PI) / 2, () => {
      const half: Outline = Array.from({ length: 13 }, (_, j) => {
        const a = (j / 12) * Math.PI;
        return [Math.cos(a) * 6.6, 8 + Math.sin(a) * 5.4];
      });
      k.slab(half, 1.2, w, 0, 0, -9);
      const inner: Outline = Array.from({ length: 13 }, (_, j) => {
        const a = (j / 12) * Math.PI;
        return [Math.cos(a) * 4.9, 8.2 + Math.sin(a) * 3.9];
      });
      k.slab(inner, 0.16, 0x4d5a60, 0, 0, -9.68);
      for (const x of [-3, -1, 1, 3]) k.slab(arch(1, 2.6, x, 4.2), 0.16, 0x4d5a60, 0, 0, -9.6);
      for (const x of [-2.4, 0, 2.4]) k.box(0.22, 3.6, 0.22, w, x, 8.2, -9.7);
      // Little domes over the corners.
      k.at(7.4, 9.8, -7.4, 0, () => {
        k.cyl(1.9, 1.9, 1.1, 8, w);
        k.lathe(
          [
            [2, 1.1],
            [1.6, 2.2],
            [0.8, 2.9],
            [0.05, 3.1],
          ],
          12,
          T.lead,
        );
      });
    });
  k.cyl(7.6, 7.9, 3.4, 20, w, 0, 11.6, 1);
  for (let i = 0; i < 20; i++) {
    const a = ((i + 0.5) / 20) * Math.PI * 2;
    k.box(
      0.9,
      1.9,
      0.12,
      0x4d5a60,
      Math.cos(a) * 7.68,
      12.4,
      1 + Math.sin(a) * 7.68,
      Math.PI / 2 - a,
    );
  }
  const dome = Array.from({ length: 9 }, (_, i): [number, number] => {
    const a = (i / 8) * (Math.PI / 2);
    return [Math.max(0.05, Math.cos(a) * 7.9), 15 + Math.sin(a) * 6.3];
  });
  k.lathe(dome, 28, T.lead, 0, 0, 1);
  k.cyl(0.05, 0.22, 2.2, 6, T.gold, 0, 21.2, 1);
  // The porch: five small domes on columns, a wide wooden eave.
  k.box(19, 0.6, 5.4, w, 0, 6, -11);
  k.box(21.5, 0.3, 7.6, T.lead, 0, 6.6, -11.4);
  for (let i = 0; i < 6; i++) k.cyl(0.26, 0.3, 6, 10, w, -9 + i * 3.6, 0, -13.2);
  for (let i = 0; i < 5; i++)
    k.lathe(
      [
        [1.7, 6.9],
        [1.3, 7.7],
        [0.6, 8.2],
        [0.05, 8.3],
      ],
      12,
      T.lead,
      -7.2 + i * 3.6,
      0,
      -11,
    );
  k.slab(arch(2, 3.6), 0.2, 0x6b4a34, 0, 0, -8.15);
  for (let i = 0; i < 5; i++) k.box(12, 0.18 * (5 - i), 0.4, T.stone, 0, 0, -13.8 - i * 0.4);
  // Minarets of 37 m, each with two balconies and a dark pointed cap.
  for (const s of [-1, 1])
    k.at(s * 13.4, 0, -7.5, 0, () => {
      k.box(3.4, 10, 3.4, w);
      k.cyl(1.25, 2.2, 1.8, 12, w, 0, 10);
      k.cyl(1.15, 1.25, 17.4, 14, w, 0, 11.8);
      for (const y of [18.4, 24.4]) {
        k.cyl(1.95, 1.2, 1, 14, 0xe0ddd2, 0, y);
        k.cyl(1.95, 1.95, 0.9, 14, w, 0, y + 1);
      }
      k.cyl(0.08, 1.35, 7, 14, 0x4d565c, 0, 29.2);
      k.cyl(0.04, 0.1, 1.2, 6, T.gold, 0, 36.1);
    });
}
