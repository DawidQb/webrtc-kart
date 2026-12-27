import { contains, type P2 } from '../real-town/roof';
import type { FlatsWall } from '../real-town/masonry';
import { CODE } from './materials';
import type { WindowName } from './names';
import { hash, pierced, pipe, shops, surround, Wall, type Opening, type Put } from './relief';

/**
 * The block along the west side of Plac Artystów, of the 1950s: shops in a dark ground floor, over
 * them three storeys in off-white with cream bands, every other window with a balcony whose railing
 * bulges, and an attic above the cornice. After photographs of 2006 (when it was still brown), 2014
 * and a later one of the PTTK.
 */
export const ARTISTS_BLOCK: P2 = [-292, 58];
export const OFF_WHITE = 0xe9e8dc;
/** In the town's storeys of 2.8 m: 13.9 m to the top of its attic. */
export const STOREYS = 4.7;

const [BANDS, SHOPS, DARK, SLAB] = [0xe8dcae, 0xa09f98, 0x4d4e4d, 0xd3d1c9];
const [SILVER, IRON] = [0xcfd2d1, 0x2b2d2f];
const paint = { code: CODE.paint };

export const isArtistsBlock = (ring: P2[]): boolean => contains(ring, ARTISTS_BLOCK);

/** The ground floor, a storey, and how far under the top the cornice is. */
const [GROUND, STOREY, ATTIC] = [3.75, 3.03, 0.86];
const FLOORS = 3;

/** A bar bent through these points (along, up, out), seen from in front and from both sides. */
function bent(w: Wall, points: number[][], [du, dout]: [number, number], hex: number): void {
  const flat = [0, 1, 2, 3].map(() => [0, 0]);
  const T = 0.013;
  for (let i = 1; i < points.length; i++) {
    const [p, q] = [points[i - 1], points[i]];
    // Its width lies along (du, dout), its depth inwards.
    const at = ([u, y, o]: number[], side: number, deep: number) =>
      w.at(
        u + du * side * T + dout * -deep * T * 2,
        y,
        o + dout * side * T - Math.abs(du) * deep * T * 2,
      );
    const quad = (a: [number, number], b: [number, number]) =>
      w.put([at(p, ...a), at(p, ...b), at(q, ...b), at(q, ...a)], flat, CODE.paint, hex);
    quad([-1, 0], [1, 0]);
    quad([1, 0], [1, 1]);
    quad([-1, 1], [-1, 0]);
  }
}

const HALF = 0.98;
const DEEP = 0.86;
/** How far a railing bulges, by its height. */
const BELLY = [
  [0.02, 0],
  [0.2, 0.15],
  [0.42, 0.12],
  [0.68, 0.02],
  [0.95, 0],
];

function balcony(w: Wall, u: number, y: number, hex: number, blooms: boolean): void {
  w.block([u - HALF - 0.04, y - 0.17, u + HALF + 0.04, y], DEEP + 0.06, SLAB, {
    code: CODE.material('concrete'),
  });
  const rail = (y0: number, y1: number) => {
    w.block([u - HALF, y0, u + HALF, y1], DEEP, hex, { ...paint, back: DEEP - 0.035 });
    for (const s of [-1, 1])
      w.block([u + s * HALF - 0.018, y0, u + s * HALF + 0.018, y1], DEEP, hex, paint);
  };
  rail(y + 0.95, y + 0.99);
  rail(y + 0.02, y + 0.045);
  const N = 15;
  for (let k = 0; k <= N; k++) {
    const x = u - HALF + (2 * HALF * k) / N;
    bent(
      w,
      BELLY.map(([h, b]) => [x, y + h, DEEP - 0.01 + b]),
      [1, 0],
      hex,
    );
  }
  for (const s of [-1, 1])
    for (let k = 1; k <= 5; k++) {
      const out = (DEEP * k) / 6;
      bent(
        w,
        BELLY.map(([h, b]) => [u + s * (HALF + b * 0.8), y + h, out]),
        [0, -s],
        hex,
      );
    }
  if (!blooms) return;
  // Geraniums in a box on the railing.
  w.block([u - HALF, y + 0.8, u + HALF, y + 0.97], DEEP + 0.2, 0x6b4630, { back: DEEP });
  for (let k = 0; k < 70; k++) {
    const [a, b, c] = [hash(u, k, 1), hash(y, k, 2), hash(u, y, k)];
    const [x, h, o] = [u - HALF + a * 2 * HALF, y + 0.84 + b * 0.33, DEEP + 0.03 + c * 0.26];
    const s = 0.05 + c * 0.03;
    w.put(
      [
        w.at(x - s, h - s * 0.4, o),
        w.at(x + s * 0.3, h - s, o + 0.03),
        w.at(x + s, h + s * 0.5, o),
        w.at(x - s * 0.3, h + s, o - 0.02),
      ],
      [0, 1, 2, 3].map(() => [0.2, 0]),
      CODE.cloth,
      k % 4 ? (k % 3 ? 0xc2241f : 0xdb3f33) : 0x4c7434,
    );
  }
}

const PANES: WindowName[] = ['blind', 'lace', 'blind', 'plants'];

/** One wall of it: in relief for near by, and plain with drawn windows for further away. */
export function artistsWall(
  { from, to, base, top }: FlatsWall,
  puts: (x: number, z: number, nx: number, nz: number) => { near: Put | null; far: Put },
): void {
  const L = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const [nx, nz] = [-(to[1] - from[1]) / L, (to[0] - from[0]) / L];
  const { near, far } = puts((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, nx, nz);
  const h = top - base;
  const square = nx * 0.893 + nz * 0.45 > 0.7;
  const street = nx * 0.45 - nz * 0.893 > 0.7;
  const gable = nz * 0.893 - nx * 0.45 > 0.7;
  const bays = L < 2.6 ? 0 : gable ? 2 : Math.max(1, Math.round(L / 3.2));
  const at = (k: number) => (gable ? [0.3, 0.7][k] : (k + 0.5) / bays) * L;
  // Balconies only in the longer part that faces the square.
  const out = (k: number) => square && L > 20 && k % 2 === 1;
  const holes = (f: number): Opening[] =>
    Array.from({ length: bays }, (_, k): Opening => {
      const y = GROUND + f * STOREY;
      const luck = hash(k, f, Math.round(L));
      return out(k)
        ? { u: at(k), w: 1.28, y0: y + 0.05, y1: y + 2.42, window: 'balcony', way: true }
        : { u: at(k), w: 1.42, y0: y + 0.9, y1: y + 2.42, window: PANES[Math.floor(luck * 4)] };
    });
  const cornice = h - ATTIC;
  for (const put of near ? [far, near] : [far]) {
    const w = new Wall(put, [from[0], base, from[1]], to, h, OFF_WHITE);
    w.panel([0, GROUND + FLOORS * STOREY, L, h], 0);
    // (It hides the sheet metal round the roof, but for its edge.)
    w.block([0, h - 0.01, L, h + 0.34], 0.03, OFF_WHITE);
    w.block([0, cornice - 0.2, L, cornice - 0.04], 0.2, OFF_WHITE, { ends: true });
    w.block([0, cornice - 0.04, L, cornice + 0.08], 0.42, SLAB, { ends: true });
    if (put === far) {
      w.panel([0, GROUND, L, GROUND + FLOORS * STOREY], 0);
      w.panel([0, 0, L, GROUND], 0, undefined, SHOPS);
      for (let k = 0; k < bays; k++) {
        if ((square || street) && L > 5)
          w.panel(
            [at(k) - 1.2, 0.5, at(k) + 1.2, 2.85],
            0.03,
            CODE.glazing,
            0x2b3338,
            0.9,
            [0.03, 0.6, 0.22, 0.1],
          );
        for (let f = 0; f < FLOORS; f++) {
          const o = holes(f)[k];
          const [a, b] = [o.u - o.w / 2, o.u + o.w / 2];
          w.panel([a - 0.14, o.y0 - 0.1, b + 0.14, o.y1 + 0.14], 0.02, undefined, BANDS);
          w.panel(
            [a, o.y0, b, o.y1],
            0.04,
            CODE.flatsSun,
            OFF_WHITE,
            0.8,
            [2.254, 0.8, 2.746, 0.307],
          );
          if (out(k)) {
            const y = GROUND + f * STOREY;
            w.block([a - 0.35, y - 0.17, b + 0.35, y], DEEP, SLAB);
            w.panel([a - 0.35, y, b + 0.35, y + 0.95], DEEP, CODE.paint, 0xa9adab);
          }
        }
      }
      continue;
    }
    // The ground floor, with a dark moulding above it.
    const low = new Wall(put, [from[0], base, from[1]], to, GROUND - 0.12, SHOPS);
    if ((square || street) && L > 5) shops(low, bays, HOUSE);
    else {
      low.panel([0, 0, L, GROUND - 0.12], 0);
      low.block([0, 0, L, 0.4], 0.04, DARK);
    }
    w.block([0, GROUND - 0.14, L, GROUND + 0.02], 0.1, DARK);
    for (let f = 0; f < FLOORS; f++) {
      const y = GROUND + f * STOREY;
      const all = holes(f);
      pierced(w, y, y + STOREY, all);
      for (const o of all) surround(w, o, 0.15, BANDS, 0.045);
      // A band at the height of the floor, between the balconies.
      if (f && L > 2.6) {
        let u0 = 0;
        for (const o of [...all.filter((v) => v.way), { u: L + HALF, w: 0 }]) {
          w.block([u0, y - 0.05, Math.min(L, o.u - HALF - 0.05), y + 0.04], 0.03, BANDS);
          u0 = o.u + HALF + 0.05;
        }
      }
      all.forEach((o, k) => {
        if (!o.way) return;
        const luck = hash(k, f, 77);
        balcony(w, o.u, y, luck < 0.2 ? IRON : SILVER, luck > 0.62);
      });
    }
    if (L > 6) pipe(w, 0.2, GROUND, 0x9a9c98);
  }
}

/** (A number with which the ground floor keeps the colour that it is given.) */
const HOUSE = [0.11, 0.23, 0.37, 0.41, 0.53, 0.67].find((v) => hash(v, 5) < 0.5)!;

/** Chimneys along the ridge, each with a row of pots. */
const CHIMNEYS: P2[] = [
  [-290.5, 49.5],
  [-296.2, 61.2],
  [-301.5, 72.5],
];

type Box = (
  x: number,
  y: number,
  z: number,
  size: [number, number, number],
  a: number,
  hex: number,
) => void;

export function artistsRoof({ top }: FlatsWall, box: Box): void {
  const a = Math.atan2(0.893, -0.45);
  for (const [x, z] of CHIMNEYS) {
    box(x, top - 0.3, z, [2.6, 1.55, 0.8], a, 0xe6e4da);
    box(x, top + 1.25, z, [2.8, 0.1, 1], a, SLAB);
    for (let k = -2; k <= 2; k++)
      box(x - 0.45 * k * 0.5, top + 1.35, z + 0.893 * k * 0.5, [0.2, 0.4, 0.2], a, 0x8a8378);
  }
}
