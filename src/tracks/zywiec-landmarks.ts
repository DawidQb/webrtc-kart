import * as THREE from 'three';
import { arch, Kit, rect, type Outline } from './kit';

/**
 * Żywiec's landmarks, modelled from the reference photos in #41 (stylised, low-poly, but with
 * their real shapes, proportions and colours). Each builder works in a local frame: the main
 * facade faces -z, the base is at y = 0.
 */

const C = {
  pink: 0xf0aab3,
  pinkDeep: 0xe398a2,
  trim: 0xf3eee4,
  white: 0xf2efe8,
  whiteShade: 0xdcd7cc,
  cream: 0xeadcb7,
  roof: 0xa63c2b,
  roofDark: 0x7e2f24,
  glass: 0x364352,
  door: 0x5a3a26,
  stone: 0x9c958a,
  stoneDark: 0x7c766d,
  stoneLight: 0xb9b2a5,
  copper: 0x5f9c80,
  gold: 0xd4b05a,
  dial: 0xf7f4ea,
  ink: 0x2b2b2b,
  yellow: 0xead79f,
  green: 0x2f5d4a,
  water: 0x4f8fae,
  iron: 0x2c3236,
} as const;

/** A window on a facade facing -z at depth z: glass with a raised surround. */
function win(k: Kit, x: number, y: number, w: number, h: number, z: number, round = true) {
  const shape = round ? arch(w, h, x, y) : rect(w, h, x, y);
  const frame = round ? arch(w + 0.5, h + 0.3, x, y - 0.15) : rect(w + 0.5, h + 0.3, x, y - 0.15);
  k.slab(shape, 0.1, C.glass, 0, 0, z - 0.03);
  k.slab(frame, 0.18, C.trim, 0, 0, z - 0.06, 0, [shape]);
}

/** Calls fn for each side of a w × d plan, in a frame where that side runs along x and faces -z. */
function sides(k: Kit, w: number, d: number, fn: (len: number, depth: number, i: number) => void) {
  const spec: [number, number, number, number, number][] = [
    [0, 0, 0, w, d], // front (-z)
    [0, 0, Math.PI, w, d], // back
    [0, 0, -Math.PI / 2, d, w], // right (+x)
    [0, 0, Math.PI / 2, d, w], // left (-x)
  ];
  spec.forEach(([x, z, ry, len, depth], i) => k.at(x, 0, z, ry, () => fn(len, depth, i)));
}

/**
 * Town hall (Ratusz): a pink Neo-Renaissance block with tall arched windows, white cornices
 * and quoins, a decorative gable over the central bay and a red hip roof. No tower.
 */
export function townHall(k: Kit): void {
  const w = 27;
  const d = 15;
  const storey = 5;
  k.box(w + 0.6, 0.9, d + 0.6, C.stoneLight); // plinth
  k.box(w, storey * 2 + 0.6, d, C.pink, 0, 0.9);
  // Central bay, stepped forward on the front.
  k.box(8, storey * 2 + 0.6, 0.8, C.pinkDeep, 0, 0.9, -d / 2 - 0.4);
  for (const y of [0.9 + storey, 0.9 + storey * 2 + 0.3]) {
    k.box(w + 0.5, 0.35, d + 0.5, C.trim, 0, y); // cornices
    k.box(8.5, 0.35, 1.3, C.trim, 0, y, -d / 2 - 0.4);
  }
  // White quoins at the corners.
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      for (let q = 0; q < 6; q++) {
        const big = q % 2 === 0;
        k.box(
          big ? 1.2 : 0.8,
          1.4,
          big ? 1.2 : 0.8,
          C.trim,
          sx * (w / 2 - 0.3),
          1.2 + q * 1.65,
          sz * (d / 2 - 0.3),
        );
      }
    }
  }
  // Windows: tall, arched, in a steady rhythm on every side; the front gets a door.
  sides(k, w, d, (len, depth, i) => {
    const front = -depth / 2;
    const n = i < 2 ? 7 : 4;
    const step = len / n;
    for (let c = 0; c < n; c++) {
      const x = -len / 2 + step * (c + 0.5);
      const inBay = i === 0 && Math.abs(x) < 4;
      const z = inBay ? front - 0.8 : front;
      if (i === 0 && c === Math.floor(n / 2)) {
        // Main door with a stone surround.
        k.slab(arch(2.2, 3.6, x, 0.9), 0.12, C.door, 0, 0, z - 0.03);
        k.slab(arch(3, 4, x, 0.9), 0.2, C.trim, 0, 0, z - 0.07, 0, [arch(2.2, 3.6, x, 0.9)]);
      } else {
        win(k, x, 1.9, 1.3, 2.8, z);
      }
      win(k, x, 0.9 + storey + 0.9, 1.4, 3.2, z);
      // Pediment over the upper windows.
      k.slab(
        [
          [x - 1.1, 0.9 + storey + 4.45],
          [x + 1.1, 0.9 + storey + 4.45],
          [x, 0.9 + storey + 5.0],
        ],
        0.25,
        C.trim,
        0,
        0,
        z - 0.08,
      );
    }
  });
  // Decorative gable over the central bay (curved shoulders, an oculus, a finial).
  const top = 0.9 + storey * 2 + 0.65;
  const gable: [number, number][] = [
    [-4.2, 0],
    [4.2, 0],
    [4.2, 0.8],
    [3.2, 1.2],
    [2.6, 2.4],
    [1.6, 2.8],
    [1.4, 3.9],
    [0, 4.4],
    [-1.4, 3.9],
    [-1.6, 2.8],
    [-2.6, 2.4],
    [-3.2, 1.2],
    [-4.2, 0.8],
  ];
  k.slab(
    gable.map(([x, y]) => [x, y + top] as [number, number]),
    0.8,
    C.pinkDeep,
    0,
    0,
    -d / 2 - 0.4,
  );
  k.slab(
    gable.map(([x, y]) => [x * 1.06, y * 1.04 + top - 0.05] as [number, number]),
    0.3,
    C.trim,
    0,
    0,
    -d / 2 - 0.85,
    0,
    [gable.map(([x, y]) => [x * 0.92, y * 0.9 + top + 0.15] as [number, number])],
  );
  k.slab(arch(1.1, 1.1, 0, top + 1.6), 0.1, C.glass, 0, 0, -d / 2 - 0.86);
  k.cyl(0.08, 0.08, 1.2, 4, C.trim, 0, top + 4.3, -d / 2 - 0.4);
  // Red hip roof.
  k.hipRoof(w + 1.2, d + 1.2, 5, C.roof, 0, top);
  // Small dormers.
  for (const x of [-8, 8]) {
    k.at(x, top + 1.2, -d / 2 + 1.2, 0, () => {
      k.box(1.8, 1.6, 1.6, C.pink);
      k.slab(rect(1.0, 1.1, 0, 0.2), 0.1, C.glass, 0, 0, -0.83);
      k.gableRoof(1.6, 2.2, 1.0, C.roof, 0, 1.6, 0.1, Math.PI / 2);
    });
  }
}

/**
 * Stone bell tower (dzwonnica): a squat square shaft of rough stone with darker quoins,
 * arched sound openings near the top and a steep red pyramid roof.
 */
export function bellTower(k: Kit): void {
  const w = 7;
  const h = 17;
  k.box(w + 0.8, 1.2, w + 0.8, C.stoneDark);
  // Courses of stone in slightly different shades.
  for (let y = 1.2, i = 0; y < h; y += 1.6, i++) {
    k.box(w, Math.min(1.6, h - y), w, [C.stone, C.stoneLight, C.stone, C.stoneDark][i % 4], 0, y);
  }
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      for (let y = 1.2, i = 0; y < h; y += 1.1, i++) {
        const big = i % 2 === 0;
        k.box(
          big ? 1.3 : 0.9,
          1.1,
          big ? 0.9 : 1.3,
          C.stoneDark,
          sx * (w / 2 - 0.35),
          y,
          sz * (w / 2 - 0.35),
        );
      }
  sides(k, w, w, (_len, depth) => {
    k.slab(arch(1.2, 2.6, 0, h - 4.2), 0.1, C.ink, 0, 0, -depth / 2 - 0.03);
    k.slab(arch(1.8, 3, 0, h - 4.4), 0.2, C.stoneLight, 0, 0, -depth / 2 - 0.06, 0, [
      arch(1.2, 2.6, 0, h - 4.2),
    ]);
    k.slab(rect(0.5, 1.2, 0, 6), 0.1, C.ink, 0, 0, -depth / 2 - 0.03);
  });
  k.box(w + 0.9, 0.5, w + 0.9, C.stoneLight, 0, h);
  k.pyramid(w + 1.4, w + 1.4, 11, C.roof, 0, h + 0.5);
  k.cyl(0.35, 0.35, 0.7, 8, C.gold, 0, h + 11.3);
  k.box(0.12, 1.8, 0.12, C.gold, 0, h + 11.8);
  k.box(0.9, 0.12, 0.12, C.gold, 0, h + 12.9);
}

/** A clock face on the front of a tower frame (facing -z at depth z). */
function clock(k: Kit, y: number, z: number, r: number) {
  const disc = (rad: number, seg = 16): Outline =>
    Array.from({ length: seg }, (_, i) => {
      const a = (i / seg) * Math.PI * 2;
      return [Math.cos(a) * rad, y + Math.sin(a) * rad];
    });
  k.slab(disc(r + 0.25), 0.15, C.gold, 0, 0, z - 0.05);
  k.slab(disc(r), 0.15, C.dial, 0, 0, z - 0.12);
  k.box(0.14, r * 0.8, 0.08, C.ink, 0, y, z - 0.22); // minute hand, up
  k.box(r * 0.55, 0.18, 0.08, C.ink, r * 0.27, y - 0.09, z - 0.24); // hour hand, at three
}

/**
 * Co-cathedral: a white church with a steep red roof, buttresses and tall pointed windows,
 * and the town's skyline mark — a tall white clock tower with a green copper helmet.
 * Local frame: the nave runs along +x (altar east), the tower is at -x.
 */
export function coCathedral(k: Kit): void {
  const nave = 34;
  const wide = 15;
  const wallH = 13;
  const x0 = -nave / 2;
  k.box(nave, wallH, wide, C.white, 0, 0, 0);
  k.gableRoof(nave + 0.6, wide + 1.4, 9, C.roof, 0, wallH);
  // Apse at the east end: half an octagon with its own roof.
  k.at(nave / 2, 0, 0, 0, () => {
    k.cyl(wide / 2 - 0.5, wide / 2 - 0.5, wallH - 1.5, 8, C.white);
    k.lathe(
      [
        [0, 0],
        [wide / 2, 0],
        [0, 7],
      ],
      8,
      C.roof,
      0,
      wallH - 1.5,
    );
  });
  // Buttresses and pointed windows along both sides.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const x = x0 + 4 + i * 5.6;
      k.box(1.1, wallH - 2, 1.4, C.whiteShade, x, 0, side * (wide / 2 + 0.6));
      if (i < 5) {
        k.at(x + 2.8, 0, 0, side < 0 ? 0 : Math.PI, () => {
          k.slab(pointed(1.6, 6.5, 0, 3.5), 0.1, C.glass, 0, 0, -wide / 2 - 0.03);
          k.slab(pointed(2.2, 6.9, 0, 3.3), 0.15, C.whiteShade, 0, 0, -wide / 2 - 0.06, 0, [
            pointed(1.6, 6.5, 0, 3.5),
          ]);
        });
      }
    }
  }
  // The tower: three white stages with cornices, belfry openings, clocks, the green helmet.
  const tw = 8.5;
  k.at(x0 - tw / 2 + 0.5, 0, 0, 0, () => {
    k.box(tw + 0.6, 1.2, tw + 0.6, C.stoneLight);
    const stages = [16, 13, 10];
    let y = 1.2;
    stages.forEach((h, s) => {
      const sw = tw - s * 0.7;
      k.box(sw, h, sw, C.white, 0, y);
      k.box(sw + 0.6, 0.5, sw + 0.6, C.whiteShade, 0, y + h - 0.5);
      // Corner pilasters.
      for (const sx of [-1, 1])
        for (const sz of [-1, 1])
          k.box(0.7, h - 0.5, 0.7, C.whiteShade, sx * (sw / 2 - 0.2), y, sz * (sw / 2 - 0.2));
      sides(k, sw, sw, (_len, depth) => {
        if (s === 0) k.slab(pointed(1.2, 3.5, 0, y + 7), 0.1, C.glass, 0, 0, -depth / 2 - 0.03);
        if (s === 1) {
          k.slab(arch(1.4, 4.2, 0, y + 1.5), 0.1, C.ink, 0, 0, -depth / 2 - 0.03);
          clock(k, y + h - 3.2, -depth / 2, 1.6);
        }
        if (s === 2) k.slab(arch(1.8, 4.5, 0, y + 2.5), 0.1, C.ink, 0, 0, -depth / 2 - 0.03);
      });
      y += h;
    });
    // Baroque helmet: a bell, a lantern, a small onion and a cross.
    k.lathe(
      [
        [0, 0],
        [4.4, 0],
        [4.6, 0.6],
        [4.0, 2.2],
        [2.6, 4.0],
        [1.3, 4.9],
        [1.2, 5.4],
        [0, 5.4],
      ],
      12,
      C.copper,
      0,
      y,
    );
    k.cyl(1.0, 1.1, 2.6, 8, C.white, 0, y + 5.4);
    k.lathe(
      [
        [0, 0],
        [1.3, 0],
        [1.5, 0.7],
        [1.0, 1.6],
        [0.35, 2.4],
        [0.2, 3.4],
        [0, 3.4],
      ],
      10,
      C.copper,
      0,
      y + 8,
    );
    k.box(0.15, 2.4, 0.15, C.gold, 0, y + 11.3);
    k.box(1.1, 0.15, 0.15, C.gold, 0, y + 12.8);
  });
}

/**
 * Old Castle (Stary Zamek): white wings round the Renaissance arcaded courtyard ("little
 * Wawel": three tiers of arcades with balustrades), a square crenellated tower at one corner,
 * and a gate in the front wing through which the courtyard can be seen.
 * Local frame: the gate is in the front (-z) wing.
 */
export function oldCastle(k: Kit): void {
  const w = 30;
  const d = 28;
  const wing = 6.5;
  const h = 13;
  const cw = w - 2 * wing; // courtyard
  const cd = d - 2 * wing;
  const gateW = 4.4;
  const gateH = 5;
  // Wings (the front one split by the gate).
  k.box((w - gateW) / 2, h, wing, C.white, -(w + gateW) / 4, 0, -d / 2 + wing / 2);
  k.box((w - gateW) / 2, h, wing, C.white, (w + gateW) / 4, 0, -d / 2 + wing / 2);
  k.box(gateW, h - gateH - 0.5, wing, C.white, 0, gateH + 0.5, -d / 2 + wing / 2);
  k.slab(arch(gateW + 1.2, gateH + 1.1, 0, 0), 0.4, C.stoneLight, 0, 0, -d / 2 - 0.15, 0, [
    arch(gateW, gateH + 0.5, 0, 0),
  ]);
  k.box(w, h, wing, C.white, 0, 0, d / 2 - wing / 2);
  k.box(wing, h, cd, C.white, -w / 2 + wing / 2, 0, 0);
  k.box(wing, h, cd, C.white, w / 2 - wing / 2, 0, 0);
  // Roofs.
  k.gableRoof(w + 0.8, wing + 1, 4, C.roofDark, 0, h, -d / 2 + wing / 2);
  k.gableRoof(w + 0.8, wing + 1, 4, C.roofDark, 0, h, d / 2 - wing / 2);
  k.gableRoof(cd, wing + 1, 4, C.roofDark, -w / 2 + wing / 2, h, 0, Math.PI / 2);
  k.gableRoof(cd, wing + 1, 4, C.roofDark, w / 2 - wing / 2, h, 0, Math.PI / 2);
  // Outer windows: three storeys, plain rectangles in deep reveals.
  sides(k, w, d, (len, depth, i) => {
    const n = Math.floor(len / 4);
    for (let c = 0; c < n; c++) {
      const x = -len / 2 + (len / n) * (c + 0.5);
      if (i === 0 && Math.abs(x) < gateW) continue;
      for (const y of [1.6, 5.8, 9.6]) {
        k.slab(rect(1.2, 2.2, x, y), 0.1, C.glass, 0, 0, -depth / 2 - 0.03);
        k.slab(rect(1.6, 2.6, x, y - 0.2), 0.12, C.whiteShade, 0, 0, -depth / 2 - 0.05, 0, [
          rect(1.2, 2.2, x, y),
        ]);
      }
    }
  });
  // The arcaded courtyard: three tiers along every inner side.
  const tiers = [
    { y: 0, h: 4.4, span: 3.2, col: 0.32, rail: false },
    { y: 4.4, h: 4.0, span: 3.2, col: 0.26, rail: true },
    { y: 8.4, h: 3.6, span: 1.6, col: 0.16, rail: true },
  ];
  const inner: [number, number, number, number][] = [
    [0, -cd / 2, 0, cw],
    [0, cd / 2, Math.PI, cw],
    [-cw / 2, 0, Math.PI / 2, cd],
    [cw / 2, 0, -Math.PI / 2, cd],
  ];
  inner.forEach(([x, z, ry, len], side) => {
    k.at(x, 0, z, ry, () => {
      // Shaded back wall of the galleries (open at the gate, in the front wing).
      if (side === 0) {
        const part = (len - gateW) / 2;
        for (const sx of [-1, 1])
          k.box(part, h, 0.3, C.whiteShade, (sx * (gateW + part)) / 2, 0, -0.2);
        k.box(gateW, h - gateH - 0.5, 0.3, C.whiteShade, 0, gateH + 0.5, -0.2);
      } else {
        k.box(len, h, 0.3, C.whiteShade, 0, 0, -0.2);
      }
      for (const t of tiers) {
        const n = Math.max(1, Math.round(len / t.span));
        const span = len / n;
        const front = 2.4;
        // Floor slab / entablature.
        k.box(len, 0.45, front + 0.3, C.stoneLight, 0, t.y + t.h - 0.45, front / 2);
        // Arches between columns.
        for (let c = 0; c < n; c++) {
          const cx = -len / 2 + span * (c + 0.5);
          const outer = rect(span, t.h - 0.45, cx, t.y);
          k.slab(outer, 0.3, C.white, 0, 0, front, 0, [
            arch(span - t.col * 2.4, t.h - 0.9, cx, t.y),
          ]);
        }
        for (let c = 0; c <= n; c++) {
          const cx = -len / 2 + span * c;
          k.cyl(t.col, t.col * 1.15, t.h - 0.45, 8, C.stoneLight, cx, t.y, front);
        }
        if (t.rail) {
          k.box(len, 0.15, 0.3, C.stoneLight, 0, t.y + 1.05, front);
          for (let b = 0.3; b < len; b += 0.55)
            k.box(0.16, 1.0, 0.16, C.stoneLight, -len / 2 + b, t.y + 0.05, front);
        }
      }
    });
  });
  k.box(cw - 5, 0.05, cd - 5, C.stoneLight, 0, 0.02, 0); // courtyard paving
  // The square tower at the back-right corner, with machicolations and battlements.
  const tw = 9;
  const th = 27;
  k.at(w / 2 - tw / 2 + 1, 0, d / 2 - tw / 2 + 1, 0, () => {
    k.box(tw, th, tw, C.white);
    k.box(tw + 1.2, 1.2, tw + 1.2, C.whiteShade, 0, th);
    for (const s of [-1, 1]) {
      for (let m = 0; m < 5; m++) {
        const o = -tw / 2 - 0.3 + m * ((tw + 0.6) / 4);
        k.box(1, 1.3, 0.6, C.white, o, th + 1.2, s * (tw / 2 + 0.3));
        k.box(0.6, 1.3, 1, C.white, s * (tw / 2 + 0.3), th + 1.2, o);
      }
    }
    sides(k, tw, tw, (_len, depth) => {
      for (const y of [5, 11, 17, 22.5])
        k.slab(rect(1.1, 2.0, 0, y), 0.1, C.glass, 0, 0, -depth / 2 - 0.03);
    });
  });
}

/**
 * Chinese House (Domek Chiński): a small octagonal pavilion with an open colonnade round a
 * pale yellow core, a smaller upper storey and two flared, stepped pagoda roofs.
 */
export function chineseHouse(k: Kit): void {
  k.cyl(4.6, 4.8, 0.6, 8, C.stoneLight);
  k.cyl(2.6, 2.6, 3.4, 8, C.yellow, 0, 0.6);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    k.cyl(0.16, 0.18, 3.4, 6, C.trim, Math.cos(a) * 4, 0.6, Math.sin(a) * 4);
  }
  // Doors and windows on the core.
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    k.at(Math.cos(a) * 2.45, 0.6, Math.sin(a) * 2.45, -a - Math.PI / 2, () => {
      if (i % 2 === 0) k.slab(rect(1.1, 2.4, 0, 0), 0.1, C.green, 0, 0, 0);
      else k.slab(arch(0.8, 1.4, 0, 1.0), 0.1, C.glass, 0, 0, 0);
    });
  }
  const flare = (r0: number, r1: number, h: number): [number, number][] => [
    [0, 0],
    [r0, 0],
    [r0 * 0.93, h * 0.18],
    [r0 * 0.78, h * 0.42],
    [r1 + (r0 - r1) * 0.35, h * 0.72],
    [r1, h],
    [0, h],
  ];
  k.lathe(flare(5.4, 2.4, 1.9), 8, C.roofDark, 0, 4.0);
  k.cyl(2.2, 2.2, 2.2, 8, C.yellow, 0, 5.9);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    k.at(Math.cos(a) * 2.15, 6.4, Math.sin(a) * 2.15, -a - Math.PI / 2, () =>
      k.slab(rect(0.7, 1.0, 0, 0), 0.1, C.glass, 0, 0, 0),
    );
  }
  k.lathe(flare(3.6, 0.25, 2.6), 8, C.roofDark, 0, 8.1);
  k.cyl(0.25, 0.25, 0.6, 6, C.gold, 0, 10.7);
  k.lathe(
    [
      [0, 0],
      [0.35, 0.2],
      [0.3, 0.6],
      [0, 1.2],
    ],
    6,
    C.gold,
    0,
    11.3,
  );
}

/** New Castle (the Habsburg palace): a long, symmetrical cream facade with a pedimented centre. */
export function newCastle(k: Kit): void {
  const w = 58;
  const d = 15;
  const h = 12;
  k.box(w + 0.6, 0.8, d + 0.6, C.stoneLight);
  k.box(w, h, d, C.cream, 0, 0.8);
  k.box(w + 0.6, 0.5, d + 0.6, C.trim, 0, h + 0.5);
  k.box(w + 0.3, 0.3, d + 0.3, C.trim, 0, 0.8 + h / 2);
  // Centre risalit with columns and a pediment.
  k.box(14, h, 1.2, C.cream, 0, 0.8, -d / 2 - 0.6);
  for (let c = 0; c < 6; c++)
    k.cyl(0.4, 0.45, h - 0.6, 10, C.trim, -6 + c * 2.4, 0.8, -d / 2 - 1.5);
  k.slab(
    [
      [-7.6, 0],
      [7.6, 0],
      [0, 3.4],
    ].map(([x, y]) => [x, y + h + 1] as [number, number]),
    1.6,
    C.trim,
    0,
    0,
    -d / 2 - 0.6,
  );
  for (const sx of [-1, 1]) k.box(10, h, 0.8, C.cream, sx * (w / 2 - 5), 0.8, -d / 2 - 0.4);
  sides(k, w, d, (len, depth, i) => {
    const n = Math.floor(len / 3.6);
    for (let c = 0; c < n; c++) {
      const x = -len / 2 + (len / n) * (c + 0.5);
      const z = -depth / 2 - (i === 0 && (Math.abs(x) < 7 || Math.abs(x) > w / 2 - 10) ? 1.0 : 0);
      if (i === 0 && Math.abs(x) < 7) continue;
      win(k, x, 2.2, 1.2, 2.6, z, false);
      win(k, x, 0.8 + h / 2 + 1.2, 1.2, 2.8, z, false);
    }
  });
  k.hipRoof(w + 1.2, d + 1.2, 5, C.roofDark, 0, h + 1);
}

/** St Florian fountain: an octagonal stone basin with a column and the saint's statue. */
export function florianFountain(k: Kit): void {
  k.cyl(3.2, 3.4, 0.9, 8, C.stoneLight);
  k.cyl(2.8, 2.8, 0.75, 8, C.water, 0, 0.2);
  k.cyl(0.7, 0.9, 1.4, 8, C.stone, 0, 0.9);
  k.cyl(0.35, 0.45, 3.2, 8, C.stoneLight, 0, 2.3);
  k.box(1.1, 0.4, 1.1, C.stone, 0, 5.5);
  // The statue: a Roman soldier pouring water (a simple, readable silhouette).
  k.cyl(0.35, 0.5, 1.4, 8, C.stoneLight, 0, 5.9);
  k.cyl(0.32, 0.3, 0.6, 8, C.stoneLight, 0, 7.3);
  k.add(sphere(0.28), C.stoneLight, matrixAt(0, 8.15, 0));
  k.box(0.18, 1.8, 0.18, C.stoneDark, 0.55, 6.3, 0); // the lance
  k.box(0.5, 0.35, 0.35, C.stoneLight, -0.45, 7.0, -0.2); // the bucket
}

/** An ornate Rynek lamp: a dark iron post with a lantern. */
export function lamp(k: Kit): void {
  k.cyl(0.25, 0.32, 0.6, 8, C.iron);
  k.cyl(0.08, 0.12, 4, 6, C.iron, 0, 0.6);
  k.cyl(0.32, 0.2, 0.7, 6, C.gold, 0, 4.6);
  k.cyl(0.05, 0.36, 0.35, 6, C.iron, 0, 5.3);
}

// --- small helpers -------------------------------------------------------------------------

function sphere(r: number): THREE.BufferGeometry {
  return new THREE.IcosahedronGeometry(r, 1);
}

function matrixAt(x: number, y: number, z: number): THREE.Matrix4 {
  return new THREE.Matrix4().makeTranslation(x, y, z);
}

/** A pointed (Gothic) arch outline. */
function pointed(w: number, h: number, x0 = 0, y0 = 0, seg = 6): Outline {
  const r = w; // equilateral arch: each side an arc of radius w
  const spring = y0 + h - w * 0.866;
  const pts: Outline = [
    [x0 - w / 2, y0],
    [x0 + w / 2, y0],
  ];
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * (Math.PI / 3);
    pts.push([x0 - w / 2 + Math.cos(a) * r, spring + Math.sin(a) * r]);
  }
  for (let i = seg; i >= 0; i--) {
    const a = (i / seg) * (Math.PI / 3);
    pts.push([x0 + w / 2 - Math.cos(a) * r, spring + Math.sin(a) * r]);
  }
  // Drop the duplicate apex point.
  return pts.filter(
    (p, i) => i === 0 || Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) > 1e-6,
  );
}
