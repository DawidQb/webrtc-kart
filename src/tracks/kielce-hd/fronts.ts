import type { LayerName } from '../real-town/masonry';
import { FRONT_PICTURES, FRONTS, type Front } from './front-list';
import { CODE } from './materials';
import { Wall, type Put } from './relief';

type Rect = [number, number, number, number];

interface Piece {
  front: Front;
  /** The stretch of the front this wall is, along it from its left end (m). */
  a: number;
  b: number;
  p: number[];
  q: number[];
  y0: number;
  y1: number;
}

const total = (line: Front['line']) =>
  line.reduce(
    (s, p, i) => (i ? s + Math.hypot(p[0] - line[i - 1][0], p[1] - line[i - 1][1]) : 0),
    0,
  );

/** How far along the front's outline the point lies, or null if it isn't one of its corners. */
function along(line: Front['line'], x: number, z: number): number | null {
  let s = 0;
  for (let i = 0; i < line.length; i++) {
    if (i) s += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
    if (Math.hypot(line[i][0] - x, line[i][1] - z) < 0.3) return s;
  }
  return null;
}

/** Houses that carry a photograph of their own front. */
export class Fronts {
  private readonly pieces: Piece[] = [];

  /** Take a wall away from the town, if a photographed front goes there. */
  take(p: number[][], layer: LayerName): boolean {
    for (const front of FRONTS) {
      const [a, b] = [along(front.line, p[0][0], p[0][2]), along(front.line, p[1][0], p[1][2])];
      if (a === null || b === null || b <= a) continue;
      if (layer === 'concrete') return false; // the plinth stays
      const known = this.pieces.find((w) => w.front === front && w.a === a);
      if (known) {
        known.y0 = Math.min(known.y0, p[0][1]);
        known.y1 = Math.max(known.y1, p[2][1]);
      } else this.pieces.push({ front, a, b, p: p[0], q: p[1], y0: p[0][1], y1: p[2][1] });
      return true;
    }
    return false;
  }

  /**
   * Is this the board under the eaves of a house with a photographed front? The photograph has
   * its own cornice there, and the two would run through each other.
   */
  hidesBoard(p: number[][]): boolean {
    const [x, z] = [(p[0][0] + p[1][0]) / 2, (p[0][2] + p[1][2]) / 2];
    const [bx, bz] = [p[1][0] - p[0][0], p[1][2] - p[0][2]];
    return this.pieces.some((w) => {
      const [ex, ez] = [w.q[0] - w.p[0], w.q[2] - w.p[2]];
      const l = Math.hypot(ex, ez);
      const [dx, dz] = [x - w.p[0], z - w.p[2]];
      const at = (dx * ex + dz * ez) / l;
      const out = (dz * ex - dx * ez) / l;
      const turn = (bx * ex + bz * ez) / l / Math.hypot(bx, bz);
      const under = w.y1 - p[2][1];
      return at > -0.5 && at < l + 0.5 && out > 0 && out < 0.9 && turn > 0.95 && under < 0.9;
    });
  }

  build(relief: (x: number, z: number) => Put, flat: (x: number, z: number) => Put): void {
    for (const { front, a, b, p, q, y0, y1 } of this.pieces) {
      const len = total(front.line);
      const on = (s: number): [number, number] => {
        const f = (s - a) / (b - a);
        return [p[0] + (q[0] - p[0]) * f, p[2] + (q[2] - p[2]) * f];
      };
      let from = 0;
      for (const part of front.parts) {
        // The part of this wall that the picture covers (m along the front).
        const [l, r] = [from * len, part.to * len];
        const [s, e] = [Math.max(a, l), Math.min(b, r)];
        from = part.to;
        if (e - s < 0.02) continue;
        const [c, d] = [on(s), on(e)];
        const [x, z] = [(c[0] + d[0]) / 2, (c[1] + d[1]) / 2];
        const wall = (put: Put) => new Wall(put, [c[0], y0, c[1]], d, y1 - y0, 0xffffff);
        const i = FRONT_PICTURES.indexOf(part.picture);
        const [u0, u1] = [(s - l) / (r - l), (e - l) / (r - l)];
        const top = (part.top ?? 0) / 100;
        const whole: Rect = part.mirror ? [1 - u0, top, 1 - u1, 1] : [u0, top, u1, 1];
        const far = wall(flat(x, z));
        far.panel([0, 0, e - s, y1 - y0], 0, CODE.front(i), undefined, 1, whole);
        gables(far, part, CODE.front(i), u0, u1, true);
        const near = wall(relief(x, z));
        facade(near, part, CODE.front(i), CODE.frontGlass(i), u0, u1);
        gables(near, part, CODE.front(i), u0, u1);
      }
    }
  }
}

/** What stands above the eaves of a stretch u0..u1 of a front: as thick as a wall. */
function gables(
  w: Wall,
  part: Front['parts'][number],
  code: number,
  u0: number,
  u1: number,
  simple = false,
): void {
  const top = (part.top ?? 0) / 100;
  const at = (x: number, y: number, out: number) =>
    w.at(((x / 100 - u0) / (u1 - u0)) * w.length, ((1 - y / 100) / (1 - top)) * w.height, out);
  const THICK = 0.35;
  for (const { line, out } of part.gables ?? [])
    for (let i = 0; i + 1 < line.length; i++) {
      const [[a, ya], [b, yb]] = [line[i], line[i + 1]];
      if (a < u0 * 100 - 0.2 || b > u1 * 100 + 0.2) continue;
      const foot = top * 100;
      const uv = [
        [a / 100, top],
        [b / 100, top],
        [b / 100, yb / 100],
        [a / 100, ya / 100],
      ];
      const face = (d: number) => [at(a, foot, d), at(b, foot, d), at(b, yb, d), at(a, ya, d)];
      const back = out - THICK;
      if (b - a > 0.05) {
        w.put(face(out), uv, code, w.hex);
        w.put(face(back).reverse(), [...uv].reverse(), code, 0xb8b4ac, 0.8);
      }
      if (simple) continue;
      // (Its edge takes the colour a little way in.)
      const [ea, eb] = [ya / 100 + 0.006, yb / 100 + 0.006];
      w.put(
        [at(a, ya, out), at(b, yb, out), at(b, yb, back), at(a, ya, back)],
        [
          [a / 100, ea],
          [b / 100, eb],
          [b / 100, eb],
          [a / 100, ea],
        ],
        code,
        w.hex,
      );
    }
}

/** One stretch u0..u1 of a front, its windows set back and its mouldings standing out. */
function facade(
  w: Wall,
  part: Front['parts'][number],
  code: number,
  glass: number,
  u0: number,
  u1: number,
): void {
  const top = (part.top ?? 0) / 100;
  const across = (f: number) => (((part.mirror ? 1 - f : f) - u0) / (u1 - u0)) * w.length;
  const up = (v: number) => ((1 - v) / (1 - top)) * w.height;
  // Rectangles in the picture: left, top, right, bottom, from here on 0..1.
  const [from, to] = part.mirror ? [1 - u1, 1 - u0] : [u0, u1];
  const inside = (r: readonly number[]): Rect | null => {
    const [l, t, x, y] = r.map((v) => v / 100);
    const c: Rect = [Math.max(l, from), Math.max(t, top), Math.min(x, to), y];
    return c[2] - c[0] > 0.004 && c[3] > c[1] ? c : null;
  };
  /** The same on the wall, and the picture's edges at its left, top, right and bottom. */
  const place = ([l, t, r, b]: Rect): [wall: Rect, picture: Rect] =>
    part.mirror
      ? [
          [across(r), up(b), across(l), up(t)],
          [r, t, l, b],
        ]
      : [
          [across(l), up(b), across(r), up(t)],
          [l, t, r, b],
        ];
  const flat = (c: Rect, out = 0, kind = code, open = 1) => {
    const [r, uv] = place(c);
    w.panel(r, out, kind, undefined, open, uv);
  };
  const side = (p: number[][], uv: number[][], open: number) => w.put(p, uv, code, w.hex, open);
  const holes = part.holes.map(inside).filter((r) => r !== null);
  // The wall between the holes: cut into the strips that their edges make.
  const ys = [...new Set([top, 1, ...holes.flatMap((h) => [h[1], h[3]])])].sort((a, b) => a - b);
  for (let i = 0; i + 1 < ys.length; i++) {
    const [t, b] = [ys[i], ys[i + 1]];
    const cut = holes.filter((h) => h[1] <= t && h[3] >= b).sort((p, q) => p[0] - q[0]);
    let at = from;
    for (const h of cut) {
      if (h[0] > at) flat([at, t, h[0], b]);
      at = Math.max(at, h[2]);
    }
    if (to > at) flat([at, t, to, b]);
  }
  for (const h of holes) {
    flat(h, -0.2, glass, 0.85);
    // Its sides take the colour at their edge.
    const [r, [l, t, x, b]] = place(h);
    const e = 0.004;
    const d = Math.sign(x - l) * e;
    for (const [k, v] of [
      [r[0], l - d],
      [r[2], x + d],
    ])
      side(
        [w.at(k, r[1], 0), w.at(k, r[1], -0.2), w.at(k, r[3], -0.2), w.at(k, r[3], 0)],
        [
          [v, b],
          [v, b],
          [v, t],
          [v, t],
        ],
        0.6,
      );
    for (const [y, v] of [
      [r[1], b + e],
      [r[3], t - e],
    ])
      side(
        [w.at(r[0], y, 0), w.at(r[2], y, 0), w.at(r[2], y, -0.2), w.at(r[0], y, -0.2)],
        [
          [l, v],
          [x, v],
          [x, v],
          [l, v],
        ],
        0.5,
      );
  }
  for (const [a, b0, c0, d0, out] of part.out) {
    const c = inside([a, b0, c0, d0]);
    if (!c) continue;
    flat(c, out);
    const [r, [l, t, x, b]] = place(c);
    for (const [y, v, open] of [
      [r[3], t, 1],
      [r[1], b, 0.5],
    ])
      side(
        [w.at(r[0], y, 0), w.at(r[2], y, 0), w.at(r[2], y, out), w.at(r[0], y, out)],
        [
          [l, v],
          [x, v],
          [x, v],
          [l, v],
        ],
        open,
      );
    for (const [k, v] of [
      [r[0], l],
      [r[2], x],
    ])
      side(
        [w.at(k, r[1], 0), w.at(k, r[1], out), w.at(k, r[3], out), w.at(k, r[3], 0)],
        [
          [v, b],
          [v, b],
          [v, t],
          [v, t],
        ],
        0.8,
      );
  }
}
