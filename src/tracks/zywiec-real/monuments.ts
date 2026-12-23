import { arch, Kit, rect, type Outline } from '../kit';

/**
 * Żywiec's landmarks at full size, modelled after photographs on Wikimedia Commons. Each
 * works in its own frame: the main front faces -z, the base is at y = 0, sizes in metres.
 */

export const TONES = {
  pink: 0xf0cdbf,
  trim: 0xf5f1e8,
  white: 0xf3f0e6,
  cream: 0xefe6cf,
  glass: 0x364352,
  door: 0x4a3426,
  stone: 0xaaa69c,
  stoneDark: 0x918d84,
  sand: 0xdcc6a2,
  tiles: 0xc4643f,
  copper: 0x6fa98c,
  copperDark: 0x4f8069,
  shingle: 0x6a5040,
  iron: 0x23282b,
  dome: 0x7d8786,
  dial: 0xb5503c,
} as const;
const T = TONES;

/** A window in a front facing -z at depth z, with a raised white surround. */
function win(k: Kit, x: number, y: number, w: number, h: number, z: number, round = true) {
  const f: (w: number, h: number, y: number) => Outline = (a, b, c) =>
    round ? arch(a, b, x, c) : rect(a, b, x, c);
  k.slab(f(w, h, y), 0.08, T.glass, 0, 0, z - 0.02);
  k.slab(f(w + 0.44, h + 0.24, y - 0.12), 0.2, T.trim, 0, 0, z - 0.05, 0, [f(w, h, y)]);
  k.box(0.07, h - 0.1, 0.1, T.trim, x, y, z - 0.05);
}

/** Runs fn for each of the four sides of a w × d plan, in a frame where it faces -z. */
function sides(w: number, d: number, k: Kit, fn: (len: number, z: number, i: number) => void) {
  [0, Math.PI, -Math.PI / 2, Math.PI / 2].forEach((ry, i) =>
    k.at(0, 0, 0, ry, () => (i < 2 ? fn(w, -d / 2, i) : fn(d, -w / 2, i))),
  );
}

/** White corner stones up a w × d block, from y0 to y1. */
function quoins(k: Kit, w: number, d: number, y0: number, y1: number, hex: number) {
  k.detail(() => {
    for (let y = y0, i = 0; y < y1 - 0.3; y += 0.62, i++)
      for (const sx of [-1, 1])
        for (const sz of [-1, 1]) {
          const a = i % 2 ? 1.05 : 0.65;
          k.box(a, 0.5, 0.12, hex, (sx * (w - a)) / 2, y, (sz * (d + 0.06)) / 2);
          k.box(0.12, 0.5, a, hex, (sx * (w + 0.06)) / 2, y, (sz * (d - a)) / 2);
        }
  });
}

/**
 * The town hall: pink with white stonework. Two broad side towers under round gables, and
 * between them three great arched windows over the door.
 */
export function townHall(k: Kit): void {
  const w = 22.6;
  const tw = 7.1;
  const d = 25;
  k.box(w + 0.3, 1, d, T.stone);
  k.box(w - 1, 14.4, d - 1, T.pink, 0, 0.6, 0.4);
  k.box(w - 1.4, 0.2, d - 1.4, T.dome, 0, 15, 0.4);
  for (const sx of [-1, 1])
    k.at((sx * (w - tw)) / 2, 0, -d / 2 + 4, 0, () => {
      const z = -4;
      k.box(tw, 16.2, 8, T.pink, 0, 0.8);
      quoins(k, tw, 8, 1, 16.6, T.trim);
      k.box(tw + 0.7, 0.5, 8.7, T.trim, 0, 16.6);
      k.box(tw + 1.1, 0.18, 9.1, T.iron, 0, 17.1);
      // The round gable with its emblem.
      k.slab(arch(3.4, 2.7, 0, 17), 1.4, T.trim, 0, 0, z + 0.7);
      k.slab(arch(3.8, 2.9, 0, 17), 1.7, T.dome, 0, 0, z + 0.9);
      k.slab(arch(2, 1.7, 0, 17.4), 0.1, T.pink, 0, 0, z - 0.04);
      for (const x of [-0.95, 0.95]) {
        win(k, x, 1.9, 1.15, 2.5, z);
        win(k, x, 6.2, 1.25, 2.8, z);
      }
      for (const x of [-1.45, 0, 1.45]) {
        win(k, x, 11, 1, 2.4, z);
        k.slab(arch(0.5, 0.5, x, 14.8), 0.1, T.glass, 0, 0, z - 0.03);
      }
      for (const y of [5.1, 10]) k.box(tw + 0.3, 0.3, 8.3, T.trim, 0, y);
    });
  const z = -d / 2 + 0.9;
  for (const x of [-2.75, 0, 2.75]) {
    win(k, x, 6.4, 1.85, 5.4, z);
    k.slab(arch(0.8, 0.8, x, 13), 0.12, T.trim, 0, 0, z - 0.04);
    if (x) win(k, x, 1.8, 1.2, 2.6, z);
  }
  k.slab(arch(2.4, 4, 0, 0.6), 0.1, T.door, 0, 0, z - 0.03);
  k.slab(arch(3.3, 4.6, 0, 0.6), 0.24, T.trim, 0, 0, z - 0.06, 0, [arch(2.4, 4, 0, 0.6)]);
  k.box(w - 2 * tw, 0.3, 0.4, T.trim, 0, 5.5, z);
  k.box(w - 2 * tw, 0.5, 0.7, T.trim, 0, 14.6, z);
  k.cyl(0.05, 0.07, 6, 6, T.trim, 0, 15, -d / 2 + 2);
  k.box(1.7, 0.5, 0.04, 0xf5f5f2, 0.9, 20.4, -d / 2 + 2);
  k.box(1.7, 0.5, 0.04, 0xc8202f, 0.9, 19.9, -d / 2 + 2);
  // The sides and back: plain rows of windows.
  sides(w - 1, d - 1, k, (len, depth, i) => {
    if (i === 0) return;
    for (let x = -len / 2 + 2.2; x < len / 2 - 1; x += 3.1)
      for (const y of [1.9, 6.4, 11])
        win(k, x + (i > 1 ? 0 : 0.2), y, 1.2, 2.3, depth + 0.4 * (i === 1 ? 1 : 0));
  });
}

/** The stone bell tower of 1724: rough grey stone, a pale belfry, a swept roof of red tiles. */
export function bellTower(k: Kit): void {
  const w = 12;
  const at = (y: number) => w - y * 0.055;
  k.box(w + 0.5, 1, w + 0.5, T.stoneDark);
  for (const [y0, y1] of [
    [0.9, 4.6],
    [4.6, 9.2],
    [9.2, 13.6],
  ]) {
    k.box(at(y0), y1 - y0, at(y0), T.stone, 0, y0);
    k.box(at(y1) + 0.35, 0.22, at(y1) + 0.35, T.stoneDark, 0, y1 - 0.1);
  }
  k.box(11.7, 3.5, 11.7, T.cream, 0, 13.7);
  k.box(12.6, 0.3, 12.6, T.trim, 0, 17.1);
  sides(11.7, 11.7, k, (_l, z) => {
    k.slab(arch(1.7, 2.1, 0, 14.4), 0.1, T.iron, 0, 0, z - 0.03);
    k.slab(arch(2.2, 2.4, 0, 14.3), 0.2, T.trim, 0, 0, z - 0.05, 0, [arch(1.7, 2.1, 0, 14.4)]);
    for (const y of [6.4, 11]) k.slab(arch(0.7, 1.2, 0, y), 0.1, T.iron, 0, 0, z - 0.08);
  });
  k.slab(arch(1.8, 3, 0, 0.3), 0.3, T.door, 0, 0, -w / 2 - 0.15);
  // The roof flares at its foot.
  frustum(k, 13.8, 11, 1.4, T.tiles, 17.4);
  frustum(k, 11, 0.4, 8.2, T.tiles, 18.8);
  k.cyl(0.06, 0.09, 1.6, 5, T.iron, 0, 26.8);
}

/** A square roof stage from width a up to width b. */
function frustum(k: Kit, a: number, b: number, h: number, hex: number, y: number, seg = 4) {
  const s = seg === 4 ? Math.SQRT1_2 : 0.5 / Math.cos(Math.PI / seg);
  k.at(0, 0, 0, Math.PI / seg, () => k.cyl(b * s, a * s, h, seg, hex, 0, y));
}

/**
 * The co-cathedral: a white nave under a steep tiled roof, chapels with grey domes, and the
 * tall clock tower with its arcaded gallery and green copper helmet. The tower stands in front.
 */
export function coCathedral(k: Kit): void {
  const w = 14;
  const len = 34;
  const z0 = -17;
  // Nave and the lower, polygonal chancel behind it.
  k.box(w, 12, len, T.white, 0, 0, z0 + len / 2);
  k.gableRoof(len + 0.4, w + 1.2, 9.5, T.tiles, 0, 12, z0 + len / 2, Math.PI / 2);
  k.box(10.5, 11, 9, T.white, 0, 0, z0 + len + 4.5);
  k.gableRoof(9, 11.6, 7, T.tiles, 0, 11, z0 + len + 4.5, Math.PI / 2);
  k.cyl(5.6, 5.6, 11, 8, T.white, 0, 0, z0 + len + 9);
  k.cyl(0.1, 6.2, 7, 8, T.tiles, 0, 11, z0 + len + 9);
  // The stepped gable between nave and tower.
  for (let i = 0; i < 6; i++) k.box(w + 0.6 - i * 2.4, 1.75, 0.7, T.white, 0, 12 + i * 1.7, z0);
  // Buttresses and tall windows.
  for (const sx of [-1, 1])
    for (let i = 0; i < 6; i++) {
      const z = z0 + 3 + i * 5.6;
      k.box(1.5, 9, 1, T.white, sx * (w / 2 + 0.6), 0, z);
      k.at(sx * (w / 2), 0, z + 2.8, sx > 0 ? -Math.PI / 2 : Math.PI / 2, () =>
        win(k, 0, 4, 1.6, 5.6, 0),
      );
    }
  // Domed chapels.
  for (const [x, z] of [
    [-11, z0 + 12],
    [11, z0 + 17],
  ]) {
    k.box(8, 7, 8, T.white, x, 0, z);
    k.box(8.6, 0.4, 8.6, T.dome, x, 7, z);
    k.cyl(3.4, 3.4, 2.4, 14, T.white, x, 7.4, z);
    k.lathe(
      Array.from({ length: 8 }, (_, i) => [
        3.7 * Math.cos((i / 7) * 1.5),
        3 * Math.sin((i / 7) * 1.57),
      ]),
      14,
      T.dome,
      x,
      9.8,
      z,
    );
    k.cyl(0.35, 0.45, 1.3, 8, T.copper, x, 12.6, z);
  }
  // The ridge turret.
  k.at(0, 20.5, z0 + 20, 0, () => {
    k.cyl(0.9, 1.1, 2.4, 8, T.copperDark);
    k.cyl(0.35, 1.2, 1.2, 8, T.copperDark, 0, 2.4);
    k.cyl(0.05, 0.4, 2.6, 8, T.copperDark, 0, 3.6);
  });
  // The tower.
  k.at(0, 0, z0 - 4.2, 0, () => {
    const a = 8.6;
    k.box(a + 0.5, 1.2, a + 0.5, T.stone);
    k.box(a, 24.6, a, T.white);
    for (const y of [9, 16.4, 24.4]) k.box(a + 0.5, 0.4, a + 0.5, T.trim, 0, y);
    // The gallery: a core with arches on columns round it.
    k.box(a - 2.4, 4.4, a - 2.4, T.cream, 0, 24.8);
    sides(a, a, k, (l, z, i) => {
      const holes = [-1, 0, 1].map((c) => arch(1.75, 3, c * 2.3, 25.6));
      k.slab(rect(l, 4.4, 0, 24.8), 0.5, T.white, 0, 0, z + 0.25, 0, holes);
      k.slab(arch(1.1, 2.4, 0, 18.2), 0.1, T.iron, 0, 0, z - 0.03);
      k.slab(arch(1, 2, 0, 11.6), 0.1, T.iron, 0, 0, z - 0.03);
      if (i === 0) k.slab(arch(2.4, 4.4, 0, 0.6), 0.16, T.door, 0, 0, z - 0.05);
      const dial: Outline = Array.from({ length: 20 }, (_, q) => {
        const an = (q / 20) * Math.PI * 2;
        return [Math.cos(an) * 1.25, 22.4 + Math.sin(an) * 1.25];
      });
      k.slab(dial, 0.16, T.dial, 0, 0, z - 0.06);
      k.box(0.12, 1, 0.06, T.trim, 0, 22.4, z - 0.17);
      k.box(0.7, 0.12, 0.06, T.trim, 0.3, 22.34, z - 0.17);
    });
    // Helmet: a flared copper roof, an open lantern, a small onion and the spire.
    frustum(k, a + 1.4, a - 1.2, 0.9, T.copper, 29.2);
    frustum(k, a - 1.2, 4.6, 2, T.copper, 30.1);
    k.cyl(1.5, 1.5, 3.4, 8, T.iron, 0, 32.1);
    for (let i = 0; i < 8; i++) {
      const an = ((i + 0.5) / 8) * Math.PI * 2;
      k.box(0.36, 3.4, 0.36, T.copperDark, Math.cos(an) * 1.95, 32.1, Math.sin(an) * 1.95, -an);
    }
    k.cyl(2, 2.6, 0.5, 8, T.copper, 0, 35.5);
    k.lathe(
      [
        [2, 0],
        [1.9, 0.7],
        [1.2, 1.5],
        [0.5, 2.1],
        [0.42, 3],
        [0.55, 3.4],
        [0.2, 4.2],
        [0.03, 6.6],
      ],
      8,
      T.copper,
      0,
      36,
    );
    k.box(0.1, 1.5, 0.1, T.iron, 0, 42.2);
    k.box(0.8, 0.1, 0.1, T.iron, 0, 42.9);
  });
}

/**
 * The Old Castle: a pale neo-Gothic front of three storeys of arched windows, a gabled middle
 * with the gate, and a square battlemented tower at its northern end (-x). Behind the front,
 * the wings round the arcaded courtyard.
 */
export function oldCastle(k: Kit): void {
  const len = 44;
  const h = 13.2;
  const wing = 11;
  // Four wings round the courtyard, with low copper roofs.
  k.box(len, h, wing, T.white, 0, 0, wing / 2);
  k.hipRoof(len + 0.8, wing + 0.8, 2, T.dome, 0, h + 0.5, wing / 2);
  k.box(len, h - 1, wing, T.white, 0, 0, 36 - wing / 2);
  k.hipRoof(len + 0.8, wing + 0.8, 2, T.dome, 0, h - 0.5, 36 - wing / 2);
  for (const sx of [-1, 1]) {
    k.box(wing, h - 0.6, 15, T.white, sx * (len / 2 - wing / 2), 0, 18);
    k.hipRoof(wing + 0.8, 18, 1.9, T.dome, sx * (len / 2 - wing / 2), h, 18);
  }
  k.box(len + 0.8, 0.5, wing + 0.8, T.trim, 0, h, wing / 2);
  k.box(len + 0.3, 0.8, wing + 0.6, T.stone, 0, 0, wing / 2);
  // The long sides, north and south.
  for (const sx of [-1, 1])
    k.at((sx * len) / 2, 0, 18, sx > 0 ? -Math.PI / 2 : Math.PI / 2, () => {
      for (let i = 0; i < 9; i++)
        for (const y of [1.4, 5.5, 9.3]) win(k, -14.4 + i * 3.6, y, 1.2, 2.3, 0);
    });
  // Front windows; the gate bay in the middle, stepped forward under a curved gable.
  for (let i = 0; i < 13; i++) {
    const x = -len / 2 + 2.4 + i * 3.27;
    if (Math.abs(x) < 4) continue;
    for (const y of [1.4, 5.5, 9.3]) win(k, x, y, 1.25, 2.4, 0);
  }
  k.detail(() => {
    // The little arches under the eaves.
    for (let x = -len / 2 + 0.6; x < len / 2; x += 0.9)
      k.box(0.4, 0.6, 0.25, T.trim, x, h - 0.6, -0.1);
  });
  k.box(7.4, h + 0.6, 1.4, T.white, 0, 0, -0.7);
  k.slab(
    [
      [-4, 0],
      [4, 0],
      [4, 0.8],
      [2.9, 1],
      [2.4, 2.2],
      [1.1, 2.6],
      [0.8, 3.6],
      [-0.8, 3.6],
      [-1.1, 2.6],
      [-2.4, 2.2],
      [-2.9, 1],
      [-4, 0.8],
    ],
    0.9,
    T.white,
    0,
    h + 0.5,
    -0.9,
  );
  for (const x of [-2, 2]) win(k, x, 9.3, 1.2, 2.4, -1.4);
  win(k, 0, 9.3, 1.2, 2.4, -1.4);
  k.box(5.2, 0.3, 1.8, T.iron, 0, 6.6, -2);
  k.slab(arch(3, 4.8, 0, 0), 0.12, T.door, 0, 0, -1.44);
  k.slab(arch(4.2, 5.6, 0, 0), 0.3, T.trim, 0, 0, -1.5, 0, [arch(3, 4.8, 0, 0)]);
  // The tower, widening under its battlements.
  k.at(-len / 2 - 3.4, 0, 4.6, 0, () => {
    const a = 10.4;
    k.box(a, 17.4, a, T.white);
    k.box(a + 0.4, 0.9, a + 0.4, T.stone);
    frustum(k, a, a + 1.8, 0.9, T.trim, 17.2);
    k.box(a + 1.8, 2, a + 1.8, T.white, 0, 18);
    sides(a, a, k, (l, z, i) => {
      if (i === 1) return;
      for (const x of [-1, 1]) win(k, x * 1.1, 10.4, 1.1, 2.8, z);
      for (const y of [1.6, 5.7]) win(k, 0, y, 1.2, 2.4, z);
      for (const x of [-1, 1]) k.slab(arch(0.9, 0.9, x * 1.9, 14.6), 0.12, T.trim, 0, 0, z - 0.04);
      for (let q = 0; q < 6; q++)
        k.box(1.2, 1.1, 0.6, T.white, -(l + 1.8) / 2 + 0.6 + (q * (l + 0.6)) / 5, 20, z - 0.6);
    });
    k.cyl(0.05, 0.07, 4, 5, T.iron, 3, 20);
    k.box(1.4, 0.9, 0.04, 0x3f7fc0, 3.75, 23, 0);
  });
}

/** The Chinese House: white, open below, a gallery round it and three swept shingle roofs. */
export function chineseHouse(k: Kit): void {
  const ring = (r: number, n: number, fn: (x: number, z: number, a: number) => void) => {
    for (let i = 0; i < n; i++) {
      const a = ((i + 0.5) / n) * Math.PI * 2;
      fn(Math.cos(a) * r, Math.sin(a) * r, a);
    }
  };
  /** A roof stage curving up to a point, its eaves lifted. */
  const roof = (r: number, top: number, h: number, y: number) =>
    k.at(0, 0, 0, Math.PI / 8, () =>
      k.lathe(
        [
          [r * 0.86, -0.05],
          [r, 0.12],
          [r * 0.97, 0.2],
          [top + (r - top) * 0.55, h * 0.36],
          [top + (r - top) * 0.22, h * 0.68],
          [top, h],
        ],
        8,
        T.shingle,
        0,
        y,
      ),
    );
  k.cyl(5.6, 5.8, 0.35, 8, T.stone);
  k.cyl(2.8, 2.8, 3.3, 8, 0xd9d2c2, 0, 0.3);
  ring(4.4, 8, (x, z, a) => k.box(0.75, 3.3, 0.75, T.white, x, 0.3, z, -a));
  k.cyl(5, 5, 0.4, 8, T.white, 0, 3.6);
  // The gallery's railing.
  ring(4.75, 8, (x, z, a) => {
    k.box(0.08, 0.08, 3.75, T.iron, x, 4.9, z, -a);
    k.box(0.05, 0.85, 3.7, 0x4b5154, x, 4.02, z, -a);
  });
  k.cyl(3.5, 3.5, 3.4, 8, T.white, 0, 4);
  ring(3.25, 8, (x, z, a) => k.box(0.16, 2.2, 1.35, 0x3e4a40, x, 4.3, z, -a));
  roof(5.7, 2.5, 2, 7.3);
  k.cyl(2.45, 2.45, 1.5, 8, T.white, 0, 9.1);
  ring(2.28, 8, (x, z, a) => k.box(0.12, 0.8, 0.9, 0x3e4a40, x, 9.5, z, -a));
  roof(3.9, 1.1, 1.7, 10.5);
  k.cyl(1.05, 1.05, 0.8, 8, T.white, 0, 12.1);
  roof(1.9, 0.12, 1.9, 12.8);
  k.lathe(
    [
      [0.12, 0],
      [0.3, 0.3],
      [0.1, 0.7],
      [0.2, 1],
      [0.03, 2],
    ],
    8,
    T.shingle,
    0,
    14.6,
  );
}

/** St Florian's fountain on the Rynek: pale sandstone, the saint with his banner and bucket. */
export function florian(k: Kit): void {
  const s = T.sand;
  k.box(8.4, 0.25, 5.4, s);
  k.box(7.4, 1.3, 3.2, s, 0, 0.2);
  k.box(3.2, 1.3, 5, s, 0, 0.2);
  k.box(7.7, 0.22, 3.5, s, 0, 1.45);
  k.box(3.5, 0.22, 5.3, s, 0, 1.45);
  k.box(6.6, 0.1, 2.4, 0x6f97a3, 0, 1.62);
  k.box(1.5, 0.35, 1.5, s, 0, 1.6);
  k.box(1.1, 1.9, 1.1, s, 0, 1.9);
  k.box(1.5, 0.3, 1.5, s, 0, 3.8);
  k.lathe(
    [
      [0.5, 0],
      [0.46, 0.5],
      [0.52, 1.1],
      [0.42, 1.5],
      [0.5, 2],
      [0.16, 2.3],
    ],
    10,
    s,
    0,
    4.1,
  );
  k.cyl(0.2, 0.17, 0.42, 8, s, 0, 6.35);
  k.cyl(0.06, 0.25, 0.3, 8, s, 0, 6.72);
  k.cyl(0.05, 0.05, 3.6, 6, s, 0.62, 4.1, -0.1);
  k.box(0.5, 0.5, 0.06, s, 0.62, 7.3, -0.1);
  k.box(0.3, 0.75, 0.35, s, 0.5, 5.2);
  for (const [x, z] of [
    [-2.4, 0],
    [2.4, 0],
    [0, -1.8],
  ])
    k.cyl(0.03, 0.14, 1.1, 6, 0xe6eef2, x, 1.7, z);
}
