import type { LayerName } from '../real-town/masonry';
import { FRONT_PICTURES, FRONTS, type Front } from './front-list';
import { CODE } from './materials';
import { Wall, type Put } from './relief';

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
        const whole: [number, number, number, number] = [u0, 0, u1, 1];
        wall(flat(x, z)).panel([0, 0, e - s, y1 - y0], 0, CODE.front(i), undefined, 1, whole);
        facade(wall(relief(x, z)), part, CODE.front(i), CODE.frontGlass(i), u0, u1);
      }
    }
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
  const H = w.height;
  const u = (f: number) => ((f - u0) / (u1 - u0)) * w.length;
  type Rect = [number, number, number, number];
  // Rectangles in the picture: left, top, right, bottom, from here on 0..1.
  const inside = (r: readonly number[]): Rect | null => {
    const [l, t, x, y] = r.map((v) => v / 100);
    const c: Rect = [Math.max(l, u0), t, Math.min(x, u1), y];
    return c[2] - c[0] > 0.004 ? c : null;
  };
  const place = ([l, t, r, b]: Rect): Rect => [u(l), (1 - b) * H, u(r), (1 - t) * H];
  const holes = part.holes.map(inside).filter((r) => r !== null);
  // The wall between the holes: cut into the strips that their edges make.
  const ys = [...new Set([0, 1, ...holes.flatMap((h) => [h[1], h[3]])])].sort((a, b) => a - b);
  for (let i = 0; i + 1 < ys.length; i++) {
    const [t, b] = [ys[i], ys[i + 1]];
    const cut = holes.filter((h) => h[1] <= t && h[3] >= b).sort((p, q) => p[0] - q[0]);
    let at = u0;
    for (const h of cut) {
      const r: Rect = [at, t, h[0], b];
      if (h[0] > at) w.panel(place(r), 0, code, undefined, 1, r);
      at = Math.max(at, h[2]);
    }
    const r: Rect = [at, t, u1, b];
    if (u1 > at) w.panel(place(r), 0, code, undefined, 1, r);
  }
  for (const h of holes) {
    const r = place(h);
    w.panel(r, -0.2, glass, undefined, 0.85, h);
    // Its sides take the colour at their edge.
    const [l, t, x, b] = h;
    const strip = (p: number[][], uv: number[][], open: number) => w.put(p, uv, code, w.hex, open);
    const e = 0.004;
    for (const [k, v] of [
      [r[0], l - e],
      [r[2], x + e],
    ])
      strip(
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
      strip(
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
  for (const [l, t, x, b, out] of part.out) {
    const c = inside([l, t, x, b]);
    if (!c) continue;
    const r = place(c);
    w.panel(r, out, code, undefined, 1, c);
    const edge = (p: number[][], uv: number[][], open: number) => w.put(p, uv, code, w.hex, open);
    for (const [y, v, open] of [
      [r[3], t, 1],
      [r[1], b, 0.5],
    ])
      edge(
        [w.at(r[0], y, 0), w.at(r[2], y, 0), w.at(r[2], y, out), w.at(r[0], y, out)],
        [
          [c[0], v],
          [c[2], v],
          [c[2], v],
          [c[0], v],
        ],
        open,
      );
    for (const [k, v] of [
      [r[0], c[0]],
      [r[2], c[2]],
    ])
      edge(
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
