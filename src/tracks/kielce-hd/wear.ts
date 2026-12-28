import type { FreeGround } from '../real-town/place';
import type { Town } from '../real-town/spec';
import type { Track } from '../track';
import { PIECES, POSTERS, TAGS, type Decal, type Decals } from './decals';
import type { HdMasonry } from './masonry';
import { stick, type Cabinet } from './pavement';
import { Piece } from './pieces';
import { hash, Wall } from './relief';

/**
 * What people leave on walls: posters, and what they spray on noise barriers, on walls without
 * windows and on cabinets; and the round pillars that are there to be pasted over.
 */

/** Where pillars stand: fractions of the way from the first to the last pedestrian section. */
const PILLARS = [0.07, 0.31, 0.44, 0.63, 0.86];

const pick = (kind: 'piece' | 'tag' | 'sheet' | 'torn', luck: number): Decal => {
  const n = { piece: PIECES, tag: TAGS, sheet: POSTERS, torn: POSTERS }[kind];
  return `${kind}${Math.floor(luck * 997) % n}`;
};

export function pasteAndSpray(
  m: HdMasonry,
  t: Track,
  town: Town,
  free: FreeGround,
  ground: (x: number, z: number) => number,
  decals: Decals,
  cabinets: Cabinet[],
): void {
  for (const { from, to, high, kind: made } of m.blank) {
    const fence = made === 'fence';
    const w = new Wall(() => {}, from, to, high, 0);
    const luck = (i: number) => hash(from[0], from[2], i);
    const [mx, , mz] = w.at(w.length / 2, 0, 0.4);
    /** Metres above the wall's foot that the ground is. */
    const foot =
      Math.max(
        ...[0.2, 0.5, 0.8].map((f) => {
          const [x, , z] = w.at(w.length * f, 0, 0.3);
          return ground(x, z);
        }),
      ) - from[1];
    if (foot > high - 2.4 || !free(mx, mz, 0)) continue;
    const show = (name: Decal, u: number, y: number, wide: number, tall: number, lean = 0) => {
      const [a, b] = [u - wide / 2, u + wide / 2];
      if (a < 0.1 || b > w.length - 0.1 || foot + y + tall > high - 0.1) return;
      // (Not over a window.)
      const [x, , z] = w.at(u, 0, 0);
      const [y0, y1] = [from[1] + foot + y, from[1] + foot + y + tall];
      const over = m.holes.some(
        (h) => h.y1 > y0 && h.y0 < y1 && Math.hypot(h.x - x, h.z - z) < h.r + wide / 2 + 0.1,
      );
      if (over) return;
      const s = lean * wide;
      const c = lean * tall;
      decals.put(name, [
        w.at(a, foot + y, 0.012),
        w.at(b, foot + y + s, 0.012),
        w.at(b - c, foot + y + tall + s, 0.012),
        w.at(a - c, foot + y + tall, 0.012),
      ]);
    };
    const kind = made === 'shop' ? 0.32 + luck(1) * 0.68 : luck(1);
    if (kind < (fence ? 0.09 : 0.1)) {
      const wide = Math.min(w.length - 0.5, 2.6 + luck(2) * 1.6);
      if (wide > 2.2) show(pick('piece', luck(3)), w.length / 2, 0.35, wide, wide * 0.48);
      if (luck(4) < 0.5) show(pick('tag', luck(5)), w.length * 0.16, 1.4, 0.9, 0.45);
    } else if (kind < (fence ? 0.3 : 0.32)) {
      const wide = 0.9 + luck(2) * 0.8;
      show(
        pick('tag', luck(3)),
        w.length * (0.25 + luck(4) * 0.5),
        0.8 + luck(5) * 0.5,
        wide,
        wide * 0.5,
        0.06,
      );
    } else if (!fence && kind < 0.52) {
      // Posters in a row, one of them twice.
      const n = 2 + Math.floor(luck(2) * 3);
      const from0 = w.length * (0.2 + luck(3) * 0.3);
      for (let k = 0; k < n; k++)
        show(
          pick(luck(k + 10) < 0.5 ? 'torn' : 'sheet', luck(4) + Math.floor(k / 2) * 0.371),
          from0 + k * 0.78,
          1.05 + luck(k + 20) * 0.1,
          0.68,
          0.98,
          (luck(k + 30) - 0.5) * 0.07,
        );
    }
  }

  cabinets.forEach(({ at, w, h, out }, i) => {
    const luck = hash(i, 5);
    if (luck < 0.35)
      stick(
        decals,
        at,
        pick('tag', luck * 3),
        [-w * 0.42, h * 0.3, w * 0.42, h * 0.3 + w * 0.42],
        out,
      );
    else if (luck < 0.65)
      stick(decals, at, pick('torn', luck * 2), [-0.19, h * 0.25, 0.19, h * 0.25 + 0.53], out);
  });

  // The pillars along Sienkiewicza.
  const old = town.sections.filter((s) => s.surface === 'setts');
  const [a, b] = [old[0].from, old.find((s) => s.name === 'deptak')?.to ?? old[0].to];
  PILLARS.forEach((f, i) => {
    for (const ds of [0, 5, -5, 10, -10, 16, -16, 22, -22])
      for (const side of i % 2 ? [1, -1] : [-1, 1]) {
        const p = t.pointAt((a + (b - a) * f) * t.length + ds, side * (t.wallOffset + 1.15));
        if (!free(p.x, p.z, 0.85) || m.blocked(p.x, p.z, 0.9)) continue;
        pillar(m, decals, [p.x, ground(p.x, p.z), p.z], i);
        return;
      }
  });
}

/** A round pillar with a little roof, pasted over with posters. */
function pillar(m: HdMasonry, decals: Decals, at: [number, number, number], i: number): void {
  const [x, y, z] = at;
  m.busy.push([x, z, 0.85]);
  const { near, far } = m.standing(x, z);
  const R = 0.62;
  for (const [put, n] of [
    [near, 28],
    [far, 9],
  ] as const) {
    const p = new Piece(put, at, 0);
    p.turned(
      [0, 0],
      [
        [R + 0.07, -0.3],
        [R + 0.07, 0.28],
        [R, 0.3],
        [R, 2.72],
        [R + 0.06, 2.74],
        [R + 0.06, 2.86],
      ],
      n,
      0xcac5b8,
    );
    p.turned(
      [0, 0],
      [
        [R + 0.17, 2.86],
        [R + 0.17, 2.92],
        [R * 0.75, 3.16],
        [0.12, 3.36],
        [0.05, 3.5],
        [0.003, 3.62],
      ],
      n,
      0x34403c,
    );
    p.turned(
      [0, 0],
      [
        [R + 0.06, 2.86],
        [R + 0.17, 2.861],
      ],
      n,
      0x34403c,
    );
  }
  // Two rows of them, here and there one over the edge of the next.
  for (let row = 0; row < 2; row++)
    for (let k = 0; k < 5; k++) {
      const luck = hash(x, k, row * 7 + i);
      const kind = luck < 0.6 ? 'sheet' : 'torn';
      const from = ((k + 0.03 + luck * 0.05) / 5) * Math.PI * 2;
      const wide = 0.72 / R;
      const r = R + 0.008 + (k % 2) * 0.004;
      const feet = Array.from({ length: 7 }, (_, j) => {
        const a = from + (j / 6) * wide;
        return [x + Math.sin(a) * r, y + 0.42 + row * 1.13 + luck * 0.05, z + Math.cos(a) * r];
      });
      decals.wrap(pick(kind, hash(k, row, i)), feet, 1.06);
    }
}
