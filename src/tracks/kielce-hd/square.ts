import type { P2 } from '../real-town/roof';
import type { Sign } from '../real-town/spec';
import type { Track } from '../track';
import { KIELEK } from './boar';
import { LENGTH, PLACES } from './lap';
import type { HdMasonry } from './masonry';
import { CODE } from './materials';
import { Wall } from './relief';

/** What the race's turn through Plac Artystów needs: boards that show the way, and a clear view. */

/** A place in the square: metres along Sienkiewicza (the way the race goes) and away from it. */
export const inSquare = (along: number, away: number): P2 => [
  -256.33 - 0.893 * along - 0.45 * away,
  34.97 - 0.45 * along + 0.893 * away,
];

/** Metres from where the square's houses begin to the boards of each bend, both to the left. */
const BENDS = [
  [18, 32],
  [121, 138],
];
const PITCH = 2.4;
const FLAT = [0, 1, 2, 3].map(() => [0, 0]);
const [RED, WHITE, GREY] = [0xc4161c, 0xf4f4f0, 0x8d9194];

/** Before each of the two bends at the street: white arrows on red, as on Polish roads. */
function arrows(m: HdMasonry, t: Track): void {
  for (const [from, to] of BENDS)
    for (let s = from; s <= to; s += PITCH) {
      const { x, y, z, yaw } = t.pointAt(PLACES.artystowFrom * t.length + s, -t.wallOffset - 0.42);
      if (m.blocked(x, z, 0.5)) continue;
      m.goto(x, z, true);
      m.busy.push([x, z, 0.75]);
      // They face the middle of the road some way back.
      const a = yaw - 0.35;
      const [fx, fz] = [-Math.sin(a), -Math.cos(a)];
      const [lx, lz] = [-fz, fx];
      const at = (left: number, up: number, out: number): [number, number, number] => [
        x + lx * left + fx * out,
        y + up,
        z + lz * left + fz * out,
      ];
      for (const k of [-0.36, 0.36]) {
        const [px, , pz] = at(k, 0, -0.06);
        m.box(px, y - 0.2, pz, [0.05, 2.35, 0.05], -a, 'sheet', GREY);
      }
      const [bx, , bz] = at(0, 0, -0.02);
      m.box(bx, y + 1.2, bz, [1.02, 1.02, 0.02], -a, 'sheet', GREY);
      const { near, far } = m.standing(x, z);
      const [p, q] = [at(0.5, 1.21, 0), at(-0.5, 0, 0)];
      for (const put of [near, far]) {
        const w = new Wall(put, p, [q[0], q[2]], 1, RED);
        w.panel([0, 0, 1, 1], 0.005, CODE.paint);
        // Two arrows, of two halves each: from the tip in the middle up, and down.
        for (const tip of [0.08, 0.5])
          for (const k of [-1, 1]) {
            const [u, v, thick] = [tip + 0.34, 0.5 + k * 0.42, 0.22];
            const half = [
              [tip, 0.5],
              [tip + thick, 0.5],
              [u + thick - 0.1, v],
              [u - 0.1, v],
            ].map(([c, d]) => w.at(c, d, 0.012));
            put(k > 0 ? half : half.reverse(), FLAT, CODE.paint, WHITE);
          }
      }
    }
}

/** From here on (degrees from north over east, metres) the drivers see him: nobody stands there. */
const VIEW: [bearing: number, away: number, r: number][] = [
  [14, 11, 3.2],
  [-4, 9.6, 2.6],
  [-22, 9.2, 2.4],
  [32, 12.5, 3],
];

export function throughSquare(m: HdMasonry, t: Track): void {
  for (const [bearing, away, r] of VIEW) {
    const a = (bearing * Math.PI) / 180;
    m.busy.push([KIELEK[0] + Math.sin(a) * away, KIELEK[1] - Math.cos(a) * away, r]);
  }
  arrows(m, t);
}

/** Where the race leaves the street, behind the arrows: the brown sign to a sight. */
const TO_KIELEK: Sign = {
  at: PLACES.artystowFrom + 22.4 / LENGTH,
  side: -1,
  w: 3.6,
  h: 1.39,
  y: 2.5,
  bg: '#6d3f1d',
  fg: '#ffffff',
  text: ['← Kiełek', '← Plac Artystów'],
};

/** The square's own sign stands in it, round the corner. */
export const squareSigns = (signs: Sign[]): Sign[] => [
  ...signs.map((s) =>
    s.text[0] === 'Plac Artystów' ? { ...s, at: PLACES.artystowFrom + 35 / LENGTH, side: -1 } : s,
  ),
  TO_KIELEK,
];
