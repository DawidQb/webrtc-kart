import { SUN } from './lap';
import { CODE } from './materials';
import { WINDOWS, ROOMS, type WindowName } from './names';
import { RUNS } from './runs';

/**
 * House walls in relief: windows set into the wall, with sills, surrounds, cornices and
 * pediments, shop windows with rooms behind them. The proportions are those of the painted walls
 * (../real-town/textures.ts), which take over in the distance.
 */

/**
 * Takes a polygon: its corners, texture coordinates, material, colour, how open it lies, and which
 * way it faces at each corner, if it is part of something round.
 */
export type Put = (
  p: number[][],
  uv: number[][],
  code: number,
  hex: number,
  open?: number,
  normals?: number[][],
) => void;

/** A stretch of wall seen from outside: from its left end, in metres along, up and out. */
export class Wall {
  readonly length: number;
  private readonly e: [number, number];
  constructor(
    readonly put: Put,
    readonly from: [x: number, y: number, z: number],
    to: [x: number, z: number],
    readonly height: number,
    readonly hex: number,
  ) {
    const [dx, dz] = [to[0] - from[0], to[1] - from[2]];
    this.length = Math.hypot(dx, dz);
    this.e = [dx / this.length, dz / this.length];
  }

  at(u: number, y: number, out: number): number[] {
    const [ex, ez] = this.e;
    return [this.from[0] + ex * u - ez * out, this.from[1] + y, this.from[2] + ez * u + ex * out];
  }

  /** An upright rectangle, `out` in front of the wall; `uv`: left, top, right, bottom. */
  panel(
    [u0, y0, u1, y1]: Rect,
    out: number,
    code = CODE.material('plaster'),
    hex = this.hex,
    open = 1,
    [a, b, c, d]: Rect = [0, 0, 1, 1],
  ): void {
    if (u1 - u0 < 1e-3 || y1 - y0 < 1e-3) return;
    this.put(
      [this.at(u0, y0, out), this.at(u1, y0, out), this.at(u1, y1, out), this.at(u0, y1, out)],
      [
        [a, d],
        [c, d],
        [c, b],
        [a, b],
      ],
      code,
      hex,
      open,
    );
  }

  /** A block standing out from `back` to `out`; `skip` leaves out hidden sides. */
  block(
    [u0, y0, u1, y1]: Rect,
    out: number,
    hex = this.hex,
    o: { back?: number; code?: number; ends?: boolean; top?: boolean; bottom?: boolean } = {},
  ): void {
    const { back = 0, code = CODE.material('worn'), ends = true, top = true, bottom = true } = o;
    const q = (p: number[][], open: number) => this.put(p, FLAT, code, hex, open);
    this.panel([u0, y0, u1, y1], out, code, hex);
    if (top)
      q(
        [this.at(u0, y1, out), this.at(u1, y1, out), this.at(u1, y1, back), this.at(u0, y1, back)],
        1,
      );
    if (bottom)
      q(
        [this.at(u0, y0, back), this.at(u1, y0, back), this.at(u1, y0, out), this.at(u0, y0, out)],
        0.5,
      );
    if (ends) {
      q(
        [this.at(u0, y0, back), this.at(u0, y0, out), this.at(u0, y1, out), this.at(u0, y1, back)],
        0.85,
      );
      q(
        [this.at(u1, y0, out), this.at(u1, y0, back), this.at(u1, y1, back), this.at(u1, y1, out)],
        0.85,
      );
    }
  }

  /** The four inner sides of a hole `deep` into the wall. */
  reveal([u0, y0, u1, y1]: Rect, deep: number, hex = this.hex, top = true): void {
    const q = (p: number[][], open: number) => this.put(p, FLAT, CODE.material('worn'), hex, open);
    const [a, b, c, d] = [
      [u0, y0],
      [u1, y0],
      [u1, y1],
      [u0, y1],
    ] as const;
    const side = (p: readonly [number, number], r: readonly [number, number], open: number) =>
      q([this.at(...p, 0), this.at(...r, 0), this.at(...r, -deep), this.at(...p, -deep)], open);
    side(b, a, 0.75);
    side(c, b, 0.6);
    side(a, d, 0.6);
    if (top) side(d, c, 0.4);
  }
}

export type Rect = [u0: number, y0: number, u1: number, y1: number];
const FLAT = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
];
const TRIM = 0xe9e4d8;

const picture = (w: WindowName) => CODE.window(WINDOWS.indexOf(w));

export interface Opening {
  /** Middle and width along the wall; bottom and top. */
  u: number;
  w: number;
  y0: number;
  y1: number;
  window: WindowName;
  deep?: number;
  /** A round head: how much of the height it takes. */
  arch?: number;
  /** One can step out of it: no sill. */
  way?: boolean;
}

const ARCH = 10;
const HAIR = 0.003;

/** What rain does to a wall. */
export interface Rain {
  /** How dirty the house is: 0 where it was painted last year, 1 where nobody ever did. */
  dirt: number;
  /** How far below the top of the wall leaks begin (m). */
  eaves?: number;
  /** How far the sills reach beyond the windows (m). */
  sill?: number;
  /** The windows of the storey above, whose sills drip on this one. */
  above?: Opening[];
}

/**
 * The number of what runs down from this end of the window's sill (see CODE.stained), or 0.
 * Under many a window there is next to nothing, and hardly ever the same at both its ends.
 */
function trail(w: Wall, { u, y0 }: Opening, side: number, dirt: number): number {
  const luck = (n: number) => hash(w.from[0], w.from[2], u, y0 + w.from[1], side, n);
  if (luck(1) > 0.8 * Math.sqrt(dirt)) return 0;
  const much = Math.min(7, Math.round(7 * Math.sqrt(dirt) * (0.3 + 0.9 * luck(3))));
  return much && much * RUNS + Math.floor(luck(2) * RUNS);
}

/** The wall between y0 and y1 with holes in it, and what is in them. */
export function pierced(
  w: Wall,
  y0: number,
  y1: number,
  holes: Opening[],
  code = CODE.material('plaster'),
  rain: Rain = { dirt: 0.25 },
): void {
  // (The pieces lap over each other by a hair, or the dark would show between them.)
  const grown = ([a, b, c, d]: Rect): Rect => [a - HAIR, b - HAIR, c + HAIR, d + HAIR];
  const wall = (r: Rect) => w.panel(grown(r), 0, code);
  const hs = [...holes].sort((a, b) => a.u - b.u);
  if (!hs.length) return wall([0, y0, w.length, y1]);
  const hi = Math.max(...hs.map((h) => h.y1));
  const dirt = code === CODE.material('plaster') ? rain.dirt : 0;
  /** Where the eaves may leak on the wall. */
  const top = w.height - (rain.eaves ?? 0.3);
  const leaks = dirt > 0 && y1 > w.height - 0.01;
  const number =
    Math.round(dirt * 7) * RUNS + Math.floor(hash(w.from[0], w.from[2], w.length) * RUNS);
  const high = (r: Rect) => {
    if (!leaks) return wall(r);
    const [a, b, c, d] = grown(r);
    w.panel([a, b, c, d], 0, CODE.leaking, w.hex, 1, [number, top - d, number, top - b]);
  };
  /** Half way to its neighbours the wall is each window's: its sill drips on what is below it. */
  const under = (all: Opening[], b: number, d: (h: Opening) => number) => {
    let left = 0;
    all.forEach((h, k) => {
      const next = all[k + 1];
      const right = next ? (h.u + h.w / 2 + next.u - next.w / 2) / 2 : w.length;
      const dry = h.way || h.window === 'balcony';
      const [l, r] = [-1, 1].map((side) => (dry ? 0 : trail(w, h, side, dirt)));
      const half = h.w / 2 + (rain.sill ?? 0.06);
      const drips = (rect: Rect, id: number, side: number) => {
        if (!id) return wall(rect);
        const [a, y, c, z] = grown(rect);
        const at = (x: number) => half - side * (x - h.u) + 64 * id;
        w.panel([a, y, c, z], 0, CODE.stained, w.hex, 1, [at(a), h.y0 - z, at(c), h.y0 - y]);
      };
      if (l || r) {
        drips([left, b, h.u, d(h)], l, -1);
        drips([h.u, b, right, d(h)], r, 1);
      } else wall([left, b, right, d(h)]);
      left = right;
    });
  };
  if (leaks || !rain.above?.length) high([0, hi, w.length, y1]);
  else
    under(
      [...rain.above].sort((a, b) => a.u - b.u),
      hi,
      () => y1,
    );
  under(hs, y0, (h) => h.y0);
  let left = 0;
  hs.forEach((h, k) => {
    const [a, b] = [h.u - h.w / 2, h.u + h.w / 2];
    const right = k + 1 < hs.length ? (b + hs[k + 1].u - hs[k + 1].w / 2) / 2 : w.length;
    high([left, h.y0, a, hi]);
    high([b, h.y0, right, hi]);
    high([a, h.y1, b, hi]);
    left = right;
    const deep = h.deep ?? 0.16;
    w.panel([a, h.y0, b, h.y1], -deep, picture(h.window), 0xffffff, 0.8);
    if (!h.arch) {
      w.reveal([a, h.y0, b, h.y1], deep);
      return;
    }
    // A round head: the spandrels over it, and the curve's own depth.
    const spring = h.y1 - (h.y1 - h.y0) * h.arch;
    const rise = h.y1 - spring;
    w.reveal([a, h.y0, b, spring], deep, w.hex, false);
    const p = Array.from({ length: ARCH + 1 }, (_, k) => {
      const t = Math.PI * (1 - k / ARCH);
      return [h.u + (Math.cos(t) * h.w) / 2, spring + Math.sin(t) * rise] as const;
    });
    for (let k = 0; k < ARCH; k++) {
      const [q, r] = [p[k], p[k + 1]];
      w.put(
        [w.at(...q, 0), w.at(...r, 0), w.at(r[0], h.y1, 0), w.at(q[0], h.y1, 0)],
        FLAT,
        CODE.material('plaster'),
        w.hex,
      );
      w.put(
        [w.at(...r, 0), w.at(...q, 0), w.at(...q, -deep), w.at(...r, -deep)],
        FLAT,
        CODE.material('worn'),
        w.hex,
        0.5,
      );
    }
  });
}

/** Bands round an opening, a sill under it. */
export function surround(w: Wall, h: Opening, t: number, hex: number, out = 0.05): void {
  const [a, b] = [h.u - h.w / 2, h.u + h.w / 2];
  const top = h.arch ? h.y1 - (h.y1 - h.y0) * h.arch : h.y1;
  w.block([a - t, h.y0, a, top], out, hex, { top: false, bottom: false });
  w.block([b, h.y0, b + t, top], out, hex, { top: false, bottom: false });
  if (h.arch) {
    const rise = h.y1 - top;
    const p = Array.from({ length: ARCH + 1 }, (_, k) => {
      const q = Math.PI * (1 - k / ARCH);
      const [c, s] = [Math.cos(q), Math.sin(q)];
      return [
        [h.u + (c * h.w) / 2, top + s * rise],
        [h.u + c * (h.w / 2 + t), top + s * (rise + t)],
      ] as [[number, number], [number, number]];
    });
    for (let k = 0; k < ARCH; k++) {
      const [q, r] = [p[k], p[k + 1]];
      const code = CODE.material('worn');
      w.put(
        [w.at(...q[0], out), w.at(...r[0], out), w.at(...r[1], out), w.at(...q[1], out)],
        FLAT,
        code,
        hex,
      );
      w.put(
        [w.at(...q[1], out), w.at(...r[1], out), w.at(...r[1], 0), w.at(...q[1], 0)],
        FLAT,
        code,
        hex,
      );
    }
    w.block([h.u - t * 0.7, h.y1 - 0.02, h.u + t * 0.7, h.y1 + t * 1.7], out + 0.06, hex);
  } else w.block([a - t, h.y1, b + t, h.y1 + t], out, hex);
  if (!h.way) w.block([a - t - 0.05, h.y0 - 0.09, b + t + 0.05, h.y0], out + 0.1, hex);
}

/** A little roof over a window: a moulding, and on it a triangle (or a segment of a circle). */
export function hood(
  w: Wall,
  u: number,
  half: number,
  y: number,
  hex: number,
  kind: 'flat' | 'gable' | 'round',
): void {
  w.block([u - half, y, u + half, y + 0.07], 0.13, hex);
  w.block([u - half - 0.05, y + 0.07, u + half + 0.05, y + 0.13], 0.19, hex);
  for (const s of [-1, 1])
    w.block([u + s * (half - 0.1) - 0.055, y - 0.26, u + s * (half - 0.1) + 0.055, y], 0.1, hex);
  if (kind === 'flat') return;
  const n = kind === 'gable' ? 2 : 8;
  const rise = kind === 'gable' ? 0.34 : 0.3;
  const top = Array.from({ length: n + 1 }, (_, k) => {
    const f = (k / n) * 2 - 1;
    const v = kind === 'gable' ? 1 - Math.abs(f) : Math.sqrt(Math.max(0, 1 - f * f * 0.98));
    return [u + f * (half + 0.05), y + 0.13 + v * rise] as const;
  });
  const code = CODE.material('worn');
  for (let k = 0; k < n; k++) {
    const [p, q] = [top[k], top[k + 1]];
    const low = y + 0.13;
    // The field of the pediment, and the moulding along its edge.
    w.put(
      [w.at(p[0], low, 0.05), w.at(q[0], low, 0.05), w.at(...q, 0.05), w.at(...p, 0.05)],
      FLAT,
      code,
      hex,
      0.8,
    );
    const t = 0.07;
    const bar = [w.at(...p, 0.19), w.at(...q, 0.19), w.at(q[0], q[1] + t, 0.19)];
    w.put([...bar, w.at(p[0], p[1] + t, 0.19)], FLAT, code, hex);
    w.put(
      [
        w.at(p[0], p[1] + t, 0.19),
        w.at(q[0], q[1] + t, 0.19),
        w.at(q[0], q[1] + t, 0),
        w.at(p[0], p[1] + t, 0),
      ],
      FLAT,
      code,
      hex,
    );
    w.put([w.at(...p, 0), w.at(...q, 0), w.at(...q, 0.19), w.at(...p, 0.19)], FLAT, code, hex, 0.5);
  }
}

/** The main cornice right under the eaves, on brackets. */
export function crown(w: Wall, hex: number, rich: boolean): void {
  const y = w.height;
  const L = w.length;
  if (!rich) {
    w.block([0, y - 0.28, L, y - 0.08], 0.1, hex);
    w.block([0, y - 0.08, L, y + 0.02], 0.17, hex);
    return;
  }
  w.block([0, y - 0.72, L, y - 0.6], 0.07, hex);
  w.block([0, y - 0.26, L, y - 0.12], 0.24, hex);
  w.block([0, y - 0.12, L, y + 0.02], 0.34, hex);
  const n = Math.max(1, Math.round(L / 0.42));
  for (let k = 0; k < n; k++) {
    const u = ((k + 0.5) / n) * L;
    w.block([u - 0.07, y - 0.46, u + 0.07, y - 0.26], 0.2, hex, { top: false });
  }
}

/** A rain pipe with its hopper, down the wall at u. */
export function pipe(w: Wall, u: number, y0: number, hex: number): void {
  const r = 0.055;
  const N = 6;
  for (let k = 0; k < N; k++) {
    const [a, b] = [k, k + 1].map((q) => (q / N) * Math.PI * 2);
    const c = (t: number, y: number) => w.at(u + Math.cos(t) * r, y, 0.1 + Math.sin(t) * r);
    w.put([c(a, y0), c(b, y0), c(b, w.height - 0.2), c(a, w.height - 0.2)], FLAT, CODE.paint, hex);
  }
  w.block([u - 0.13, w.height - 0.4, u + 0.13, w.height - 0.12], 0.24, hex, { code: CODE.paint });
}

const pick = <T>(list: readonly T[], n: number): T => list[Math.floor(n) % list.length];

/** A number from 0 to 1 that is always the same for the same place. */
export function hash(...v: number[]): number {
  let h = 2166136261;
  for (const x of v) {
    h ^= Math.round(x * 64);
    h = Math.imul(h, 16777619);
    h ^= h >>> 13;
  }
  return ((h >>> 0) % 10007) / 10007;
}

/** Top of the moulding between two storeys of a town house, the step before a balcony's door. */
const STEP = 0.07;

export type ReliefLayer = 'house' | 'tenement' | 'tenementArch' | 'block' | 'blockPlain' | 'public';

/**
 * Windows of a wall with `bays` (or none) × `floors` of them; `house` is the same number all
 * round it. Those of the bays `ways` go down to the floor: there is a balcony before them.
 */
export function windows(
  w: Wall,
  layer: ReliefLayer,
  bays: number,
  floors: number,
  [col, row]: [number, number],
  house: number,
  ways: number[] = [],
): void {
  const bw = w.length / bays;
  const fh = w.height / floors;
  const old = layer === 'tenement' || layer === 'tenementArch';
  const style = house * 97;
  const trim = old ? pick([TRIM, 0xf2efe6, 0xddd3bf, TRIM], style) : TRIM;
  const usual: WindowName = old
    ? pick(['lace', 'bars', 'brown', 'plants', 'lace', 'blind'] as const, style * 1.7)
    : pick(['lace', 'blind', 'plants'] as const, style * 1.7);
  const arched = layer === 'tenementArch' && style % 1 < 0.45;
  // One house in five has been painted lately; and the sun dries a wall soon.
  const age = hash(house, 77);
  const [[x0, , z0], [x1, , z1]] = [w.at(0, 0, 0), w.at(0, 0, 1)];
  const sunny = (x1 - x0) * SUN[0] + (z1 - z0) * SUN[2] > 0.1;
  const dirt = age < 0.22 ? 0 : (0.4 + 0.77 * (age - 0.22)) * (sunny ? 0.75 : 1);
  const storeys = Array.from({ length: floors }, (_, f) => {
    const y = f * fh;
    const holes: Opening[] = [];
    for (let b = 0; b < bays; b++) {
      const u = (b + 0.5) * bw;
      const luck = hash(house, b, f + row);
      // Somebody has always changed theirs.
      const own: WindowName = luck < 0.7 ? usual : pick(['lace', 'plants', 'blind'], luck * 50);
      const one = (o: Omit<Opening, 'window'> & { window?: WindowName }) =>
        holes.push({ window: own, ...o });
      const way = old && ways.includes(b);
      if (layer === 'tenement')
        one({ u, w: bw * 0.387, y0: y + fh * (way ? STEP : 0.227), y1: y + fh * 0.773, way });
      else if (layer === 'tenementArch') {
        const y0 = way ? STEP : 0.219;
        // (Its head is as high as those beside it.)
        const arch = (0.255 * (0.742 - 0.219)) / (0.742 - y0);
        one({
          u,
          w: bw * 0.4,
          y0: y + fh * y0,
          y1: y + fh * 0.742,
          way,
          ...(arched && { arch, window: usual === 'brown' ? 'archBrown' : 'archWhite' }),
        });
      } else if (layer === 'house') {
        const c = (b + col) % 3;
        const door = (f + row) % 2 === 1 && c === 1;
        one({
          u,
          w: bw * (c === 2 ? 0.387 : 0.49),
          y0: y + fh * (door ? 0.05 : 0.305),
          y1: y + fh * 0.727,
          ...(door && { window: 'balcony' }),
        });
      } else if (layer === 'public')
        one({ u, w: bw * 0.727, y0: y + fh * 0.258, y1: y + fh * 0.766, deep: 0.12 });
      else if (layer === 'blockPlain')
        one({
          u,
          w: bw * ((b + col) % 3 === 1 ? 0.363 : 0.61),
          y0: y + fh * 0.297,
          y1: y + fh * 0.719,
          deep: 0.1,
        });
      else {
        // A block of flats: two windows and between them the way out to the balcony.
        const at = (a: number, z: number) => ({
          u: (b + (a + z) / 1024) * bw,
          w: ((z - a) / 512) * bw,
        });
        one({ ...at(24, 142), y0: y + fh * 0.289, y1: y + fh * 0.727, deep: 0.1 });
        one({
          ...at(180, 350),
          y0: y + fh * 0.03,
          y1: y + fh * 0.78,
          deep: 0.9,
          window: 'balcony',
        });
        one({ ...at(386, 488), y0: y + fh * 0.289, y1: y + fh * 0.727, deep: 0.1 });
      }
    }
    return holes;
  });
  storeys.forEach((holes, f) => {
    const y = f * fh;
    pierced(w, y, y + fh, holes, undefined, {
      dirt,
      eaves: old && w.length > 4 ? 0.72 : 0.28,
      sill: old ? bw * 0.064 + 0.05 : 0.06,
      // (A moulding between the storeys keeps it off the lower one.)
      above: old ? [] : storeys[f + 1],
    });
    for (const h of holes) {
      if (h.window === 'balcony') continue;
      if (!old) {
        w.block([h.u - h.w / 2 - 0.06, h.y0 - 0.05, h.u + h.w / 2 + 0.06, h.y0], 0.09, 0xb9b6ae, {
          code: CODE.paint,
        });
        if (layer === 'house' && style % 1 < 0.5) surround(w, h, 0.09, trim, 0.03);
        continue;
      }
      surround(w, h, bw * 0.064, trim);
      const kind =
        layer === 'tenement'
          ? 'flat'
          : arched
            ? null
            : pick(['gable', 'round', 'flat'] as const, style + f);
      if (kind) hood(w, h.u, bw * 0.305, y + fh * 0.815, trim, kind);
      // A panel under the window.
      if (style % 1 > 0.6 && !h.way)
        w.block([h.u - h.w / 2, y + fh * 0.1, h.u + h.w / 2, y + fh * 0.18], 0.03, trim);
    }
    if (old && w.length > 2)
      w.block(
        [0, y + fh * 0.023, w.length, y + fh * STEP],
        layer === 'tenement' ? 0.07 : 0.09,
        trim,
        {
          ends: false,
        },
      );
  });
  if (layer === 'block' || layer === 'blockPlain') return;
  crown(w, old ? trim : w.hex, old && w.length > 4);
  if (w.length > 5) pipe(w, 0.18, 0, pick([0x8d9296, 0x7a4a36, 0x5f6468], style));
}

const FRAMES = [0x2b2d30, 0x4a3323, 0xe6e4dd, 0x2f4538, 0x3a3f45, 0x5b2a26];
const SHOP_WALLS = [0xd8d0c0, 0xb9b0a2, 0x9c8f80, 0xe4ddcf];

/** The ground floor of a town house: shop windows, doors, a plinth and a moulding over them. */
export function shops(w: Wall, bays: number, house: number): void {
  const bw = w.length / bays;
  const h = w.height;
  const style = house * 71;
  const frame = pick(FRAMES, style);
  const stone = hash(house, 5) < 0.5 ? w.hex : pick(SHOP_WALLS, style * 3);
  const wall = new Wall(
    w.put,
    w.from,
    [w.at(w.length, 0, 0)[0], w.at(w.length, 0, 0)[2]],
    h,
    stone,
  );
  const y1 = h * 0.76;
  const kinds = Array.from({ length: bays }, (_, b) => {
    const v = hash(house, b, 9);
    return (b % 3 === 1 && v < 0.8) || v > 0.93 ? 'door' : 'window';
  });
  const wide = (k: number) => bw * (kinds[k] === 'door' ? 0.44 : 0.8);
  let at = 0;
  kinds.forEach((kind, k) => {
    const u = (k + 0.5) * bw;
    const [a, b] = [u - wide(k) / 2, u + wide(k) / 2];
    const foot = kind === 'door' ? 0.06 : 0.42;
    wall.panel([at, 0, a, h], 0);
    wall.panel([a, 0, b, foot], 0);
    wall.panel([a, y1, b, h], 0);
    at = b;
    const deep = kind === 'door' ? 0.34 : 0.22;
    wall.reveal([a, foot, b, y1], deep, stone);
    const bar = 0.07;
    if (kind === 'door') {
      const photo = hash(house, k, 3) < 0.6;
      wall.panel(
        [a, foot, b, y1],
        -deep,
        photo ? CODE.window(WINDOWS.indexOf('glassDoor')) : CODE.window(WINDOWS.indexOf('balcony')),
        photo ? 0xffffff : frame,
        0.7,
      );
      wall.block([a - 0.05, 0, b + 0.05, foot], 0.24, 0x9b968d, {
        code: CODE.material('concrete'),
      });
      return;
    }
    // One of the photographed displays now and then, else a room to look into.
    const v = hash(house, k, 7);
    if (v < 0.12) {
      wall.panel([a, foot, b, y1], -deep, picture('shopSport'), 0xffffff, 0.8);
      return;
    }
    if (v < 0.2) {
      wall.panel([a, foot, b, y1], -deep, picture('shopCurtain'), 0xffffff, 0.8);
      return;
    }
    const room = CODE.room(Math.floor(hash(house, 11) * ROOMS + (k % 3 === 2 ? 1 : 0)) % ROOMS);
    const [ru, rh] = [(b - a) / 3.4, (y1 - foot) / 3.4];
    const r0 = hash(house, k) * 0.4;
    wall.panel([a, foot, b, y1], -deep, room, 0xffffff, 1, [r0, 0.72 - rh, r0 + ru, 0.72]);
    // Frame, a mullion, a light over the transom.
    const o = { back: -deep, code: CODE.paint };
    const d = -deep + 0.06;
    wall.block([a, foot, b, foot + bar], d, frame, o);
    wall.block([a, y1 - bar, b, y1], d, frame, o);
    wall.block([a, foot, a + bar, y1], d, frame, o);
    wall.block([b - bar, foot, b, y1], d, frame, o);
    const t = y1 - (y1 - foot) * 0.24;
    wall.block([a, t - 0.03, b, t + 0.03], d, frame, o);
    if (hash(house, 13) < 0.6) wall.block([u - 0.03, foot, u + 0.03, y1], d, frame, o);
    wall.block([a - 0.04, foot - 0.06, b + 0.04, foot], 0.05, 0xa7a297, {
      code: CODE.material('concrete'),
    });
  });
  wall.panel([at, 0, w.length, h], 0);
  // Plinth between the doors, and the moulding under the first floor.
  at = 0;
  kinds.forEach((kind, k) => {
    if (kind !== 'door') return;
    const u = (k + 0.5) * bw;
    wall.block([at, 0, u - wide(k) / 2, 0.36], 0.04, 0x8f887c, { code: CODE.material('concrete') });
    at = u + wide(k) / 2;
  });
  wall.block([at, 0, w.length, 0.36], 0.04, 0x8f887c, { code: CODE.material('concrete') });
  wall.block([0, h - 0.2, w.length, h - 0.06], 0.12, stone, { ends: false });
  wall.block([0, h - 0.06, w.length, h + 0.02], 0.2, stone, { ends: false });
}

/** The bands over the shops of a pavilion, one colour for each shop. */
const BANDS = [0xc0392f, 0x3a6db0, 0x3f8a5c, 0xe9e7e0, 0x767d84, 0xdf9a3a, 0x8f5a83];
/** From the pavement to the signs, to the roof over them, and to where that ends (m). */
const PAVILION = { sign: 2.98, roof: 3.98, wall: 4.12 };

/** The shops of a row: from which bay to which, `bw` metres each; as many as boards (./boards). */
function row(length: number, house: number) {
  const shops = Math.max(1, Math.floor(length / 6.2));
  const each = Math.max(1, Math.round(length / shops / 3.3));
  return {
    bw: length / shops / each,
    list: Array.from({ length: shops }, (_, i) => ({
      from: i * each,
      to: (i + 1) * each,
      // (Never one colour twice side by side.)
      band: BANDS[(Math.floor(house * 7) + i * (1 + (Math.floor(house * 71) % 6))) % BANDS.length],
    })),
  };
}

/**
 * The ground floor of a pavilion: shop after shop behind glass in aluminium, each under a band in
 * its own colour, a flat roof over the pavement, and panels above it.
 */
export function pavilion(w: Wall, height: number, house: number): void {
  const { sign, roof } = PAVILION;
  const { bw, list } = row(w.length, house);
  const metal = pick([0x30343a, 0xc9cdcf, 0x4a4f55, 0x5a3a2a], house * 53);
  const paintwork = { code: CODE.paint };
  const post = Math.min(0.32, bw * 0.12);
  const deep = 0.3;
  list.forEach(({ from: first, to: last, band }, shop) => {
    const [from, to] = [first * bw, last * bw];
    w.panel([from, sign, to, roof], 0.04, CODE.material('plaster'), band, 0.9);
    w.block([from, sign - 0.07, to, sign], 0.09, metal, paintwork);
    const door = first + Math.floor(hash(house, shop, 8) * (last - first));
    const room = Math.floor(hash(house, shop, 11) * ROOMS);
    for (let k = first; k < last; k++) {
      const [a, b] = [k * bw + post / 2, (k + 1) * bw - post / 2];
      w.block([a - post, 0, a, sign], 0.02, w.hex, {
        back: -deep,
        code: CODE.material('concrete'),
      });
      const foot = k === door ? 0.05 : 0.38;
      if (k !== door) w.panel([a, 0, b, foot], 0, CODE.material('concrete'), 0x8d8a84);
      const [ru, rh] = [(b - a) / 3.6, (sign - foot) / 3.6];
      const r0 = hash(house, k) * 0.35;
      w.panel([a, foot, b, sign], -deep, CODE.room(room), 0xffffff, 1, [
        r0,
        0.75 - rh,
        r0 + ru,
        0.75,
      ]);
      w.block([a, foot - 0.04, b, foot], 0.06, metal, { ...paintwork, back: -deep });
      const o = { ...paintwork, back: -deep };
      const d = -deep + 0.07;
      w.block([a, 2.36, b, 2.42], d, metal, o);
      const mullions = k === door ? [0, 0.28, 0.5, 0.72, 1] : [0, 0.5, 1];
      for (const f of mullions) {
        const u = a + (b - a - 0.06) * f;
        w.block([u, foot, u + 0.06, f > 0 && f < 1 ? 2.36 : sign], d, metal, o);
      }
      if (k !== door) continue;
      const u = a + (b - a) * 0.5;
      for (const sd of [-1, 1])
        w.block([u + sd * 0.16 - 0.015, 0.8, u + sd * 0.16 + 0.015, 1.5], d + 0.05, 0xd8dadb, {
          ...paintwork,
          back: d + 0.02,
        });
    }
  });
  w.block([w.length - post / 2, 0, w.length, sign], 0.02, w.hex, {
    back: -deep,
    code: CODE.material('concrete'),
  });
  w.block([0, roof, w.length, PAVILION.wall], 0.95, 0xd5d6d3, { code: CODE.paint });
  // Panels, with open joints between them.
  const top = height - 0.24;
  const m = Math.max(1, Math.round(w.length / 1.75));
  w.panel([0, PAVILION.wall, w.length, top], -0.03, CODE.paint, 0x4b4d4e, 0.8);
  for (let k = 0; k < m; k++)
    w.panel(
      [(k / m) * w.length + 0.012, PAVILION.wall, ((k + 1) / m) * w.length - 0.012, top],
      0,
      CODE.paint,
      w.hex,
    );
  w.block([0, top, w.length, height], 0.07, metal, paintwork);
}

/** The same from far away, where the shader draws the wall. */
export function pavilionFar(w: Wall, house: number): void {
  const { bw, list } = row(w.length, house);
  for (const { from, to, band } of list)
    w.panel(
      [from * bw, PAVILION.sign, to * bw, PAVILION.roof],
      0.06,
      CODE.material('plaster'),
      band,
      0.9,
    );
  w.block([0, PAVILION.roof, w.length, PAVILION.wall], 0.95, 0xd5d6d3, { code: CODE.paint });
}
