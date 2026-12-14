import * as THREE from 'three';
import { arch, Kit, rect, type Outline } from './kit';

/**
 * Kielce's landmarks and Sienkiewicza Street's buildings, modelled from the reference photos
 * in #47 (stylised and low-poly, with their real shapes, proportions and colours). Each
 * builder works in a local frame: the main facade faces -z, the base is at y = 0.
 */

export const C = {
  cream: 0xf0e7d2,
  creamShade: 0xe0d5bd,
  pinkStone: 0xc98f7e,
  roofGreen: 0x5f8f7a,
  helmGreen: 0x3f6b5c,
  slate: 0x4c5560,
  brick: 0xa65a48,
  ochre: 0xd9b58a,
  grey: 0xd6d3ca,
  white: 0xf4f1ea,
  roofRed: 0xc4552f,
  chimney: 0x8f4a3a,
  glass: 0x3a4652,
  shop: 0x2f3b45,
  door: 0x5a3a26,
  gold: 0xd4b05a,
  dial: 0xf7f4ea,
  ink: 0x2b2b2b,
  bronze: 0x5b4632,
  granite: 0x9a9894,
  marble: 0xe8e2d4,
  iron: 0x34403d,
  wood: 0x6b4a32,
  leaf: 0x7fbf4d,
  leafDark: 0x4f8a3a,
  conifer: 0x2f5d3a,
  flowerA: 0xf2c94c,
  flowerB: 0x6b6fd8,
  water: 0x8fc8d8,
} as const;

/** Calls fn for each side of a w × d plan, in a frame where that side runs along x and faces -z. */
function sides(k: Kit, w: number, d: number, fn: (len: number, depth: number, i: number) => void) {
  const spec: [number, number, number][] = [
    [0, w, d], // front (-z)
    [Math.PI, w, d], // back
    [-Math.PI / 2, d, w], // right (+x)
    [Math.PI / 2, d, w], // left (-x)
  ];
  spec.forEach(([ry, len, depth], i) => k.at(0, 0, 0, ry, () => fn(len, depth, i)));
}

/** A window on a facade facing -z at depth z: glass in a raised surround of `trim`. */
function win(
  k: Kit,
  x: number,
  y: number,
  w: number,
  h: number,
  z: number,
  trim: number,
  round = false,
) {
  const shape = round ? arch(w, h, x, y) : rect(w, h, x, y);
  const frame = round ? arch(w + 0.5, h + 0.3, x, y - 0.15) : rect(w + 0.5, h + 0.3, x, y - 0.15);
  k.detail(() => {
    k.slab(shape, 0.1, C.glass, 0, 0, z - 0.03);
    k.slab(frame, 0.18, trim, 0, 0, z - 0.06, 0, [shape]);
  });
}

/** A triangular (or segmental, if `curved`) pediment over a window. */
function pediment(k: Kit, x: number, y: number, w: number, z: number, hex: number, curved = false) {
  k.detail(() => pedimentParts(k, x, y, w, z, hex, curved));
}

function pedimentParts(
  k: Kit,
  x: number,
  y: number,
  w: number,
  z: number,
  hex: number,
  curved: boolean,
) {
  const outline: Outline = curved
    ? Array.from({ length: 9 }, (_, i) => {
        const a = (i / 8) * Math.PI;
        return [x - Math.cos(a) * (w / 2), y + Math.sin(a) * 0.5] as [number, number];
      })
    : [
        [x - w / 2, y],
        [x + w / 2, y],
        [x, y + 0.6],
      ];
  k.slab(outline, 0.25, hex, 0, 0, z - 0.1);
}

/** A clock face on a wall facing -z at depth z. */
function clock(k: Kit, y: number, z: number, r: number, x = 0) {
  k.detail(() => clockParts(k, y, z, r, x));
}

function clockParts(k: Kit, y: number, z: number, r: number, x: number) {
  const disc = (rad: number, seg = 16): Outline =>
    Array.from({ length: seg }, (_, i) => {
      const a = (i / seg) * Math.PI * 2;
      return [x + Math.cos(a) * rad, y + Math.sin(a) * rad];
    });
  k.slab(disc(r + 0.22), 0.15, C.gold, 0, 0, z - 0.05);
  k.slab(disc(r), 0.15, C.dial, 0, 0, z - 0.12);
  k.box(0.12, r * 0.8, 0.08, C.ink, x, y, z - 0.22);
  k.box(r * 0.55, 0.16, 0.08, C.ink, x + r * 0.27, y - 0.08, z - 0.24);
}

/** A baroque helm: bell, lantern, onion and spire, square in plan (turned 45° for the lathe). */
function helm(k: Kit, r: number, y: number, hex: number, x = 0, z = 0) {
  k.at(x, y, z, Math.PI / 4, () => {
    const s = r * Math.SQRT2; // the lathe's corner radius for a square of half-side r
    k.lathe(
      [
        [0, 0],
        [s * 1.05, 0],
        [s * 1.05, r * 0.15],
        [s * 0.8, r * 0.55],
        [s * 0.5, r * 1.15],
        [s * 0.42, r * 1.3],
        [0, r * 1.3],
      ],
      4,
      hex,
    );
    // Lantern: posts round a dark core, under a cap.
    k.lathe(
      [
        [0, r * 1.3],
        [s * 0.3, r * 1.3],
        [s * 0.3, r * 2.0],
        [0, r * 2.0],
      ],
      4,
      C.ink,
    );
    for (const [a, b] of [
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1],
    ])
      k.box(r * 0.14, r * 0.7, r * 0.14, hex, a * r * 0.3, r * 1.3, b * r * 0.3, Math.PI / 4);
    k.lathe(
      [
        [0, r * 2.0],
        [s * 0.4, r * 2.0],
        [s * 0.25, r * 2.25],
        [s * 0.36, r * 2.55],
        [s * 0.2, r * 2.85],
        [s * 0.05, r * 3.1],
        [0, r * 3.6],
      ],
      4,
      hex,
    );
  });
  k.cyl(0.05, 0.05, r * 0.6, 4, C.gold, x, y + r * 3.5, z);
}

/** A rail of balusters: a top rail on posts, along x, centred, facing -z at depth z. */
function balustrade(k: Kit, len: number, y: number, z: number, hex: number, x = 0) {
  k.detail(() => balustradeParts(k, len, y, z, hex, x));
}

function balustradeParts(k: Kit, len: number, y: number, z: number, hex: number, x: number) {
  k.box(len, 0.15, 0.3, hex, x, y + 0.85, z);
  k.box(len, 0.12, 0.3, hex, x, y, z);
  const n = Math.max(2, Math.round(len / 0.6));
  for (let i = 0; i <= n; i++)
    k.box(0.14, 0.75, 0.14, hex, x - len / 2 + (len * i) / n, y + 0.1, z);
}

/**
 * Palace of the Kraków Bishops (1637–44, early Baroque): a cream two-storey block under a tall
 * green hip roof with dormers; two square towers flanking the front, with pink-stone corner
 * pilasters and green baroque helms; a three-arched loggia in the middle; arcaded one-storey
 * wings either side; small turrets on the back corners.
 */
export function bishopsPalace(k: Kit): void {
  const w = 30;
  const d = 17;
  const wallH = 10.6;
  k.box(w + 0.6, 0.8, d + 0.6, C.pinkStone); // plinth
  k.box(w, wallH, d, C.cream, 0, 0.8);
  // Cornices: a frieze under the roof, a string course between the storeys.
  k.box(w + 0.5, 0.6, d + 0.5, C.creamShade, 0, 0.8 + wallH - 0.6);
  k.box(w + 0.3, 0.25, d + 0.3, C.pinkStone, 0, 0.8 + 5.1);
  sides(k, w, d, (len, depth, i) => {
    const n = i < 2 ? 9 : 5;
    for (let c = 0; c < n; c++) {
      const x = -len / 2 + (len / n) * (c + 0.5);
      if (i === 0 && Math.abs(x) < 5.5) {
        // Above the loggia: three bigger windows.
        win(k, x, 6.6, 1.5, 2.5, -depth / 2, C.pinkStone);
        pediment(k, x, 9.25, 2.2, -depth / 2, C.pinkStone, c % 2 === 0);
        continue;
      }
      win(k, x, 2.0, 1.2, 2.0, -depth / 2, C.pinkStone);
      win(k, x, 6.6, 1.2, 2.2, -depth / 2, C.pinkStone);
      pediment(k, x, 9.0, 1.8, -depth / 2, C.pinkStone);
    }
  });
  // The loggia: three arches in pink stone with a balustrade over them.
  k.at(0, 0, -d / 2 - 1.6, 0, () => {
    const arches = [-3.2, 0, 3.2].map((x) => arch(2.4, 3.6, x, 0.8));
    k.slab(rect(10.4, 4.8, 0, 0.8), 3.2, C.pinkStone, 0, 0, 0, 0, arches);
    k.box(9.6, 4.5, 0.2, C.ink, 0, 0.8, 1.5); // shade behind the arches
    balustrade(k, 10.4, 5.6, -1.4, C.pinkStone);
  });
  // A tall green hip roof with three dormers on the front.
  const top = 0.8 + wallH;
  k.hipRoof(w + 1.2, d + 1.2, 9.5, C.roofGreen, 0, top);
  for (const x of [-7.5, 0, 7.5]) {
    k.at(x, top + 1.2, -d / 2 + 1.6, 0, () => {
      k.box(2.2, 2.2, 2, C.cream);
      k.slab(rect(1.0, 1.2, 0, 0.4), 0.1, C.glass, 0, 0, -1.03);
      k.slab(
        [
          [-1.3, 2.2],
          [1.3, 2.2],
          [0, 3.2],
        ],
        2.2,
        C.cream,
        0,
        0,
        0,
      );
      k.gableRoof(2.6, 2.6, 1.0, C.roofGreen, 0, 2.2, 0.15, Math.PI / 2);
    });
  }
  k.box(1, 1.4, 1, C.chimney, 0, top + 7.5, 1);
  // Small turrets on the back corners of the roof.
  for (const sx of [-1, 1]) {
    k.box(1.6, 2.4, 1.6, C.cream, sx * (w / 2 - 1.2), top, d / 2 - 1.2);
    helm(k, 0.9, top + 2.4, C.roofGreen, sx * (w / 2 - 1.2), d / 2 - 1.2);
  }
  // The two front towers.
  const tw = 7.2;
  const th = 16.5;
  for (const sx of [-1, 1]) {
    k.at(sx * (w / 2 + tw / 2 - 1.2), 0, -d / 2 + tw / 2 - 1.6, 0, () => {
      k.box(tw + 0.5, 0.8, tw + 0.5, C.pinkStone);
      k.box(tw, th, tw, C.cream, 0, 0.8);
      // Pink-stone pilasters up the corners, and pink bands at each storey.
      for (const a of [-1, 1])
        for (const b of [-1, 1])
          k.box(1.0, th, 1.0, C.pinkStone, a * (tw / 2 - 0.4), 0.8, b * (tw / 2 - 0.4));
      for (const y of [5.6, 10.6, th + 0.2]) k.box(tw + 0.3, 0.35, tw + 0.3, C.creamShade, 0, y);
      sides(k, tw, tw, (_len, depth, i) => {
        if (i === 1) return;
        for (const [y, h] of [
          [2.0, 2.0],
          [6.8, 2.2],
          [11.8, 2.0],
        ] as const) {
          win(k, 0, y, 1.1, h, -depth / 2, C.pinkStone);
          pediment(k, 0, y + h + 0.35, 1.7, -depth / 2, C.pinkStone, y > 10);
        }
      });
      k.box(tw + 0.7, 0.5, tw + 0.7, C.creamShade, 0, th + 0.8);
      helm(k, tw / 2 - 0.2, th + 1.3, C.roofGreen);
    });
  }
  // Arcaded one-storey wings either side, under green roofs.
  const ww = 16;
  const wd = 6.5;
  for (const sx of [-1, 1]) {
    k.at(sx * (w / 2 + tw - 1.2 + ww / 2), 0, -d / 2 + wd / 2 + 1, 0, () => {
      const arches = [-6, -2, 2, 6].map((x) => arch(2.6, 3.8, x, 0.5));
      k.box(ww, 5.4, wd - 1.8, C.creamShade, 0, 0, 0.9);
      k.slab(rect(ww, 5.4, 0, 0), 0.8, C.cream, 0, 0, -wd / 2 + 0.4, 0, arches);
      k.box(ww + 0.4, 0.35, wd + 0.4, C.creamShade, 0, 5.4);
      k.hipRoof(ww + 0.8, wd + 0.8, 2.4, C.roofGreen, 0, 5.75);
    });
  }
}

/**
 * The Cathedral (Baroque, rebuilt 1632–35): a long nave under a dark roof with a slender
 * ridge turret, a red sandstone base and buttressed walls, a side chapel under a green dome,
 * and broad steps up to its west front.
 * Local frame: the nave runs along x, the side with the chapel faces -z.
 */
export function cathedral(k: Kit): void {
  const len = 44;
  const wide = 16;
  const wallH = 14;
  k.box(len + 1, 2.2, wide + 1, C.brick); // the sandstone base
  k.box(len, wallH - 2.2, wide, C.ochre, 0, 2.2);
  k.box(len + 0.4, 0.5, wide + 0.4, C.creamShade, 0, wallH - 0.5);
  // Round-arched windows in two rows, between pilaster strips.
  sides(k, len, wide, (l, depth, i) => {
    const n = i < 2 ? 8 : 3;
    for (let c = 0; c < n; c++) {
      const x = -l / 2 + (l / n) * (c + 0.5);
      if (i === 0 && x > l / 2 - 12) continue; // the chapel covers this end
      win(k, x, 3.4, 1.4, 3.2, -depth / 2, C.creamShade, true);
      win(k, x, 8.4, 1.6, 3.6, -depth / 2, C.creamShade, true);
      k.box(0.7, wallH - 2.2, 0.4, C.creamShade, x + l / n / 2, 2.2, -depth / 2 - 0.2);
    }
  });
  k.gableRoof(len + 0.8, wide + 1.6, 9, C.slate, 0, wallH);
  // The west front: a gable wall rising above the roof line.
  k.at(-len / 2, 0, 0, -Math.PI / 2, () => {
    k.slab(
      [
        [-wide / 2, wallH],
        [wide / 2, wallH],
        [wide / 2, wallH + 1.5],
        [2.4, wallH + 8.5],
        [-2.4, wallH + 8.5],
        [-wide / 2, wallH + 1.5],
      ],
      0.8,
      C.ochre,
      0,
      0,
      -0.2,
    );
    k.slab(arch(3, 5.2, 0, 2.2), 0.3, C.door, 0, 0, -0.45);
    win(k, 0, wallH + 2, 1.6, 3, -0.6, C.creamShade, true);
  });
  // The slender ridge turret.
  k.box(2.2, 2.6, 2.2, C.slate, 4, wallH + 7.4);
  helm(k, 1.1, wallH + 10, C.helmGreen, 4, 0);
  k.at(4, wallH + 12.5, 0, 0, () => k.cyl(0.25, 0.7, 3.5, 8, C.helmGreen, 0, 1.4));
  // Side chapel with a green dome (on the -z side, towards the east end).
  k.at(len / 2 - 7, 0, -wide / 2 - 4.2, 0, () => {
    k.box(9, 2.2, 9, C.brick);
    k.box(8.6, 8.6, 8.6, C.cream, 0, 2.2);
    win(k, -1.6, 5, 1.1, 2.6, -4.3, C.creamShade, true);
    win(k, 1.6, 5, 1.1, 2.6, -4.3, C.creamShade, true);
    k.box(9, 0.4, 9, C.creamShade, 0, 10.8);
    k.cyl(3.6, 3.6, 1.6, 12, C.cream, 0, 11.2);
    k.lathe(
      [
        [0, 0],
        [3.8, 0],
        [3.6, 1.2],
        [2.8, 2.6],
        [1.4, 3.5],
        [0, 3.8],
      ],
      12,
      C.roofGreen,
      0,
      12.8,
      0,
    );
    k.cyl(0.5, 0.6, 1.4, 8, C.roofGreen, 0, 16.6);
    k.cyl(0.05, 0.05, 1.4, 4, C.gold, 0, 18);
  });
  // Broad steps up to the west front.
  for (let s = 0; s < 5; s++)
    k.box(3.5 - s * 0.6, 0.45, wide + 4, C.brick, -len / 2 - 3 + s * 0.3, s * 0.45);
}

/**
 * The cathedral's free-standing belfry: a tall cream tower on a red sandstone base, with a
 * clock, arched sound openings and a tiered green baroque helm.
 */
export function belfry(k: Kit): void {
  const w = 8.4;
  const h = 26;
  k.box(w + 1.2, 3.2, w + 1.2, C.brick);
  k.box(w, h - 3.2, w, C.cream, 0, 3.2);
  for (const y of [11, 18.5]) k.box(w + 0.4, 0.4, w + 0.4, C.creamShade, 0, y);
  sides(k, w, w, (_len, depth, i) => {
    win(k, 0, 6.2, 1.2, 3, -depth / 2, C.creamShade, true);
    win(k, 0, 12.4, 1.3, 3.4, -depth / 2, C.creamShade, true);
    if (i === 0 || i === 2) clock(k, 21.8, -depth / 2, 1.3);
    else win(k, 0, 20.2, 1.5, 3.6, -depth / 2, C.creamShade, true);
  });
  k.box(w + 0.8, 0.6, w + 0.8, C.creamShade, 0, h);
  helm(k, w / 2 - 0.3, h + 0.6, C.helmGreen);
}

/**
 * The town hall (Ratusz, classicist): a pale three-storey block with a red hip roof and
 * chimneys; in the middle, an arcaded ground floor carries four tall columns, a balcony and a
 * pediment with a clock.
 */
export function townHall(k: Kit): void {
  const w = 34;
  const d = 16;
  const storey = 4.6;
  k.box(w + 0.6, 0.6, d + 0.6, C.granite);
  k.box(w, storey * 3, d, C.grey, 0, 0.6);
  for (const y of [0.6 + storey, 0.6 + storey * 3 - 0.5])
    k.box(w + 0.5, 0.4, d + 0.5, C.white, 0, y);
  sides(k, w, d, (len, depth, i) => {
    const n = i < 2 ? 11 : 5;
    for (let c = 0; c < n; c++) {
      const x = -len / 2 + (len / n) * (c + 0.5);
      if (i === 0 && Math.abs(x) < 5.5) continue; // the portico
      win(k, x, 1.8, 1.2, 2.2, -depth / 2, C.white, i === 0);
      win(k, x, 0.6 + storey + 1.0, 1.3, 2.4, -depth / 2, C.white);
      k.box(1.9, 0.25, 0.4, C.white, x, 0.6 + storey + 3.65, -depth / 2 - 0.2);
      win(k, x, 0.6 + storey * 2 + 1.0, 1.2, 2.0, -depth / 2, C.white);
    }
  });
  // The portico: three arches below, four columns, a balcony, a pediment with a clock.
  k.at(0, 0, -d / 2 - 1.2, 0, () => {
    const arches = [-3.4, 0, 3.4].map((x) => arch(2.4, 3.4, x, 0.6));
    k.slab(rect(11, storey, 0, 0.6), 2.4, C.grey, 0, 0, 0, 0, arches);
    k.box(10, 3.6, 0.2, C.ink, 0, 0.6, 1.1);
    balustrade(k, 11, 0.6 + storey + 0.1, -0.9, C.white);
    for (const x of [-4.4, -1.5, 1.5, 4.4]) {
      k.cyl(0.42, 0.48, storey * 2 - 0.9, 10, C.white, x, 0.6 + storey + 0.1, -0.4);
      k.box(1.1, 0.3, 1.1, C.white, x, 0.6 + storey * 3 - 0.9, -0.4);
    }
    k.box(11.4, 0.9, 2.6, C.white, 0, 0.6 + storey * 3 - 0.6);
    k.slab(
      [
        [-6, 0.6 + storey * 3 + 0.3],
        [6, 0.6 + storey * 3 + 0.3],
        [0, 0.6 + storey * 3 + 3.4],
      ],
      2.6,
      C.white,
    );
    clock(k, 0.6 + storey * 3 + 1.4, -1.35, 0.75);
  });
  k.hipRoof(w + 1.2, d + 1.2, 6, C.roofRed, 0, 0.6 + storey * 3);
  for (const [x, z] of [
    [-12, -3],
    [-4, 3],
    [6, -3],
    [13, 2],
  ])
    k.box(0.9, 2.4, 0.9, C.chimney, x, 0.6 + storey * 3 + 3, z);
}

/** The Rynek's cast-iron pump. */
export function pump(k: Kit): void {
  k.cyl(1.0, 1.1, 0.35, 12, C.iron);
  k.cyl(0.22, 0.3, 2.4, 8, C.iron, 0, 0.35);
  k.lathe(
    [
      [0, 0],
      [0.32, 0],
      [0.4, 0.2],
      [0.15, 0.55],
      [0, 0.6],
    ],
    8,
    C.iron,
    0,
    2.75,
    0,
  );
  k.box(0.12, 0.12, 0.9, C.iron, 0, 2.1, -0.45); // spout
  k.box(0.1, 1.4, 0.1, C.iron, 0.25, 1.6, 0.3); // handle
}

/** The pillory (pręgierz): a stone post on steps. */
export function pillory(k: Kit): void {
  k.box(2.2, 0.35, 2.2, C.granite);
  k.box(1.5, 0.35, 1.5, C.granite, 0, 0.35);
  k.box(0.5, 3.4, 0.5, C.creamShade, 0, 0.7);
  k.box(0.7, 0.3, 0.7, C.creamShade, 0, 4.1);
  k.box(0.8, 0.12, 0.12, C.iron, 0, 3.4, -0.3);
}

/**
 * The Sienkiewicz monument on plac Moniuszki: a bronze seated figure in front of a tall white
 * Corinthian column, on a light marble plinth, on two broad steps.
 */
export function sienkiewiczMonument(k: Kit): void {
  k.box(9, 0.45, 7, C.marble);
  k.box(7.6, 0.45, 5.8, C.marble, 0, 0.45);
  k.box(4.6, 1.8, 3, C.marble, 0, 0.9);
  k.box(4.7, 0.12, 0.1, C.bronze, 0, 1.6, -1.52); // the lettering band
  // Figure: seated, leaning forward a little, with a bench behind.
  k.at(0, 2.7, -0.3, 0, () => {
    k.box(3.2, 0.3, 1.6, C.bronze);
    k.box(1.0, 1.1, 0.9, C.bronze, 0.9, 0.3, 0.5); // bench end
    k.box(1.2, 0.5, 1.2, C.bronze, -0.2, 0.3, -0.1); // seat and thighs
    k.box(1.0, 0.9, 0.4, C.bronze, -0.2, 0.3, -0.75); // shins
    k.box(1.1, 1.4, 0.7, C.bronze, -0.2, 0.8, 0.2); // torso
    k.cyl(0.26, 0.3, 0.45, 8, C.bronze, -0.2, 2.2, 0.1); // head
    k.box(0.5, 0.2, 0.9, C.bronze, -0.7, 1.4, -0.2); // arm
  });
  // The column, behind, with a Corinthian capital.
  k.at(0, 2.7, 1.0, 0, () => {
    k.box(1.4, 0.6, 1.4, C.marble);
    k.cyl(0.48, 0.55, 10, 12, C.marble, 0, 0.6);
    k.lathe(
      [
        [0, 0],
        [0.5, 0],
        [0.65, 0.4],
        [0.85, 0.9],
        [1.05, 1.1],
        [0, 1.1],
      ],
      8,
      C.marble,
      0,
      10.6,
      0,
    );
    k.box(1.6, 0.25, 1.6, C.marble, 0, 11.7);
  });
}

/** One of Plac Artystów's granite obelisks (they double as artists' easels). */
export function obelisk(k: Kit): void {
  k.box(1.1, 0.3, 1.1, C.granite);
  k.box(0.85, 5.6, 0.85, C.granite, 0, 0.3);
  k.pyramid(0.95, 0.95, 0.6, C.granite, 0, 5.9);
  k.box(0.7, 0.08, 0.2, C.iron, 0, 1.6, -0.52); // easel ledge
}

/** The Łaszczyński monument at the Paderewskiego crossing: a standing figure on granite. */
export function laszczynskiMonument(k: Kit): void {
  k.box(2.6, 0.9, 2.6, C.granite);
  k.at(0, 0.9, 0, 0, () => {
    k.box(0.9, 1.0, 0.5, C.bronze, 0, 0, 0); // legs
    k.box(1.0, 1.1, 0.6, C.bronze, 0, 1.0, 0); // coat
    k.box(1.4, 0.3, 0.55, C.bronze, 0, 1.75, 0); // shoulders
    k.cyl(0.24, 0.26, 0.42, 8, C.bronze, 0, 2.05, 0);
    k.box(0.25, 0.9, 0.25, C.bronze, 0.75, 1.1, -0.1); // arm
  });
}

/**
 * Sienkiewicza Street's decorative lamp: a slim post with a scrolled crook carrying a lantern
 * (the street was once called the best-lit in Poland).
 */
export function streetLamp(k: Kit): void {
  k.cyl(0.18, 0.24, 0.6, 8, C.iron);
  k.cyl(0.08, 0.11, 5.6, 6, C.iron, 0, 0.6);
  k.add(
    new THREE.TorusGeometry(0.55, 0.05, 4, 10, Math.PI),
    C.iron,
    mat(0, 6.2, -0.55, Math.PI / 2),
  );
  k.add(
    new THREE.TorusGeometry(0.2, 0.04, 4, 8, Math.PI * 1.5),
    C.iron,
    mat(0, 5.7, 0.05, Math.PI / 2),
  );
  k.cyl(0.04, 0.04, 0.35, 4, C.iron, 0, 5.85, -1.1);
  k.lathe(
    [
      [0, 0],
      [0.16, 0.05],
      [0.26, 0.32],
      [0.12, 0.5],
      [0, 0.52],
    ],
    6,
    C.dial,
    0,
    5.35,
    -1.1,
  );
}

function mat(x: number, y: number, z: number, ry: number): THREE.Matrix4 {
  return new THREE.Matrix4()
    .makeTranslation(x, y, z)
    .multiply(new THREE.Matrix4().makeRotationY(ry));
}

/** A wooden planter: flowers, a round-headed maple, or a small conifer. */
export function planter(k: Kit, kind: 'flowers' | 'maple' | 'conifer'): void {
  k.box(2.2, 0.75, 1.2, C.wood);
  k.box(2.3, 0.08, 1.3, C.wood, 0, 0.75);
  if (kind === 'flowers') {
    for (let i = 0; i < 6; i++)
      k.box(
        0.32,
        0.22,
        0.32,
        i % 2 ? C.flowerA : C.flowerB,
        -0.8 + (i % 3) * 0.8,
        0.8,
        i < 3 ? -0.25 : 0.25,
      );
  } else if (kind === 'maple') {
    k.cyl(0.08, 0.1, 1.6, 5, C.wood, 0, 0.8);
    k.add(new THREE.IcosahedronGeometry(1.15, 0), C.leaf, mat(0, 3.2, 0, 0));
  } else {
    k.add(new THREE.ConeGeometry(0.55, 2.2, 6).translate(0, 1.1, 0), C.conifer, mat(0, 0.8, 0, 0));
  }
}

/** A park bench, facing -z. */
export function bench(k: Kit): void {
  k.box(1.8, 0.08, 0.5, C.wood, 0, 0.45);
  k.box(1.8, 0.4, 0.06, C.wood, 0, 0.55, 0.24);
  for (const x of [-0.75, 0.75]) k.box(0.08, 0.45, 0.5, C.iron, x, 0);
}

/** A litter bin. */
export function bin(k: Kit): void {
  k.cyl(0.25, 0.22, 0.85, 8, C.iron);
}

export interface FrontSpec {
  /** Width along the street and depth (metres). */
  w: number;
  d: number;
  /** Storeys, 3 or 4. */
  storeys: number;
  wall: number;
  trim: number;
  roof: number;
  /** Balconies on the first upper floor, at these bay indices. */
  balconies?: number[];
  /** Arched windows on the first upper floor (piano nobile). */
  arched?: boolean;
  /** Medallion portraits between the first-floor windows (Sienkiewiczowska square). */
  portraits?: boolean;
  /** A shop sign band over the ground floor, in this colour. */
  sign?: number;
}

/**
 * A 19th/early-20th-century tenement front on Sienkiewicza Street: a rusticated ground floor
 * of shop fronts, upper storeys with window surrounds and pediments, balconies, a rich cornice
 * and an attic parapet; a low roof behind.
 */
export function tenement(k: Kit, s: FrontSpec): void {
  const ground = 4.4;
  const storey = 3.8;
  const h = ground + storey * (s.storeys - 1);
  k.box(s.w, h, s.d, s.wall);
  // Rusticated ground floor: horizontal bands.
  for (let y = 0.6; y < ground - 0.3; y += 0.9) k.box(s.w + 0.12, 0.12, s.d + 0.12, s.trim, 0, y);
  k.box(s.w + 0.3, 0.35, s.d + 0.3, s.trim, 0, ground - 0.1);
  const bays = Math.max(3, Math.round(s.w / 3.2));
  const step = s.w / bays;
  const front = -s.d / 2;
  for (let b = 0; b < bays; b++) {
    const x = -s.w / 2 + step * (b + 0.5);
    // Shop fronts, with a door in the middle bay.
    if (b === Math.floor(bays / 2))
      k.slab(rect(1.4, 2.8, x, 0.1), 0.12, C.door, 0, 0, front - 0.03);
    else k.slab(rect(step - 0.8, 2.9, x, 0.4), 0.12, C.shop, 0, 0, front - 0.03);
    for (let f = 1; f < s.storeys; f++) {
      const y = ground + storey * (f - 1) + 0.9;
      const arched = f === 1 && s.arched;
      win(k, x, y, 1.1, 2.1, front, s.trim, arched);
      if (f === 1) pediment(k, x, y + 2.35, 1.8, front, s.trim, b % 2 === 1);
      else k.box(1.7, 0.18, 0.3, s.trim, x, y + 2.3, front - 0.15);
    }
    if (s.portraits && b < bays - 1) {
      // A round medallion with a dark profile between the first-floor windows.
      const mx = x + step / 2;
      const my = ground + 1.9;
      const disc = (r: number): Outline =>
        Array.from({ length: 14 }, (_, i) => {
          const a = (i / 14) * Math.PI * 2;
          return [mx + Math.cos(a) * r, my + Math.sin(a) * r * 1.2];
        });
      k.slab(disc(0.55), 0.16, C.gold, 0, 0, front - 0.06);
      k.slab(disc(0.42), 0.16, C.creamShade, 0, 0, front - 0.12);
      k.slab(
        [
          [mx - 0.2, my - 0.45],
          [mx + 0.25, my - 0.45],
          [mx + 0.18, my - 0.05],
          [mx + 0.22, my + 0.3],
          [mx, my + 0.42],
          [mx - 0.2, my + 0.25],
        ],
        0.1,
        C.bronze,
        0,
        0,
        front - 0.2,
      );
    }
  }
  if (s.sign !== undefined) k.box(s.w - 1, 0.7, 0.15, s.sign, 0, 3.4, front - 0.1);
  for (const b of s.balconies ?? []) {
    const x = -s.w / 2 + step * (b + 0.5);
    k.box(2.6, 0.2, 1.1, s.trim, x, ground + storey * 0 + 0.7, front - 0.55);
    balustrade(k, 2.6, ground + 0.9, front - 1.0, C.iron, x);
  }
  // Cornice, frieze and attic parapet.
  k.box(s.w + 0.2, 0.4, s.d + 0.2, s.trim, 0, h - 0.7);
  k.box(s.w + 0.7, 0.35, s.d + 0.7, s.trim, 0, h - 0.3);
  k.box(s.w, 0.9, 0.35, s.wall, 0, h + 0.05, front + 0.2);
  k.box(s.w + 0.1, 0.15, 0.45, s.trim, 0, h + 0.95, front + 0.2);
  k.hipRoof(s.w - 0.2, s.d - 0.6, 2.4, s.roof, 0, h, 0.4);
}

/**
 * Hotel Bristol (no. 21, at the corner of Kapitulna): a three-storey corner building with a
 * rusticated ground floor, two projecting bays with pedimented windows and balustraded
 * balconies, round-arched first-floor windows and a heavy cornice.
 */
export function hotelBristol(k: Kit): void {
  tenement(k, {
    w: 22,
    d: 14,
    storeys: 3,
    wall: 0xecd3bd,
    trim: 0xf6ece0,
    roof: C.slate,
    arched: true,
    sign: 0x3c4a3f,
  });
  // The two projecting bays, each with a balcony and a pediment.
  for (const x of [-6.3, 6.3]) {
    k.box(4.2, 7.6, 0.5, 0xe8cbb3, x, 4.4, -7.25);
    k.box(4.8, 0.25, 1.4, 0xf6ece0, x, 5.1, -7.7);
    balustrade(k, 4.6, 5.35, -8.3, 0xf6ece0, x);
    k.slab(
      [
        [x - 2.5, 8.7],
        [x + 2.5, 8.7],
        [x, 9.7],
      ],
      0.4,
      0xf6ece0,
      0,
      0,
      -7.6,
    );
  }
}

/**
 * The Żeromski Theatre (no. 32): a cream front with tall arched windows between columns on the
 * first floor, statues in niches, an iron balcony and an arched entrance.
 */
export function zeromskiTheatre(k: Kit): void {
  const w = 24;
  const d = 16;
  tenement(k, { w, d, storeys: 3, wall: 0xf3ead6, trim: 0xfbf7ee, roof: C.slate, arched: true });
  k.slab(arch(3.4, 4.0, 0, 0), 0.5, C.door, 0, 0, -d / 2 - 0.1); // the entrance
  for (const x of [-4.2, 4.2]) {
    k.cyl(0.32, 0.36, 3.6, 8, 0xfbf7ee, x, 4.5, -d / 2 - 0.5);
    // Statues in niches either side.
    k.slab(arch(1.1, 2.4, x * 2, 5.0), 0.2, 0xd9d0bc, 0, 0, -d / 2 - 0.12);
    k.cyl(0.22, 0.3, 1.6, 6, 0xfbf7ee, x * 2, 5.2, -d / 2 - 0.3);
    k.cyl(0.14, 0.16, 0.3, 6, 0xfbf7ee, x * 2, 6.8, -d / 2 - 0.3);
  }
  k.box(5, 0.2, 1.2, C.iron, 7.5, 4.8, -d / 2 - 0.6);
  balustrade(k, 5, 5.0, -d / 2 - 1.15, C.iron, 7.5);
}

/** The old post office (1830s, classicist): two storeys with a pilastered, pedimented centre. */
export function postOffice(k: Kit): void {
  const w = 22;
  const d = 13;
  tenement(k, { w, d, storeys: 2, wall: 0xe8d29c, trim: 0xf6ecd2, roof: C.roofRed });
  for (const x of [-3.3, -1.1, 1.1, 3.3]) k.box(0.6, 7.6, 0.4, 0xf6ecd2, x, 0.4, -d / 2 - 0.2);
  k.slab(
    [
      [-4.4, 8.2],
      [4.4, 8.2],
      [0, 10.1],
    ],
    0.5,
    0xf6ecd2,
    0,
    0,
    -d / 2 - 0.1,
  );
}
