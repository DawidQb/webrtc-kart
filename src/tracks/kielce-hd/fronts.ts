import type { LayerName } from '../real-town/masonry';
import { Carver } from './carver';
import { FRONT_PICTURES, FRONTS, type Front } from './front-list';
import { CODE } from './materials';
import { PICTURES, type Picture } from './pictures';
import { Wall, type Put } from './relief';

type Rect = [number, number, number, number];
type P2 = [x: number, z: number];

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

  /**
   * The edge of a roof that hangs over a front with gables is drawn back behind them: it would run
   * across the front, for they stand on the eaves.
   */
  tuck(p: number[][]): number[][] {
    let moved = false;
    const at = p.map((v) => {
      for (const { front, p: a, q: b, y1 } of this.pieces) {
        if (Math.abs(v[1] - y1) > 0.9 || !front.parts.some((f) => PICTURES[f.picture].gables))
          continue;
        const [ex, ez] = [b[0] - a[0], b[2] - a[2]];
        const l = Math.hypot(ex, ez);
        const [dx, dz] = [v[0] - a[0], v[2] - a[2]];
        const along = (dx * ex + dz * ez) / l;
        const out = (dz * ex - dx * ez) / l;
        if (along < -0.9 || along > l + 0.9 || out < -0.1 || out > 0.9) continue;
        moved = true;
        const back = out + 0.12;
        return [v[0] + (ez / l) * back, v[1], v[2] - (ex / l) * back];
      }
      return v;
    });
    return moved ? at : p;
  }

  /** `fine`: where the smallest things go, which are seen only from close by. */
  build(
    relief: (x: number, z: number) => Put,
    flat: (x: number, z: number) => Put,
    fine = relief,
  ): void {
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
        const picture = PICTURES[part.picture];
        const top = (picture.top ?? 0) / 100;
        const foot = (picture.bottom ?? 100) / 100;
        const whole: Rect = part.mirror ? [1 - u0, top, 1 - u1, foot] : [u0, top, u1, foot];
        const far = wall(flat(x, z));
        far.panel([0, 0, e - s, y1 - y0], 0, CODE.front(i), undefined, 1, whole);
        gables(far, picture, CODE.front(i), u0, u1, true);
        gables(wall(relief(x, z)), picture, CODE.front(i), u0, u1);
      }
    }
    for (const front of new Set(this.pieces.map((w) => w.front))) this.carve(front, relief, fine);
  }

  /** One front close by, with everything that is carved on it. */
  private carve(
    front: Front,
    relief: (x: number, z: number) => Put,
    fine: (x: number, z: number) => Put,
  ): void {
    const len = total(front.line);
    const pieces = this.pieces.filter((w) => w.front === front).sort((v, w) => v.a - w.a);
    const spots = pieces.map(({ a, b, p, q }) => {
      const e: P2 = [(q[0] - p[0]) / (b - a), (q[2] - p[2]) / (b - a)];
      const l = Math.hypot(...e);
      return { a, b, p, step: e, e: [e[0] / l, e[1] / l] as P2, n: [-e[1] / l, e[0] / l] as P2 };
    });
    const { y0, y1 } = pieces[0];
    let from = 0;
    for (const { picture, to, mirror = false } of front.parts) {
      const [l, r] = [from * len, to * len];
      from = to;
      const own = PICTURES[picture];
      const i = FRONT_PICTURES.indexOf(picture);
      const along = (x: number) => (mirror ? r - x : l + x);
      const piece = (s: number) => spots.find((w) => s <= w.b) ?? spots.at(-1)!;
      const puts = spots.map(({ a, b, p, step }) => {
        const s = (Math.max(a, l) + Math.min(b, r)) / 2 - a;
        const at: P2 = [p[0] + step[0] * s, p[2] + step[1] * s];
        return b > l && a < r ? [relief(...at), fine(...at)] : null;
      });
      const { top = 0, bottom = 100, skew, holes, joints = [], patches = [], carve } = own;
      const corners = spots
        .map(({ b }) => ((mirror ? r - b : b - l) / (r - l)) * 100)
        .filter((x) => x > 1e-3 && x < 100 - 1e-3);
      const carver = new Carver(
        {
          mx: (r - l) / 100,
          my: (y1 - y0) / (bottom - top),
          bottom,
          y0,
          code: CODE.front(i),
          glass: CODE.frontGlass(i),
          mirror,
          spot(x) {
            const s = along(x);
            const w = piece(s);
            const { p, step, a, b } = w;
            const next = Math.abs(s - b) < 1e-4 && spots[spots.indexOf(w) + 1];
            let n = w.n;
            if (next) {
              // Where the wall turns, both sides of the corner meet at the same distance from it.
              const k = 1 / (1 + n[0] * next.n[0] + n[1] * next.n[1]);
              n = [(n[0] + next.n[0]) * k, (n[1] + next.n[1]) * k];
            }
            return {
              p: [p[0] + step[0] * (s - a), p[2] + step[1] * (s - a)],
              e: mirror ? [-w.e[0], -w.e[1]] : w.e,
              n,
            };
          },
          put: (x, small) => {
            const k = spots.indexOf(piece(along(x)));
            return (puts[k] ?? puts.find((v) => v)!)[small ? 1 : 0];
          },
        },
        patches,
        corners,
        skew,
      );
      carver.wall(top, holes, joints);
      carve?.(carver);
    }
  }
}

/** What stands above the eaves of a stretch u0..u1 of a front: as thick as a wall. */
function gables(
  w: Wall,
  part: Picture,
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
