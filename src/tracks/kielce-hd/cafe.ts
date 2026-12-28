import type { Decals } from './decals';
import type { HdMasonry } from './masonry';
import { CODE } from './materials';
import { supporter } from './people';
import { Piece, type P3 } from './pieces';
import { hash } from './relief';

/** The cafés' tables on the Rynek and along Sienkiewicza, and who sits at them. */

const [IRON, CANE, POLE] = [0x2a2d2f, 0xa07c50, 0xd9dad6];

/** Metres from the middle of the table to those of the chairs. */
const AWAY = 0.78;

export function buildCafes(m: HdMasonry, decals: Decals): void {
  for (const { at, hex } of m.cafes) {
    const [x, , z] = at;
    const luck = (i: number) => hash(x, z, i);
    const { near, far } = m.standing(x, z);
    const turn = luck(0) * 1.5;
    for (const [put, fine] of [
      [near, true],
      [far, false],
    ] as const) {
      const p = new Piece(put, at, turn);
      sunshade(p, fine, hex);
      table(p, fine, luck);
      for (let k = 0; k < 4; k++) chair(new Piece(put, seatOf(at, turn, k), yawOf(turn, k)), fine);
    }
    for (let k = 0; k < 4; k++) {
      // (Seldom is a table empty, and seldom full.)
      if (luck(k + 1) > 0.58) continue;
      const [sx, sy, sz] = seatOf(at, turn, k, AWAY - 0.02);
      const chances = [5, 6, 7, 8].map((i) => luck(i + k * 9)) as [number, number, number, number];
      supporter(m, [sx, sy, sz], yawOf(turn, k) + (luck(k + 50) - 0.5) * 0.3, chances, 'table');
    }
    if (luck(60) < 0.45) board(m, decals, at, luck(61) * 6.3);
  }
}

/** Which way whoever sits on a chair looks: at the table. */
const yawOf = (turn: number, k: number) => turn + (k * Math.PI) / 2;
const seatOf = (
  [x, y, z]: [number, number, number],
  turn: number,
  k: number,
  away = AWAY,
): [number, number, number] => {
  const a = yawOf(turn, k);
  return [x - Math.sin(a) * away, y, z - Math.cos(a) * away];
};

function sunshade(p: Piece, fine: boolean, hex: number): void {
  p.pipe(
    [
      [0, 0, 0],
      [0, 2.86, 0],
    ],
    0.024,
    fine ? 8 : 4,
    POLE,
  );
  // Eight ribs; the cloth sags between them, and hangs over the edge.
  const at = (k: number, r: number, u: number): P3 => {
    const a = (k / 8) * Math.PI * 2;
    return [Math.cos(a) * r, u, -Math.sin(a) * r];
  };
  const rows = fine
    ? [
        [1.72, 2.2],
        [1.7, 2.36],
        [0.9, 2.62],
        [0.02, 2.84],
      ]
    : [
        [1.7, 2.3],
        [0.02, 2.84],
      ];
  const cloth = CODE.render;
  for (let k = 0; k < 8; k++)
    for (let i = 0; i + 1 < rows.length; i++) {
      const [[r0, u0], [r1, u1]] = [rows[i], rows[i + 1]];
      const q = [at(k, r0, u0), at(k + 1, r0, u0), at(k + 1, r1, u1), at(k, r1, u1)];
      p.flat(q, hex, cloth);
      // (From below the sun shines through a little.)
      const low = q.map(([r, u, o]): P3 => [r, u - 0.008, o]).reverse();
      p.flat(low, dim(hex, 0.72), cloth);
    }
}

const dim = (hex: number, k: number): number =>
  [16, 8, 0].reduce((h, s) => h | (Math.round(((hex >> s) & 255) * k) << s), 0);

function table(p: Piece, fine: boolean, luck: (i: number) => number): void {
  const n = fine ? 18 : 8;
  p.turned(
    [0, 0],
    [
      [0.04, 0.7],
      [0.45, 0.71],
      [0.45, 0.745],
      [0.002, 0.747],
    ],
    n,
    0x8f6a48,
    CODE.material('wood'),
  );
  // The parasol's foot under it.
  p.turned(
    [0, 0],
    [
      [0.27, 0],
      [0.27, 0.05],
      [0.1, 0.09],
      [0.045, 0.12],
      [0.045, 0.7],
    ],
    fine ? 12 : 5,
    IRON,
  );
  if (!fine) return;
  for (let k = 0; k < 4; k++) {
    if (luck(k + 1) > 0.58) continue;
    // (As the chairs stand: the first behind the table, then on the right …)
    const a = (k * Math.PI) / 2;
    const [r, o] = [-Math.sin(a) * 0.27, -Math.cos(a) * 0.27];
    const kind = luck(k + 20);
    if (kind < 0.55) {
      p.turned(
        [r, o],
        [
          [0.03, 0.748],
          [0.075, 0.757],
          [0.078, 0.76],
        ],
        12,
        0xf3f2ee,
      );
      p.turned(
        [r, o],
        [
          [0.022, 0.757],
          [0.036, 0.8],
          [0.038, 0.82],
        ],
        10,
        0xf3f2ee,
      );
      p.turned(
        [r, o],
        [
          [0.035, 0.812],
          [0.001, 0.813],
        ],
        10,
        0x4a2c1a,
      );
    } else {
      const drink = kind < 0.75 ? 0xe0902c : 0xd9d07a;
      p.turned(
        [r, o],
        [
          [0.028, 0.748],
          [0.034, 0.86],
        ],
        10,
        drink,
      );
      p.turned(
        [r, o],
        [
          [0.034, 0.86],
          [0.001, 0.861],
        ],
        10,
        0xf4f1e6,
      );
    }
    if (luck(k + 30) < 0.4) {
      const [cr, co] = [r + Math.cos(a) * 0.15, o - Math.sin(a) * 0.15];
      p.turned(
        [cr, co],
        [
          [0.04, 0.748],
          [0.085, 0.756],
        ],
        12,
        0xf3f2ee,
      );
      p.box(
        [cr - 0.035, 0.755, co - 0.03],
        [cr + 0.035, 0.8, co + 0.03],
        luck(k + 40) < 0.5 ? 0x5a3420 : 0xe8d49a,
      );
    }
  }
  p.box([-0.09, 0.747, 0.05], [-0.03, 0.83, 0.07], 0x7a2f3c);
}

/** A chair whose front is towards +out: whoever sits on it looks that way. */
function chair(p: Piece, fine: boolean): void {
  const cane = { code: CODE.material('wood'), under: true };
  p.box([-0.21, 0.42, -0.2], [0.21, 0.46, 0.22], CANE, cane);
  p.box([-0.2, 0.6, -0.27], [0.2, 0.9, -0.235], CANE, cane);
  const legs: P3[][] = [-0.19, 0.19].flatMap((r) => [
    [
      [r, 0, 0.2],
      [r, 0.43, 0.18],
    ],
    [
      [r, 0, -0.24],
      [r, 0.45, -0.2],
      [r, 0.92, -0.26],
    ],
  ]);
  for (const leg of legs) p.pipe(leg, 0.014, fine ? 5 : 3, IRON);
  if (fine)
    for (const r of [-0.23, 0.23])
      p.pipe(
        [
          [r, 0.66, -0.25],
          [r, 0.66, 0.1],
          [r, 0.43, 0.16],
        ],
        0.014,
        5,
        CANE,
      );
}

/** Today's cakes, on a board that stands before the tables. */
function board(m: HdMasonry, decals: Decals, [x, y, z]: number[], a: number): void {
  for (let k = 0; k < 9; k++) {
    const yaw = a + k * 0.7;
    const [bx, bz] = [x + Math.sin(yaw) * 2, z + Math.cos(yaw) * 2];
    if (m.blocked(bx, bz, 0.35)) continue;
    const { near, far } = m.standing(bx, bz);
    for (const put of [near, far])
      for (const [turn, lean] of [
        [0, 1],
        [Math.PI, 1],
      ]) {
        const p = new Piece(put, [bx, y, bz], yaw + turn);
        const q: P3[] = [
          [-0.3, 0, 0.22 * lean],
          [0.3, 0, 0.22 * lean],
          [0.3, 0.98, 0.02],
          [-0.3, 0.98, 0.02],
        ];
        p.flat(q, 0x7a5a3c);
        p.flat(q.map(([r, u, o]): P3 => [r, u, o - 0.012]).reverse(), 0x5a412a);
        if (put === near)
          decals.put(
            'menu',
            q.map(([r, u, o]) => p.at([r * 0.96, 0.05 + u * 0.94, o + 0.004 - u * 0.006])),
          );
      }
    m.busy.push([bx, bz, 0.4]);
    return;
  }
}
