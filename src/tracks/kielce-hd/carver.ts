import { CODE } from './materials';
import type { Put } from './relief';

/**
 * Carves the front of a house out of its photograph: walls with holes in them, mouldings along
 * lines, columns, consoles, balconies. Whatever stands out of the wall keeps the colours that the
 * photograph has at that place.
 *
 * Places on the front are in % of the picture (across, and down from its top); how far something
 * stands out, and how thick it is, in metres.
 */

export type Box = [left: number, top: number, right: number, bottom: number];
type At = [x: number, y: number];
/** Metres to the right, up, and out of the wall. */
type P3 = [x: number, y: number, out: number];

/** A hole in the wall. */
export interface Shape {
  /** How much of its height (%) a round head takes. */
  arch?: number;
  /** How far back what one sees in it lies (m). */
  deep?: number;
  /** What one sees in it, if not the same part of the picture; several stand side by side. */
  pane?: Box | Box[];
  /** An open passage rather than glass. */
  open?: true;
  /** Nothing in it: one looks through it at the wall behind. */
  through?: true;
  /** Window bars: where across (0..1), and where down. */
  bars?: [across: number[], down: number[]];
  /** Its upright bars reach only up to the first level one. */
  tee?: true;
}
export type Hole = [left: number, top: number, right: number, bottom: number, shape?: Shape];

/** A groove between courses of stone: from where, to where, and how high up in the picture. */
export type Joint = [left: number, right: number, y: number];

/** A part of the wall that shows another part of the picture: what hid it stands before it now. */
export type Patch = [at: Box, from: Box];

/**
 * How the lines of a house run in its picture, where the photograph is askew: for upright ones where
 * across the house they are and through which points of the picture they go; for level ones how far
 * down they are, and the same.
 */
export interface Skew {
  upright?: [x: number, through: [x: number, y: number][]][];
  level?: [y: number, through: [x: number, y: number][]][];
}

/** Where in the picture a place on the house is (%). */
export function straighten({ upright = [], level = [] }: Skew): (at: At) => At {
  const between = (v: number, line: [number, number][]) => {
    const i = line.findIndex(([a]) => a >= v);
    if (i <= 0) return line.at(i)![1];
    const [[a, p], [b, q]] = [line[i - 1], line[i]];
    return p + ((q - p) * (v - a)) / (b - a);
  };
  const lines = (given: [number, [number, number][]][], swap: boolean) => {
    const all = given.map(([at, line]): [number, [number, number][]] => [
      at,
      swap ? line.map(([x, y]) => [y, x]) : line,
    ]);
    for (const end of [0, 100]) if (!all.some(([at]) => at === end)) all.push([end, [[0, end]]]);
    return all.sort(([a], [b]) => a - b);
  };
  const [ups, downs] = [lines(upright, true), lines(level, false)];
  const find = (set: [number, [number, number][]][], v: number, along: number) =>
    between(
      v,
      set.map(([at, line]) => [at, between(along, line)]),
    );
  return ([x, y]) => [find(ups, x, y), find(downs, y, x)];
}

/** Where a point of the front is on the map: the wall, the way along it, and out of it. */
export interface Spot {
  p: [x: number, z: number];
  e: [x: number, z: number];
  n: [x: number, z: number];
}

export interface Canvas {
  /** Metres in 1 % across, and in 1 % down. */
  mx: number;
  my: number;
  /** How far down the picture (%) the wall goes, and how high up on the map that is. */
  bottom: number;
  y0: number;
  code: number;
  glass: number;
  /** The right way round, or as in a mirror? */
  mirror: boolean;
  spot(metres: number): Spot;
  /** `small`: what is seen only from close by. */
  put(metres: number, small: boolean): Put;
}

/** A cross-section: how high in the picture (%), how far out (m), and where its colour is (%). */
type Section = [y: number, out: number, colour?: number][];

const WHITE = 0xffffff;
const IRON = 0x1b1d20;
const unit = (v: P3): P3 => {
  const l = Math.hypot(...v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const range = (n: number) => Array.from({ length: n }, (_, i) => i);
/** `n` things from the first to the last. */
export const spread = (n: number, first: number, last: number) =>
  range(n).map((i) => first + ((last - first) * i) / (n - 1));

/** Windows side by side: all of them from `top` to `bottom`. */
export const row = (
  top: number,
  bottom: number,
  shape: Hole[4],
  ...at: [left: number, right: number][]
): Hole[] => at.map(([l, r]) => [l, top, r, bottom, shape]);

/** Joints at these heights, from one place to another. */
export const courses = (l: number, r: number, ...ys: number[]): Joint[] => ys.map((y) => [l, r, y]);

/** A piece of the wall: from where to where, and how deep it lies at its foot and at its top. */
interface Piece {
  from: number;
  to: number;
  t: number;
  b: number;
  below: number;
  above: number;
  patch?: Patch;
}

export class Carver {
  /** What the next things stand on (m out of the wall). */
  private base = 0;
  private fine = false;
  /** Instead of the picture's colours: one place in it, or a paint. */
  private tint: At | number | null = null;
  /** The picture as it is, even where the wall shows another part of it. */
  private bare = false;
  /** How much further down (%) the picture has the colours of a place this far across. */
  private lean: ((x: number) => number) | null = null;

  private readonly inPicture: ((at: At) => At) | null;
  /** Where (%) the wall may be cut so that a skew picture can follow it: across, and down. */
  private readonly bendsAcross: number[];
  private readonly bendsDown: number[];

  constructor(
    private readonly c: Canvas,
    private readonly patches: Patch[] = [],
    /** Where (%) the wall turns. */
    private readonly corners: number[] = [],
    skew?: Skew,
  ) {
    const { upright = [], level = [] } = skew ?? {};
    this.inPicture = skew ? straighten(skew) : null;
    const inner = (v: number) => v > 0.01 && v < 99.99;
    const sorted = (v: number[]) => [...new Set(v.filter(inner))].sort((a, b) => a - b);
    this.bendsAcross = sorted([
      ...upright.map(([x]) => x),
      ...level.flatMap(([, l]) => l.map(([x]) => x)),
    ]);
    this.bendsDown = sorted([
      ...level.map(([y]) => y),
      ...upright.flatMap(([, l]) => l.map(([, y]) => y)),
    ]);
  }

  /** Where a level strip from l to r has to be cut lest its picture be out of place. */
  private bends(l: number, r: number, ...heights: number[]): number[] {
    const own = this.inPicture;
    if (!own) return [];
    let [worst, where] = [0.14, NaN];
    for (const x of this.bendsAcross) {
      if (x <= l + 0.01 || x >= r - 0.01) continue;
      for (const y of heights) {
        const [a, b, c] = [l, r, x].map((v) => own([v, y]));
        const f = (x - l) / (r - l);
        const off = Math.max(...[0, 1].map((k) => Math.abs(a[k] + (b[k] - a[k]) * f - c[k])));
        if (off > worst) [worst, where] = [off, x];
      }
    }
    if (Number.isNaN(where)) return [];
    return [...this.bends(l, where, ...heights), where, ...this.bends(where, r, ...heights)];
  }

  /** What `carve` makes stands on something that is `out` proud of the wall. */
  on(out: number, carve: () => void): void {
    const before = this.base;
    this.base += out;
    carve();
    this.base = before;
  }

  /** Little things, which are left out further off. */
  small(carve: () => void): void {
    const before = this.fine;
    this.fine = true;
    carve();
    this.fine = before;
  }

  /** In the colour of one place in the picture, or in a paint. */
  dyed(tint: At | number, carve: () => void): void {
    const before = this.tint;
    this.tint = tint;
    carve();
    this.tint = before;
  }

  /** What was photographed right there, though the wall behind it is patched. */
  own(carve: () => void): void {
    this.bare = true;
    carve();
    this.bare = false;
  }

  /** Where level lines of the house are none in the picture: how much lower they are there (%). */
  leaning(lean: (x: number) => number, carve: () => void): void {
    this.lean = lean;
    carve();
    this.lean = null;
  }

  /** Metres in 1 % across, and in 1 % down. */
  get mx(): number {
    return this.c.mx;
  }
  get my(): number {
    return this.c.my;
  }

  private x = (x: number) => x * this.c.mx;
  private y = (y: number) => (this.c.bottom - y) * this.c.my;

  /** Which other part of the picture the wall shows there, if any. */
  private patchAt(x: number, y: number): Patch | undefined {
    if (this.bare) return undefined;
    return this.patches.find(([[l, t, r, b]]) => x > l && x < r && y > t && y < b);
  }

  /** Whether the picture runs on evenly at y on the way from t to b. */
  private straight(x: number, t: number, y: number, b: number): boolean {
    if (!this.inPicture) return true;
    const [p, q, r] = [t, y, b].map((v) => this.inPicture!([x, v]));
    return [0, 1].every((k) => Math.abs(p[k] + ((r[k] - p[k]) * (y - t)) / (b - t) - q[k]) < 0.05);
  }

  /** The two parts of something that is partly on a patch and partly beside it, if it is. */
  private parted(ring: P3[]): [P3[], P3[]] | undefined {
    if (!this.patches.length) return undefined;
    const { mx, my, bottom } = this.c;
    const inPicture = ring.map(([x, y]): At => [x / mx, bottom - y / my]);
    const [low, high] = [Math.min, Math.max].map((f) =>
      [0, 1].map((k) => f(...inPicture.map((p) => p[k]))),
    );
    for (const [to] of this.patches) {
      if (to[0] >= high[0] || to[2] <= low[0] || to[1] >= high[1] || to[3] <= low[1]) continue;
      for (const [i, line] of to.entries()) {
        const k = i % 2;
        if (line < low[k] + 0.4 || line > high[k] - 0.4) continue;
        const [one, other]: [P3[], P3[]] = [[], []];
        ring.forEach((p, j) => {
          const n = (j + 1) % ring.length;
          const [d, e] = [inPicture[j][k] - line, inPicture[n][k] - line];
          (d < 0 ? one : other).push(p);
          if (d < 0 === e < 0) return;
          const q = p.map((v, a) => v + ((ring[n][a] - v) * d) / (d - e)) as P3;
          one.push(q);
          other.push(q);
        });
        return [one, other];
      }
    }
    return undefined;
  }

  /**
   * A polygon, anticlockwise for whoever it faces; `from`: where its colours are, if elsewhere;
   * `asked`: that is where, even if the wall there shows another part of the picture.
   */
  private emit(
    ring: P3[],
    open = 1,
    {
      from,
      normals,
      glass,
      asked,
    }: { from?: number[][]; normals?: P3[]; glass?: boolean; asked?: boolean } = {},
  ): void {
    const pieces = from || normals || asked ? undefined : this.parted(ring);
    if (pieces) {
      for (const piece of pieces) this.emit(piece, open, { glass });
      return;
    }
    const { mx, my, y0, mirror } = this.c;
    const middle = ring.reduce((s, p) => s + p[0], 0) / ring.length;
    const own = from ?? ring;
    const [cx, cy] = [0, 1].map((k) => own.reduce((s, p) => s + p[k], 0) / own.length);
    const [px, py] = [cx / mx, this.c.bottom - cy / my];
    const patch = asked ? undefined : this.patchAt(px, py);
    const limit = (v: number) => Math.max(0.002, Math.min(0.998, v));
    const at = this.c.spot(middle);
    const points = ring.map(([x, y, out]) => {
      const { p, n } = this.c.spot(x);
      const o = out + this.base;
      return [p[0] + n[0] * o, y0 + y, p[1] + n[1] * o];
    });
    const uv = own.map(([x, y]) => {
      if (Array.isArray(this.tint)) return this.tint.map((v) => v / 100);
      let at: At = [x / mx, this.c.bottom - y / my + (this.lean?.(x / mx) ?? 0)];
      if (patch) {
        const [to, source] = patch;
        at = at.map((v, k) => {
          const f = (v - to[k]) / (to[k + 2] - to[k]);
          return source[k] + (source[k + 2] - source[k]) * f;
        }) as At;
      }
      return (this.inPicture?.(at) ?? at).map((v) => limit(v / 100));
    });
    const turned = normals?.map(([a, b, d]) => [
      at.e[0] * a + at.n[0] * d,
      b,
      at.e[1] * a + at.n[1] * d,
    ]);
    if (mirror) for (const l of [points, uv, turned]) l?.reverse();
    const paint = typeof this.tint === 'number';
    const code = paint ? CODE.paint : glass ? this.c.glass : this.c.code;
    const hex = paint ? (this.tint as number) : WHITE;
    this.c.put(middle, this.fine)(points, uv, code, hex, open, turned);
  }

  /** A net of points (rows from the top down, columns from left to right), smoothly rounded. */
  private skin(rows: P3[][], open = 1, from?: (p: P3) => At, bare = false): void {
    const normals = rows.map((r) => r.map((): P3 => [0, 0, 0]));
    for (let i = 0; i + 1 < rows.length; i++)
      for (let k = 0; k + 1 < rows[i].length; k++) {
        const [a, b, c, d] = [rows[i + 1][k], rows[i + 1][k + 1], rows[i][k + 1], rows[i][k]];
        const [u, v] = [c, d].map((p, j) => p.map((q, l) => q - [a, b][j][l]));
        const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        for (const [e, f] of [
          [i, k],
          [i, k + 1],
          [i + 1, k],
          [i + 1, k + 1],
        ])
          for (let j = 0; j < 3; j++) normals[e][f][j] += n[j];
      }
    for (let i = 0; i + 1 < rows.length; i++)
      for (let k = 0; k + 1 < rows[i].length; k++) {
        const corners = [
          [i + 1, k],
          [i + 1, k + 1],
          [i, k + 1],
          [i, k],
        ];
        const ring = corners.map(([e, f]) => rows[e][f]);
        if (bare && ring.every((p) => !p[2])) continue;
        this.emit(ring, open, {
          normals: corners.map(([e, f]) => unit(normals[e][f])),
          from: from && ring.map(from),
        });
      }
  }

  /**
   * The wall itself: its holes with their sides and what is seen in them, and the joints of its
   * stones.
   */
  wall(top: number, holes: Hole[], joints: Joint[] = []): void {
    this.sheet([0, top, 100, this.c.bottom], holes, joints);
  }

  /** A wall of its own before the other one, such as that of a porch, with a hole through it. */
  screen(box: Box, out: number, holes: Hole[], joints: Joint[] = []): void {
    const [l, t, r, b] = box;
    this.on(out, () => this.sheet(box, holes, joints));
    this.block([l, t, r, b], out, { front: false });
  }

  private sheet([left, top, right, bottom]: Box, holes: Hole[], joints: Joint[]): void {
    const { mx, my } = this.c;
    const HALF = 0.022 / my;
    const cuts = joints.flatMap(([, , y]) => [y - HALF, y, y + HALF]);
    const edges = [...this.patches.map(([at]) => at), ...holes].flatMap(([, t, , b]) => [t, b]);
    const ys = [...new Set([top, bottom, ...cuts, ...edges, ...this.bendsDown])]
      .filter((y) => y >= top && y <= bottom)
      .sort((a, b) => a - b);
    // How deep a joint is at this height, there.
    const groove = (y: number, x: number) =>
      joints.some(([l, r, j]) => Math.abs(j - y) < 1e-6 && x > l && x < r) ? -0.035 : 0;
    const pieces: Piece[] = [];
    const open = new Map<string, Piece>();
    for (let i = 0; i + 1 < ys.length; i++) {
      const [t, b] = [ys[i], ys[i + 1]];
      if (b - t < 1e-6) continue;
      const mid = (t + b) / 2;
      const across = (r: readonly unknown[]) =>
        (r[1] as number) < mid && (r[3] as number) > mid ? [r[0] as number, r[2] as number] : [];
      const near = joints.filter(([, , y]) => Math.abs(y - mid) < HALF);
      const xs = [
        ...new Set([
          left,
          right,
          ...this.corners,
          ...holes.flatMap(across),
          ...this.patches.flatMap(([at]) => across(at)),
          ...near.flatMap(([l, r]) => [l, r]),
        ]),
      ]
        .filter((x) => x >= left && x <= right)
        .sort((p, q) => p - q);
      for (let k = 0; k + 1 < xs.length; k++) {
        const [from, to] = [xs[k], xs[k + 1]];
        const x = (from + to) / 2;
        if (to - from < 1e-6 || holes.some(([a, c, d, e]) => x > a && x < d && mid > c && mid < e))
          continue;
        const [below, above] = [groove(b, x), groove(t, x)];
        // What goes on from the row above as it was there is one piece with it.
        const patch = this.patchAt(x, mid);
        const last = open.get(`${from},${to}`);
        const same = last && last.b === t && last.patch === patch && !last.below && !last.above;
        if (same && !below && !above && this.straight(x, last.t, t, b)) last.b = b;
        else {
          const piece = { from, to, t, b, below, above, patch };
          pieces.push(piece);
          open.set(`${from},${to}`, piece);
        }
      }
    }
    for (const { from, to, t, b, below, above } of pieces) {
      const [w, z] = [this.y(b), this.y(t)];
      const parts = [from, ...this.bends(from, to, t, b), to];
      for (let i = 0; i + 1 < parts.length; i++) {
        const [u, v] = [parts[i] * mx, parts[i + 1] * mx];
        this.emit(
          [
            [u, w, below],
            [v, w, below],
            [v, z, above],
            [u, z, above],
          ],
          below || above ? 0.8 : 1,
        );
      }
    }
    for (const hole of holes) this.hole(hole);
  }

  private hole([l, t, r, b, shape = {}]: Hole): void {
    const { arch = 0, deep = 0.2, pane, open, through, bars } = shape;
    const [u, v, w, z] = [this.x(l), this.x(r), this.y(b), this.y(t)];
    const e = 0.03;
    const back: P3[] = [
      [u, w, -deep],
      [v, w, -deep],
      [v, z, -deep],
      [u, z, -deep],
    ];
    const shown = (s: Box): number[][] => [
      [this.x(s[0]), this.y(s[3])],
      [this.x(s[2]), this.y(s[3])],
      [this.x(s[2]), this.y(s[1])],
      [this.x(s[0]), this.y(s[1])],
    ];
    const panes =
      pane && !Array.isArray(pane[0]) ? [pane as Box] : ((pane as Box[]) ?? [[l, t, r, b]]);
    if (!through)
      panes.forEach((s, i) => {
        const [f, g] = [i, i + 1].map((k) => u + ((v - u) * k) / panes.length);
        const ring = back.map(([x, y, o]): P3 => [x === u ? f : g, y, o]);
        this.emit(ring, open ? 0.7 : 0.85, { glass: !open, from: shown(s), asked: true });
      });
    // Its sides take the colour at their edge.
    const side = (p: At, q: At, dx: number, dy: number, light: number) =>
      this.emit(
        [
          [...p, 0],
          [...q, 0],
          [...q, -deep],
          [...p, -deep],
        ],
        light,
        { from: [p, q, q, p].map(([x, y]) => [x + dx, y + dy]) },
      );
    const spring = z - arch * this.c.my;
    side([u, spring], [u, w], -e, 0, 0.6);
    side([v, w], [v, spring], e, 0, 0.6);
    side([u, w], [v, w], 0, -e, 0.8);
    if (!arch) side([v, z], [u, z], 0, e, 0.5);
    else {
      const N = v - u > 2 ? 16 : 12;
      const head = this.curve(l, r, t + arch, t, N).map(([x, y]): At => [this.x(x), this.y(y)]);
      for (let i = 0; i < N; i++) {
        const [p, q] = [head[i], head[i + 1]];
        // (The wall over it: from the curve up to where the hole's rectangle ends.)
        this.emit([
          [...p, 0],
          [...q, 0],
          [q[0], z, 0],
          [p[0], z, 0],
        ]);
        side(q, p, 0, e, 0.5);
      }
    }
    if (bars) this.small(() => this.on(-deep, () => this.bars([l, t, r, b], shape, shown)));
  }

  /** The frame and the bars of a window, before its pane. */
  private bars(
    [l, t, r, b]: Box,
    { arch = 0, pane, bars, tee }: Shape,
    shown: (s: Box) => number[][],
  ) {
    const [wide, high, out] = [0.05 / this.c.mx, 0.05 / this.c.my, 0.045];
    const source = pane && !Array.isArray(pane[0]) ? (pane as Box) : [l, t, r, b];
    const map = (x: number, y: number): At => [
      source[0] + ((x - l) / (r - l)) * (source[2] - source[0]),
      source[1] + ((y - t) / (b - t)) * (source[3] - source[1]),
    ];
    const one = (at: Box) => {
      const [[a, c], [d, e]] = [map(at[0], at[1]), map(at[2], at[3])];
      this.block(at, out, { from: shown([a, c, d, e]), top: false });
    };
    const [across, down] = bars!;
    const head = (x: number) => {
      // Where a bar reaches the round head.
      const f = Math.abs((x - l) / (r - l) - 0.5) * 2;
      return t + arch * (1 - Math.sqrt(Math.max(0, 1 - f * f)));
    };
    for (const f of [0, 1]) {
      const x = f ? r - wide * 1.2 : l;
      one([x, t + arch, x + wide * 1.2, b]);
    }
    if (!arch) one([l, t, r, t + high * 1.2]);
    one([l, b - high * 1.4, r, b]);
    for (const f of across) {
      const x = l + (r - l) * f;
      one([x - wide * 0.8, tee ? t + (b - t) * down[0] : head(x), x + wide * 0.8, b]);
    }
    for (const f of down) {
      const y = t + (b - t) * f;
      one([l, y - high * 0.6, r, y + high * 0.6]);
    }
  }

  /** A block standing out of the wall. */
  block(
    [l, t, r, b]: Box,
    out: number,
    {
      from,
      top = true,
      bottom = true,
      ends = true,
      front = true,
    }: {
      from?: number[][];
      top?: boolean;
      bottom?: boolean;
      ends?: boolean;
      front?: boolean;
    } = {},
  ): void {
    const [u, v, w, z] = [this.x(l), this.x(r), this.y(b), this.y(t)];
    const face: P3[] = [
      [u, w, out],
      [v, w, out],
      [v, z, out],
      [u, z, out],
    ];
    if (front) this.emit(face, 1, { from, asked: !!from });
    const own = from ?? face;
    const asked = !!from;
    const side = (i: number, k: number, light: number) => {
      const [p, q] = [face[i], face[k]];
      // (The colour from a little way in: right at the edge there is a line in most pictures.)
      const [a, c] = [own[i], own[k]].map(([x, y]) => [
        x + Math.sign((u + v) / 2 - x) * Math.min(0.02, (v - u) / 5),
        y + Math.sign((w + z) / 2 - y) * Math.min(0.02, (z - w) / 5),
      ]);
      this.emit([[p[0], p[1], 0], [q[0], q[1], 0], q, p], light, {
        from: [a, c, c, a],
        asked,
      });
    };
    if (bottom) side(0, 1, 0.5);
    if (ends) side(1, 2, 0.85);
    if (top) side(2, 3, 1);
    if (ends) side(3, 0, 0.85);
  }

  /** `n` equal blocks in a row; `fill`: how much of the row is block. */
  blocks([l, t, r, b]: Box, n: number, out: number, fill = 0.55): void {
    const pitch = (r - l) / n;
    for (let i = 0; i < n; i++) {
      const x = l + pitch * (i + (1 - fill) / 2);
      this.block([x, t, x + pitch * fill, b], out, { top: false });
    }
  }

  /**
   * A moulding along a level line. `plan`: where along the front, and how far out of the wall what
   * it runs round is there; the section goes from its top down.
   */
  cornice(plan: [x: number, base: number][], section: Section, ends = true): void {
    // (Cut where the wall behind it shows another part of the picture, or turns.)
    const [high, low] = [
      Math.min(...section.map(([y]) => y)),
      Math.max(...section.map(([y]) => y)),
    ];
    const cuts = this.patches
      .filter(([[, t, , b]]) => t < low && b > high)
      .flatMap(([[l, , r]]) => [l, r]);
    const path = plan.flatMap(([x, z], i): At[] => {
      const next = plan[i + 1] ?? [x, z];
      const between = [...new Set([...cuts, ...this.corners])].filter((c) => c > x && c < next[0]);
      const all = [x, ...between.sort((p, q) => p - q)];
      return all
        .flatMap((c, k) => [c, ...this.bends(c, all[k + 1] ?? next[0], high, low)])
        .map((c): At => [this.x(c), z]);
    });
    const at = mitred(path, false).map((n, i) =>
      section.map(([y, o]): P3 => [path[i][0] + n[0] * o, this.y(y), path[i][1] + n[1] * o]),
    );
    const colour = (p: P3, k: number): number[] => [p[0], this.y(section[k][2] ?? section[k][0])];
    for (let i = 0; i + 1 < path.length; i++)
      for (let k = 0; k + 1 < section.length; k++) {
        const ring = [at[i][k + 1], at[i + 1][k + 1], at[i + 1][k], at[i][k]];
        if (Math.hypot(...[0, 1].map((j) => path[i][j] - path[i + 1][j])) < 1e-4) continue;
        const under = section[k + 1][1] < section[k][1] - 0.02;
        this.emit(ring, under ? 0.6 : 1, {
          from: [
            colour(ring[0], k + 1),
            colour(ring[1], k + 1),
            colour(ring[2], k),
            colour(ring[3], k),
          ],
        });
      }
    if (!ends) return;
    for (const i of [0, path.length - 1])
      for (let k = 0; k + 1 < section.length; k++) {
        const [p, q] = [at[i][k], at[i][k + 1]];
        if (p[2] < 1e-3 && q[2] < 1e-3) continue;
        const ring: P3[] = [p, q, [q[0], q[1], 0], [p[0], p[1], 0]];
        if (Math.abs(p[1] - q[1]) > 1e-3) this.emit(i ? ring : ring.reverse(), 0.85);
      }
  }

  /** The same from one place to another, all of it on the wall. */
  ledge(l: number, r: number, section: Section): void {
    this.cornice(
      [
        [l, 0],
        [r, 0],
      ],
      section,
    );
  }

  /** Round a pillar or a pedestal: along its three sides that show. */
  collar(l: number, r: number, base: number, section: Section): void {
    this.cornice(
      [
        [l, 0],
        [l, base],
        [r, base],
        [r, 0],
      ],
      section,
      false,
    );
  }

  /**
   * A moulding along a line in the wall. Its section, across (m, to the left of whoever goes along
   * the line) and out (m), goes from its left side to its right one.
   */
  strip(
    line: At[],
    section: [across: number, out: number][],
    { ring = false, ends = true } = {},
  ): void {
    const path = line.map(([x, y]): At => [this.x(x), this.y(y)]);
    if (ring) path.push(path[0]);
    const n = mitred(path, ring);
    const last = path.length - 1;
    const way = range(last).map((i) =>
      unit([path[i + 1][0] - path[i][0], path[i + 1][1] - path[i][1], 0]),
    );
    // At a gentle bend the light goes round it softly.
    const soft = (i: number, k: number) => {
      const j = k === i ? i - 1 : i + 1;
      const o = way[ring ? (j + last) % last : j];
      const w = way[i];
      if (!o || o[0] * w[0] + o[1] * w[1] < 0.8) return w;
      return unit([o[0] + w[0], o[1] + w[1], 0]);
    };
    const at = (i: number, [a, o]: [number, number]): P3 => [
      path[i][0] + n[i][0] * a,
      path[i][1] + n[i][1] * a,
      o,
    ];
    for (let i = 0; i < last; i++)
      for (let k = 0; k + 1 < section.length; k++) {
        const [p, q] = [section[k], section[k + 1]];
        const [da, dout] = [q[0] - p[0], q[1] - p[1]];
        const normal = (e: number) => {
          const w = soft(i, e);
          return unit([-w[1] * dout, w[0] * dout, -da]);
        };
        this.emit([at(i, q), at(i + 1, q), at(i + 1, p), at(i, p)], 1, {
          normals: [normal(i), normal(i + 1), normal(i + 1), normal(i)],
        });
      }
    if (!ring && ends)
      for (const i of [0, last])
        for (let k = 0; k + 1 < section.length; k++) {
          const [p, q] = [section[k], section[k + 1]];
          if (Math.abs(p[0] - q[0]) < 1e-3) continue;
          const cap = [at(i, p), at(i, q), at(i, [q[0], 0]), at(i, [p[0], 0])];
          this.emit(i ? cap : cap.reverse(), 0.85);
        }
  }

  /** Points on a curve over a line from (l, y) to (r, y) that is highest in its middle. */
  curve(l: number, r: number, y: number, top: number, n = 10): At[] {
    const { mx, my } = this.c;
    const [half, rise] = [((r - l) / 2) * mx, (y - top) * my];
    // (A part of a circle through the two ends and the top; at most half of one.)
    if (rise >= half * 0.98)
      return range(n + 1).map((i) => {
        const a = Math.PI * (1 - i / n);
        return [(l + r) / 2 + (Math.cos(a) * (r - l)) / 2, y - Math.sin(a) * (y - top)];
      });
    const radius = (half * half + rise * rise) / (2 * rise);
    const open = Math.asin(half / radius);
    return range(n + 1).map((i) => {
      const a = open * ((2 * i) / n - 1);
      return [
        (l + r) / 2 + (Math.sin(a) * radius) / mx,
        y - (Math.cos(a) * radius - radius + rise) / my,
      ];
    });
  }

  /** The frame round a window: up its left side, over it and down again. */
  surround([l, t, r, b]: Box, wide: number, out: number, arch = 0): void {
    const over: At[] = arch
      ? this.curve(l, r, t + arch, t, 12)
      : [
          [l, t],
          [r, t],
        ];
    this.strip(
      [[l, b], ...over, [r, b]],
      [
        [wide, 0],
        [wide, out],
        [wide * 0.72, out],
        [wide * 0.6, out * 0.6],
        [0, out * 0.6],
        [0, 0],
      ],
    );
  }

  /** A raised (or, with `out` below 0, sunk) panel with a frame round it. */
  frame([l, t, r, b]: Box, wide: number, out: number): void {
    this.strip(
      [
        [l, b],
        [l, t],
        [r, t],
        [r, b],
      ],
      [
        [0, 0],
        [-wide * 0.25, out],
        [-wide * 0.75, out],
        [-wide, 0],
      ],
      { ring: true },
    );
  }

  /** A gable over a window: `apex` over `eaves`, whose moulding ends at `foot`. */
  pediment(
    l: number,
    r: number,
    [apex, eaves, foot]: [number, number, number],
    out: number,
    { thick = 0.16, round = false } = {},
  ): void {
    const line = round
      ? this.curve(l, r, eaves, apex, 12)
      : ([
          [l, eaves],
          [(l + r) / 2, apex],
          [r, eaves],
        ] as At[]);
    this.strip(line, [
      [0, 0],
      [0, out],
      [-thick * 0.4, out * 0.96],
      [-thick * 0.5, out * 0.72],
      [-thick, out * 0.5],
      [-thick, 0],
    ]);
    this.ledge(l, r, [
      [eaves, 0],
      [eaves, out],
      [eaves + (foot - eaves) * 0.4, out * 0.95],
      [eaves + (foot - eaves) * 0.5, out * 0.6],
      [foot, out * 0.4],
      [foot, 0],
    ]);
  }

  /** A sill or a small cornice: a plate, and a hollow moulding under it. */
  sill([l, t, r, b]: Box, out: number): void {
    const h = b - t;
    this.ledge(l, r, [
      [t, 0],
      [t + h * 0.06, out],
      [t + h * 0.45, out],
      [t + h * 0.55, out * 0.7],
      [t + h * 0.85, out * 0.4],
      [b, out * 0.3],
      [b, 0],
    ]);
  }

  /** A keystone: narrower below. */
  key([l, t, r, b]: Box, out: number, narrow = 0.75): void {
    const c = (l + r) / 2;
    const h = ((r - l) / 2) * narrow;
    const p = (x: number, y: number, o: number): P3 => [this.x(x), this.y(y), o];
    const [a, d, e, f] = [
      p(c - h, b, out * 0.7),
      p(c + h, b, out * 0.7),
      p(r, t, out),
      p(l, t, out),
    ];
    this.emit([a, d, e, f]);
    const flat = ([x, y]: P3): P3 => [x, y, 0];
    for (const [q, s, light] of [
      [a, d, 0.5],
      [d, e, 0.85],
      [e, f, 1],
      [f, a, 0.85],
    ] as const)
      this.emit([flat(q), flat(s), s, q], light);
  }

  /**
   * A console: a block whose front rolls out at the top and in below. `form`: down (0..1) and out
   * (0..1).
   */
  console([l, t, r, b]: Box, out: number, form: At[] = SCROLLS): void {
    const [u, v] = [this.x(l), this.x(r)];
    // (A small one with fewer edges.)
    const plain = (b - t) * this.c.my < 0.45 && form.length > 6;
    const line = form
      .filter((_, i) => !plain || i % 2 || i === 0 || i === form.length - 1)
      .map(([d, o]): At => [this.y(t + (b - t) * d), o * out]);
    this.skin(line.map(([y, o]) => [u, v].map((x): P3 => [x, y, o])));
    for (const x of [u, v])
      for (let i = 0; i + 1 < line.length; i++) {
        const [p, q] = [line[i], line[i + 1]];
        if (p[0] - q[0] < 1e-4) continue;
        const ring: P3[] = [
          [x, p[0], 0],
          [x, q[0], 0],
          [x, ...q],
          [x, ...p],
        ];
        const inner = x + (x === u ? 0.02 : -0.02);
        this.emit(x === u ? ring : ring.reverse(), 0.8, { from: ring.map(([, y]) => [inner, y]) });
      }
    const [y, o] = line.at(-1)!;
    if (o > 0.01)
      this.emit(
        [
          [u, y, 0],
          [v, y, 0],
          [v, y, o],
          [u, y, o],
        ],
        0.5,
      );
  }

  /**
   * A round thing standing upright, its middle `out` in front of the wall. `form`: down (0..1) and
   * how wide (m); `turn`: how much of it is there, from the middle of its front to each side.
   */
  turned(
    x: number,
    [t, b]: [number, number],
    form: At[],
    out: number,
    { n = 8, turn = 0.55 } = {},
  ): void {
    const cx = this.x(x);
    this.skin(
      form.map(([d, r]) =>
        range(n + 1).map((k): P3 => {
          const a = ((2 * k) / n - 1) * turn * Math.PI;
          return [cx + Math.sin(a) * r, this.y(t + (b - t) * d), out + Math.cos(a) * r];
        }),
      ),
      1,
      // (Off its very edges, where the picture has the wall behind it.)
      ([px, py]) => [cx + (px - cx) * 0.85, py],
    );
  }

  /** A column, slimmer towards its top. */
  column([l, t, r, b]: Box, out: number, n = 10): void {
    const w = ((r - l) / 2) * this.c.mx;
    this.turned(
      (l + r) / 2,
      [t, b],
      [
        [0, w * 0.86],
        [0.35, w * 0.96],
        [1, w],
      ],
      out,
      { n },
    );
  }

  /** A pillar on the wall, with grooves down its front if there are any. */
  pilaster([l, t, r, b]: Box, out: number, flutes = 0): void {
    if (!flutes) return this.block([l, t, r, b], out, { top: false, bottom: false });
    const w = this.x(r) - this.x(l);
    const xs = [0];
    for (let i = 0; i < flutes; i++)
      for (const f of [0.3, 0.5, 0.7]) xs.push(((i + f + 0.25) / (flutes + 0.5)) * w);
    xs.push(w);
    const [y0, y1, u] = [this.y(b), this.y(t), this.x(l)];
    for (let i = 0; i + 1 < xs.length; i++) {
      const o = [i, i + 1].map((k) => (k % 3 === 2 ? out - 0.025 : out));
      this.emit([
        [u + xs[i], y0, o[0]],
        [u + xs[i + 1], y0, o[1]],
        [u + xs[i + 1], y1, o[1]],
        [u + xs[i], y1, o[0]],
      ]);
    }
    for (const x of [u, u + w]) {
      const ring: P3[] = [
        [x, y0, 0],
        [x, y0, out],
        [x, y1, out],
        [x, y1, 0],
      ];
      this.emit(x === u ? ring : ring.reverse(), 0.85);
    }
  }

  /**
   * A leafy capital on a pillar or a column that is `neck` wide (of the capital's own width) and
   * `out` proud of the wall.
   */
  capital([l, t, r, b]: Box, out: number, { neck = 0.72, plate = 0.13, leaves = true } = {}): void {
    const { mx, my } = this.c;
    const [cx, half, high] = [this.x((l + r) / 2), ((r - l) / 2) * mx, (b - t) * my];
    const top = this.y(t);
    // How wide it is so far down, and how far out: a bell.
    const bell = (d: number) => neck + (0.93 - neck) * Math.pow(1 - d, 2.2);
    const deep = (d: number) => out + half * (bell(d) - neck) * 0.9;
    const rows = [plate, 0.3, 0.6, 1];
    const p = (side: number, d: number, o: number): P3 => [
      cx + side * half * bell(d),
      top - high * d,
      o,
    ];
    for (let i = 0; i + 1 < rows.length; i++) {
      const [d, e] = [rows[i], rows[i + 1]];
      this.emit([p(-1, e, deep(e)), p(1, e, deep(e)), p(1, d, deep(d)), p(-1, d, deep(d))], 0.9);
      this.emit([p(1, e, deep(e)), p(1, e, 0), p(1, d, 0), p(1, d, deep(d))], 0.75);
      this.emit([p(-1, e, 0), p(-1, e, deep(e)), p(-1, d, deep(d)), p(-1, d, 0)], 0.75);
    }
    this.block([l, t, r, t + (b - t) * plate], deep(plate) + 0.03);
    if (!leaves) return;
    this.small(() => {
      const leaf = (x: number, wide: number, from: number, to: number, curl: number) => {
        // From its foot up along the bell, and over at its tip.
        const o = deep(from) + 0.005;
        const line: [d: number, out: number, w: number][] = [
          [to + 0.07, deep(to) + curl, 0.35],
          [to, deep(to) + curl * 0.85, 0.75],
          [to + (from - to) * 0.3, deep(to + (from - to) * 0.3) + curl * 0.3, 1],
          [from, o, 0.8],
        ];
        this.skin(
          line.map(([d, q, w]) =>
            [-1, 0, 1].map((k): P3 => [
              cx + x * half * bell(d) + k * w * wide * half,
              top - high * d,
              q + (k ? 0 : 0.018),
            ]),
          ),
          0.95,
        );
      };
      for (const x of [-0.72, 0, 0.72]) leaf(x, 0.3, 1, 0.66, half * 0.28);
      for (const x of [-0.42, 0.42]) leaf(x, 0.28, 0.72, 0.38, half * 0.3);
      // The scrolls under the corners of its plate.
      for (const s of [-1, 1]) {
        const [x, y, q] = [cx + s * half * 0.8, top - high * 0.24, deep(plate)];
        const radius = high * 0.12;
        const round = range(9).map((k): [number, number] => {
          const a = (k / 8) * Math.PI * 2;
          return [Math.cos(a) * radius, Math.sin(a) * radius];
        });
        this.skin(
          [
            [0.02, 0.35],
            [0.05, 0.75],
            [0.03, 1],
            [-0.05, 1],
          ].map(([z, w]) => round.map(([c, d]): P3 => [x - c * w, y - d * w, q + z])),
          0.95,
        );
      }
    });
  }

  /** A capital with two scrolls, on a pillar or a column that is `out` proud of the wall. */
  scrolls([l, t, r, b]: Box, out: number): void {
    const h = b - t;
    this.block([l, t, r, t + h * 0.18], out + 0.04);
    const w = (r - l) * 0.36;
    this.block([l + w * 0.5, t + h * 0.18, r - w * 0.5, t + h * 0.72], out + 0.01);
    this.collar(l + w * 0.55, r - w * 0.55, out, [
      [t + h * 0.72, 0],
      [t + h * 0.78, 0.02],
      [b, 0],
    ]);
    for (const x of [l, r - w]) {
      const at: Box = [x, t + h * 0.18, x + w, t + h * 0.92];
      this.on(out - 0.05, () =>
        this.boss(
          at,
          0.09,
          [
            [0, 1],
            [0.3, 1],
            [0.45, 0.75],
            [0.75, 0.9],
            [1, 0.85],
            [1, 0],
          ],
          10,
        ),
      );
    }
  }

  /** A round boss: rings of radii (0..1 of its own), each so far out (0..1 of `out`). */
  boss([l, t, r, b]: Box, out: number, form: At[] = DOME, n = 12): void {
    const [cx, cy] = [this.x((l + r) / 2), this.y((t + b) / 2)];
    const [rx, ry] = [this.x(r) - cx, this.y(t) - cy];
    // (Nobody sees the leaves of a rose as small as a hand.)
    if (Math.max(rx, ry) < 0.13) [form, n] = [BUD, Math.min(n, 6)];
    this.skin(
      form.map(([w, o]) =>
        range(n + 1).map((k): P3 => {
          const a = (k / n) * Math.PI * 2;
          return [cx - Math.cos(a) * rx * w, cy - Math.sin(a) * ry * w, o * out];
        }),
      ),
    );
  }

  /** A garland hanging between two places, `sag` deep (%). */
  garland(l: number, r: number, y: number, sag: number, thick: number): void {
    const N = 8;
    const [u, v] = [this.x(l), this.x(r)];
    const points = range(N + 1).map((i): At => {
      const f = (2 * i) / N - 1;
      return [u + ((v - u) * i) / N, this.y(y + sag * (1 - f * f))];
    });
    this.skin(
      [-1, -0.5, 0.2, 0.8, 1].map((h) =>
        points.map(([x, h0], i): P3 => {
          const w = thick * (0.55 + 0.45 * Math.sin((i / N) * Math.PI));
          return [x, h0 - h * w, Math.sqrt(1 - h * h) * w * 1.2];
        }),
      ),
    );
  }

  /** Heights over a net of points, as digits of base 36 row by row: what no rule describes. */
  carving([l, t, r, b]: Box, rows: string[], out: number): void {
    const [n, m] = [rows[0].length, rows.length];
    this.skin(
      rows.map((row, i) =>
        [...row].map((c, k): P3 => [
          this.x(l + ((r - l) * k) / (n - 1)),
          this.y(t + ((b - t) * i) / (m - 1)),
          (parseInt(c, 36) / 35) * out,
        ]),
      ),
      1,
      undefined,
      true,
    );
  }

  /** A stone balustrade before the wall, and round to it at its ends. */
  balustrade(
    [l, t, r, b]: Box,
    out: number,
    {
      n,
      sides = 0,
      post = 0.2,
      rail = 0.16,
      foot = 0.12,
      posts = [0, 1],
    }: {
      /** How many balusters along its front, and along each side. */
      n: number;
      sides?: number;
      /** How wide its posts are (m), and where (0..1). */
      post?: number;
      rail?: number;
      foot?: number;
      posts?: number[];
    },
  ): void {
    const h = b - t;
    const w = post / this.c.mx;
    const [under, over] = [t + h * rail, b - h * foot];
    const beam = (a: number, c: number) => {
      // Its rail and its foot are long blocks, seen from both sides.
      const thick = 0.17;
      const plan: [number, number][] = [
        [l, 0],
        [l, out],
        [r, out],
        [r, 0],
      ];
      this.cornice(
        plan,
        [
          [a, -thick],
          [a, 0.03],
          [a + (c - a) * 0.6, 0.03],
          [c, 0],
          [c, -thick],
          [a, -thick],
        ],
        false,
      );
    };
    beam(t, under);
    beam(over, b);
    const places = posts.map((f) => l + w / 2 + (r - l - w) * f);
    for (const x of places)
      this.on(out - 0.18, () => this.block([x - w / 2, t, x + w / 2, b], 0.2, { bottom: false }));
    this.small(() => {
      const one = (x: number, o: number) =>
        this.turned(
          x,
          [under, over],
          BALUSTER.map(([d, q]): At => [d, q * 0.075]),
          o,
          {
            n: 6,
            turn: 1,
          },
        );
      for (let i = 0; i + 1 < places.length; i++) {
        const [a, c] = [places[i] + w / 2, places[i + 1] - w / 2];
        const many = Math.max(1, Math.round((n * (c - a)) / (r - l - w * places.length)));
        for (let k = 0; k < many; k++) one(a + ((c - a) * (k + 0.5)) / many, out - 0.08);
      }
      for (const x of [l + w * 0.4, r - w * 0.4])
        for (let k = 0; k < sides; k++) one(x, ((out - 0.2) * (k + 0.5)) / sides);
    });
  }

  /** The floor of a balcony: a plate with a moulded edge, and its underside. */
  slab([l, t, r, b]: Box, out: number): void {
    const h = b - t;
    const plan: [number, number][] = [
      [l, 0],
      [l, out],
      [r, out],
      [r, 0],
    ];
    this.cornice(
      plan,
      [
        [t, -out * 0.98, t + h * 0.3],
        [t, 0.03, t + h * 0.2],
        [t + h * 0.4, 0.03],
        [t + h * 0.55, -0.01],
        [b, -0.06],
      ],
      false,
    );
    const [u, v, y] = [this.x(l) + 0.06, this.x(r) - 0.06, this.y(b)];
    const from: At[] = [
      [u, y + 0.05],
      [v, y + 0.05],
      [v, y + 0.03],
      [u, y + 0.03],
    ];
    this.emit(
      [
        [u, y, 0],
        [v, y, 0],
        [v, y, out - 0.06],
        [u, y, out - 0.06],
      ],
      0.45,
      { from },
    );
  }

  /** A flat iron bar from one place to the next, facing out and to the side. */
  private bar(p: P3, q: P3, w: number): void {
    const d = unit([q[0] - p[0], q[1] - p[1], q[2] - p[2]]);
    const across: P3[] =
      Math.abs(d[1]) > 0.7
        ? [
            [1, 0, 0],
            [0, 0, 1],
          ]
        : [[0, 1, 0], Math.abs(d[2]) > 0.7 ? [1, 0, 0] : [0, 0, 1]];
    for (const a of across) {
      const off = (v: P3, s: number): P3 => [
        v[0] + a[0] * s * w,
        v[1] + a[1] * s * w,
        v[2] + a[2] * s * w,
      ];
      this.emit([off(p, -0.5), off(q, -0.5), off(q, 0.5), off(p, 0.5)], 0.9);
    }
  }

  /** An iron railing round a balcony, from its rail down to its floor. */
  railing(
    [l, t, r, b]: Box,
    out: number,
    {
      style = 'bars',
      hex = IRON,
      belly = 0,
      panels = Math.max(2, Math.round(((r - l) * this.c.mx) / 0.75)),
      gap = 0.13,
    }: {
      style?: 'bars' | 'scrolls' | 'rings';
      hex?: number;
      belly?: number;
      panels?: number;
      gap?: number;
    } = {},
  ): void {
    const [u, v, y0, y1] = [this.x(l), this.x(r), this.y(b), this.y(t)];
    const high = y1 - y0;
    /** Its three sides: from where, which way, and how long. */
    const sides: [P3, P3, number][] = [
      [[u, 0, 0], [0, 0, 1], out],
      [[u, 0, out], [1, 0, 0], v - u],
      [[v, 0, out], [0, 0, -1], out],
    ];
    this.dyed(hex, () => {
      for (const [from, way, long] of sides) {
        const outer = unit([-way[2], 0, way[0]]);
        const at = (s: number, h: number): P3 => {
          // (Some bulge out below, for the gowns of the ladies.)
          const o = belly * Math.sin(Math.min(1, (1 - h) * 1.25) * Math.PI);
          return [
            from[0] + way[0] * s + outer[0] * o,
            y0 + high * h,
            from[2] + way[2] * s + outer[2] * o,
          ];
        };
        this.bar(at(0, 1), at(long, 1), 0.05);
        this.bar(at(0, 0.03), at(long, 0.03), 0.03);
        const posts = way[2] ? 1 : panels;
        for (let i = 0; i <= posts; i++)
          this.bar(at((long * i) / posts, 0), at((long * i) / posts, 1), 0.035);
        if (belly || style === 'bars') {
          const n = Math.max(2, Math.round(long / gap));
          const steps = belly ? [0, 0.12, 0.3, 0.5, 0.75, 1] : [0, 1];
          this.small(() => {
            for (let i = 1; i < n; i++)
              for (let k = 0; k + 1 < steps.length; k++)
                this.bar(at((long * i) / n, steps[k]), at((long * i) / n, steps[k + 1]), 0.02);
          });
          if (belly) continue;
        }
        if (style === 'bars') continue;
        this.bar(at(0, 0.82), at(long, 0.82), 0.03);
        this.small(() => {
          const many = way[2] ? Math.max(1, Math.round((long / (v - u)) * panels)) : panels;
          const w = long / many;
          const ribbon = (line: At[], thick = 0.02) => {
            // A curve of flat iron in the plane of the railing.
            for (let i = 0; i + 1 < line.length; i++) {
              const [p, q] = [line[i], line[i + 1]];
              const [dx, dy] = [(q[0] - p[0]) * 1, (q[1] - p[1]) * high];
              const s = Math.hypot(dx, dy) || 1;
              const [nx, ny] = [((-dy / s) * thick) / 2, ((dx / s) * thick) / 2 / high];
              this.emit(
                [
                  at(p[0] - nx, p[1] - ny),
                  at(q[0] - nx, q[1] - ny),
                  at(q[0] + nx, q[1] + ny),
                  at(p[0] + nx, p[1] + ny),
                ],
                0.9,
              );
            }
          };
          for (let i = 0; i < many; i++) {
            const a = i * w;
            if (style === 'rings') {
              const n = Math.max(1, Math.round(w / 0.3));
              for (let k = 0; k < n; k++) {
                const x = a + ((k + 0.5) * w) / n;
                ribbon(
                  range(11).map((j): At => {
                    const g = (j / 10) * Math.PI * 2;
                    return [x + Math.cos(g) * 0.07, 0.5 + (Math.sin(g) * 0.07) / high];
                  }),
                );
                this.bar(at(x, 0.03), at(x, 0.5 - 0.07 / high), 0.02);
                this.bar(at(x, 0.5 + 0.07 / high), at(x, 0.82), 0.02);
              }
              continue;
            }
            // Crosses in the frieze, and below it a scroll that rolls up at both of its ends.
            for (let k = 0; k < 3; k++) {
              const [x, y] = [a + (k * w) / 3, a + ((k + 1) * w) / 3];
              ribbon(
                [
                  [x, 0.82],
                  [y, 1],
                ],
                0.015,
              );
              ribbon(
                [
                  [x, 1],
                  [y, 0.82],
                ],
                0.015,
              );
            }
            const flip = i % 2 ? -1 : 1;
            const middle = a + w / 2;
            for (const s of [1, -1]) {
              const [r0, cy] = [Math.min(w * 0.3, high * 0.2), 0.42 + s * 0.17];
              const cx = middle + s * flip * w * 0.12;
              const spiral = range(13).map((j): At => {
                const g = (j / 12) * Math.PI * 2.6;
                const q = r0 * (1 - 0.8 * (j / 12));
                const start = s * flip > 0 ? Math.PI : 0;
                const turn = start - flip * g;
                return [cx + Math.cos(turn) * q, cy + (Math.sin(turn) * q * s) / high];
              });
              ribbon([
                [middle - s * flip * w * 0.42, 0.42 - s * 0.3],
                [middle - s * flip * w * 0.3, 0.42 - s * 0.05],
                ...spiral,
              ]);
            }
          }
        });
      }
    });
  }

  /** A pipe for the rain, down the wall. */
  pipe(line: At[], r = 0.055): void {
    this.skin(
      line.map(([x, y]) =>
        range(5).map((i): P3 => {
          const a = ((i - 2) / 2) * 0.55 * Math.PI;
          return [this.x(x) + Math.sin(a) * r, this.y(y), 0.03 + (0.9 + Math.cos(a)) * r];
        }),
      ),
    );
  }

  /** A roof of glass on iron over a door: from the wall at `t` down to its front edge at `b`. */
  canopy([l, t, r, b]: Box, out: number, foot: number, hex = IRON): void {
    const [u, v, y1, y0] = [this.x(l), this.x(r), this.y(t), this.y(b)];
    const slope = Math.min(0.7, (v - u) * 0.18);
    const panes = Math.max(3, Math.round((v - u) / 0.6));
    const top = (f: number): P3 => [u + slope + (v - u - 2 * slope) * f, y1, 0.02];
    const low = (f: number): P3 => [u + (v - u) * f, y0, out];
    for (let i = 0; i < panes; i++) {
      const [a, c] = [i / panes, (i + 1) / panes];
      this.emit([low(a), low(c), top(c), top(a)], 1);
    }
    this.emit([[u, y0, 0], low(0), top(0)], 1);
    this.emit([low(1), [v, y0, 0], top(1)], 1);
    this.dyed(hex, () => {
      this.bar(low(0), low(1), 0.07);
      this.bar([u, y0, 0], low(0), 0.06);
      this.bar([v, y0, 0], low(1), 0.06);
      this.small(() => {
        for (let i = 0; i <= panes; i++) {
          const [p, q] = [low(i / panes), top(i / panes)];
          this.bar([p[0], p[1] + 0.01, p[2]], [q[0], q[1] + 0.01, q[2]], 0.025);
        }
        for (const x of [u + (v - u) * 0.12, v - (v - u) * 0.12]) {
          // Its brackets: a quarter of a circle down to the wall.
          const h = y0 - this.y(foot);
          const line = range(7).map((k): P3 => {
            const a = ((k / 6) * Math.PI) / 2;
            return [x, y0 - h * (1 - Math.cos(a)), out * 0.85 * (1 - Math.sin(a))];
          });
          for (let k = 0; k < 6; k++) this.bar(line[k], line[k + 1], 0.035);
          this.bar([x, y0, 0.02], [x, y0 - h, 0.02], 0.035);
        }
      });
    });
  }

  /** A lantern on a crooked arm. */
  lantern([l, t, r, b]: Box, out: number, hex = IRON): void {
    const [x, w] = [(l + r) / 2, ((r - l) / 2) * this.c.mx];
    const h = b - t;
    this.on(out, () => {
      this.dyed(hex, () => {
        this.turned(
          x,
          [t, t + h * 0.22],
          [
            [0, 0.01],
            [0.35, 0.05],
            [0.5, w],
            [1, w * 0.95],
          ],
          0,
          { n: 6, turn: 1 },
        );
        this.turned(
          x,
          [t + h * 0.62, t + h * 0.72],
          [
            [0, w * 0.62],
            [1, 0.02],
          ],
          0,
          { n: 6, turn: 1 },
        );
      });
      this.dyed(0x8f7048, () =>
        this.turned(
          x,
          [t + h * 0.22, t + h * 0.62],
          [
            [0, w * 0.88],
            [1, w * 0.58],
          ],
          0,
          { n: 6, turn: 1 },
        ),
      );
      this.dyed(hex, () => {
        for (let k = 0; k < 6; k++) {
          const a = (k / 3) * Math.PI;
          const at = (r: number, down: number): P3 => [
            this.x(x) + Math.sin(a) * w * r,
            this.y(t + h * down),
            Math.cos(a) * w * r,
          ];
          this.bar(at(0.9, 0.2), at(0.6, 0.63), 0.022);
        }
      });
    });
    this.dyed(hex, () => {
      const [cx, y] = [this.x(x), this.y(t + h * 0.72)];
      const low = this.y(b);
      const line = range(8).map((k): P3 => {
        const a = (k / 7) * Math.PI;
        return [cx, y - (y - low) * Math.sin(a) * 0.9, out * (0.5 + 0.5 * Math.cos(a))];
      });
      for (let k = 0; k < 7; k++) this.bar(line[k], line[k + 1], 0.04);
    });
  }

  /** Someone in a long robe, carved in stone. `lean`: which way (-1, 1) the raised arm is. */
  statue([l, t, r, b]: Box, out: number, lean: number): void {
    const h = (b - t) * this.c.my;
    const [cx, foot] = [this.x((l + r) / 2), this.y(b)];
    // How high (0..1), half as wide and as deep (of the height).
    const body: [number, number, number][] = [
      [0.86, 0.035, 0.035],
      [0.84, 0.07, 0.05],
      [0.8, 0.125, 0.065],
      [0.7, 0.115, 0.08],
      [0.6, 0.095, 0.07],
      [0.5, 0.125, 0.085],
      [0.35, 0.12, 0.09],
      [0.15, 0.125, 0.09],
      [0, 0.14, 0.1],
    ];
    const N = 14;
    const sway = (y: number) => lean * 0.02 * Math.sin(y * 4) * h;
    const around = (y: number, w: number, d: number, fold: number) =>
      range(N + 1).map((k): P3 => {
        const a = ((2 * k) / N - 1) * Math.PI;
        const q = 1 + fold * (k % 2 ? 1 : -1);
        return [
          cx + sway(y) + Math.sin(a) * w * h * q,
          foot + y * h,
          out + Math.cos(a) * d * h * q,
        ];
      });
    this.skin(body.map(([y, w, d]) => around(y, w, d, y < 0.6 ? 0.09 * (1 - y) : 0)));
    const head = [0.99, 0.965, 0.93, 0.89, 0.86].map((y, i) =>
      around(y, [0.012, 0.045, 0.055, 0.045, 0.03][i], [0.012, 0.05, 0.06, 0.05, 0.03][i], 0),
    );
    this.skin(head);
    const limb = (line: P3[], w: number) =>
      this.skin(
        line.map(([x, y, z], i) =>
          range(7).map((k): P3 => {
            const a = ((2 * k) / 6 - 1) * Math.PI;
            const q = w * h * (1 - 0.3 * (i / (line.length - 1)));
            return [cx + x * h + Math.sin(a) * q, foot + y * h, out + z * h + Math.cos(a) * q];
          }),
        ),
      );
    // One arm bent across the breast, the other hanging down.
    limb(
      [
        [lean * 0.12, 0.79, 0],
        [lean * 0.15, 0.66, 0.03],
        [lean * 0.1, 0.6, 0.08],
        [lean * 0.02, 0.58, 0.1],
      ],
      0.036,
    );
    limb(
      [
        [-lean * 0.12, 0.79, 0],
        [-lean * 0.15, 0.62, 0.02],
        [-lean * 0.13, 0.46, 0.05],
      ],
      0.036,
    );
  }
}

/** Which way, and how far for each metre, the corners of a line move when all of it moves left. */
function mitred(path: At[], ring: boolean): At[] {
  const last = path.length - 1;
  const left = range(last).map((i): At => {
    const [dx, dy] = [path[i + 1][0] - path[i][0], path[i + 1][1] - path[i][1]];
    const l = Math.hypot(dx, dy) || 1;
    return [-dy / l, dx / l];
  });
  return path.map((_, i) => {
    const a = left[i ? i - 1 : ring ? last - 1 : 0];
    const b = left[i < last ? i : ring ? 0 : last - 1];
    const k = 1 / Math.max(0.2, 1 + a[0] * b[0] + a[1] * b[1]);
    return [(a[0] + b[0]) * k, (a[1] + b[1]) * k];
  });
}

/** A bracket whose front rolls out above and in below. */
export const SCROLLS: At[] = [
  [0, 0.8],
  [0.06, 1],
  [0.2, 0.98],
  [0.34, 0.75],
  [0.5, 0.48],
  [0.7, 0.36],
  [0.85, 0.42],
  [1, 0.2],
];
const DOME: At[] = [
  [0, 1],
  [0.45, 0.9],
  [0.8, 0.5],
  [1, 0],
];
/** A rose: a button, and petals round it. */
export const ROSE: At[] = [
  [0, 1],
  [0.25, 0.8],
  [0.4, 0.3],
  [0.7, 0.75],
  [1, 0],
];
/** A ring, hollow in the middle. */
const BUD: At[] = [
  [0, 1],
  [0.6, 0.75],
  [1, 0],
];
export const RING: At[] = [
  [0.55, 0],
  [0.65, 0.9],
  [0.85, 1],
  [1, 0],
];
const BALUSTER: At[] = [
  [0, 0.8],
  [0.12, 0.8],
  [0.2, 0.45],
  [0.42, 0.55],
  [0.68, 1],
  [0.85, 0.5],
  [0.92, 0.85],
  [1, 0.85],
];
