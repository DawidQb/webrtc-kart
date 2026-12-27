import type { Building } from '../real-town/map';
import type { FlatsWall } from '../real-town/masonry';
import { BANDS, CODE, KITES } from './materials';
import { WINDOWS, type WindowName } from './names';
import { hash, pierced, Wall, type Opening, type Put, type Rect } from './relief';

/**
 * Blocks of flats of large concrete panels, as they stand on Słoneczne Wzgórze since they were
 * insulated: every staircase in a pastel of its own, pairs of loggias with pale parapets beside
 * pairs of windows on the sunny side, staircases with their doors on the other, a coloured band
 * under the roof and lift houses on it.
 *
 * The colours of the blocks by the lap are those in three photographs of the estate's skyline
 * (Wikimedia Commons, by "ceresina", 2010 and 2011), matched to the map from where they were taken.
 * Those round the bend by the school are after photographs of the street itself, taken in 2009
 * (inwestycje.kielce.pl); the places they were taken from could be worked out to a few metres.
 * So are the students' hostels of the Politechnika, after a panorama by "Awoobis" (2023).
 */

const APRICOT = 0xf3d3b3;
const ORANGE = 0xefc08f;
const GREEN = 0xd2e3b8;
const MINT = 0xc6e5d5;
const YELLOW = 0xf6e9b3;
const CREAM = 0xf8f1dc;
const CORAL = 0xeba48f;
const SKY = 0xbdd7ea;
const WHITE = 0xf4f2ed;
const LIME = 0xdfe8ae;
const STRAW = 0xefe5c2;
const ROSE = 0xe9b9b0;
const { flame: FLAME, butter: BUTTER, sand: SAND, jade: JADE } = BANDS;
const LEAF = 0xd8eaa0;
const HONEY = 0xf2d2a4;
const PEACH: Scheme = { sections: [0xeed3bb], gable: 0xeed3bb };

interface Scheme {
  /** Of each staircase, from west to east (or north to south). */
  sections: number[];
  /** Another colour for the lowest storeys, and how many. */
  foot?: [hex: number, floors: number];
  /** The top storey. */
  hat?: number;
  /** The end walls. */
  gable?: number;
  /** Strips down the pairs of windows. */
  strips?: number;
  /** This colour comes down over the others like a stair, from one end. */
  over?: number;
  /** From the top down, how many storeys down each colour goes. */
  bands?: [hex: number, down: number][];
  /** On the side of the stairs, a kite and points between these bands, which the shader draws. */
  kites?: boolean;
  /** The strips of the stairs on the other side, that end in an arch. */
  stairs?: number;
  /** End walls in one colour, without a strip. */
  blank?: boolean;
  /** Loggias at the sunny corner of the end walls as well. */
  corner?: boolean;
  /** A students' hostel: rows of windows on both sides, and a glazed staircase that stands out. */
  hostel?: boolean;
}

const GARDEN: Scheme = {
  sections: [APRICOT, GREEN, MINT, YELLOW],
  foot: [ORANGE, 3],
  hat: APRICOT,
  gable: CREAM,
};
const CORALS: Scheme = { sections: [YELLOW, CREAM], over: 0xe79a78, gable: YELLOW };
const PALE: Scheme = { sections: [WHITE], strips: APRICOT, gable: WHITE };
const SKIES: Scheme = { sections: [WHITE, SKY], foot: [SKY, 2], hat: SKY, gable: WHITE };
const LIMES: Scheme = { sections: [YELLOW, CREAM], hat: LIME, gable: LIME };
const SUNNY: Scheme = { sections: [CREAM, YELLOW], foot: [YELLOW, 1], gable: CREAM };

/** Blocks known from the photographs: a point inside each, and how it is painted. */
export const KNOWN: [x: number, z: number, s: Scheme][] = [
  [1683, -1625, { ...GARDEN, sections: [APRICOT, GREEN] }],
  [1709, -1621, { ...GARDEN, sections: [MINT, YELLOW, YELLOW, APRICOT] }],
  [1727, -1606, { sections: [MINT], foot: [GREEN, 5], gable: MINT }],
  [1750, -1593, { sections: [CREAM, MINT], foot: [YELLOW, 3], gable: CREAM }],
  [
    1585,
    -1661,
    {
      sections: [BUTTER],
      bands: [
        [FLAME, 3.2],
        [BUTTER, 6.4],
        [SAND, 9.5],
        [JADE, 99],
      ],
      kites: true,
    },
  ],
  [1606, -1631, { sections: [BUTTER], hat: FLAME, foot: [JADE, 1], stairs: SAND, gable: BUTTER }],
  [1556, -1660, CORALS],
  [1533, -1668, { ...CORALS, gable: CORAL }],
  [1409, -1759, PALE],
  [1434, -1774, SUNNY],
  [1490, -1826, { sections: [0xe0d6cd], stairs: 0xb8613f, gable: 0xf8f7f1 }],
  [1465, -1811, { sections: [0xf3d3ab], gable: 0xf3d3ab }],
  [1369, -1838, { sections: [0xdcc9b6, 0xb79a86], gable: 0xd3bba9, blank: true }],
  [1711, -1831, { sections: [LEAF], gable: LEAF, corner: true }],
  [1751.5, -1818, { sections: [HONEY, YELLOW], hat: 0xf0ecb0, gable: HONEY, corner: true }],
  [1308, -1745, PALE],
  [1333, -1788, PALE],
  [1355, -1817, PALE],
  [1752, -2058, { sections: [STRAW], strips: ROSE, gable: STRAW }],
  [1814, -1796, { sections: [YELLOW, MINT, YELLOW], hat: APRICOT, gable: CREAM }],
  [1791, -1745, { sections: [APRICOT, YELLOW, APRICOT], gable: APRICOT }],
  // (Across the lawns from the hostels.)
  [938, -262, PEACH],
  [918, -206, PEACH],
  [1247, -2296, SKIES],
  [1313, -2345, SKIES],
  [1380, -2414, SKIES],
];
/** Heights of blocks that the map lacks, from photographs and the numbers of their flats. */
const STOREYS: [x: number, z: number, floors: number][] = [
  [1659, -1598, 8],
  [1462, -1896, 8],
  [1516, -1916, 10],
  [1723, -1744, 8],
  [1584, -1537, 4],
  [1561, -1565, 3],
];
/** Krzyżanowskiej 2 is one outline on the map, but its end is lower than the rest. */
const STEPPED: [x: number, z: number] = [1742, -1823];

/** The block as high as it is, or its parts. */
export function storeysOf(b: Building): Building[] {
  const [x, z] = middle(b.ring);
  const near = (p: readonly number[]) => Math.hypot(p[0] - x, p[1] - z) < 4;
  if (near(STEPPED) && b.ring.length === 24) {
    const part = (floors: number, at: number[]): Building => ({
      ...b,
      floors,
      ring: Float32Array.from(at.flatMap((i) => [b.ring[i * 2], b.ring[i * 2 + 1]])),
    });
    return [part(9, [0, 9, 10, 11]), part(11, [1, 2, 3, 4, 5, 6, 7, 8])];
  }
  return [{ ...b, floors: STOREYS.find(near)?.[2] ?? b.floors }];
}
const USUAL = [GARDEN, LIMES, SUNNY, CORALS, SKIES, { ...GARDEN, foot: undefined }, PALE];

/** The hostels of the Politechnika: a point inside each, and its colour. */
export const HOSTELS: [x: number, z: number, hex: number][] = [
  [1027, -738, 0xdf949b],
  [969, -702, 0xeae0b2],
  [926, -729, 0xe3998f],
  [927, -661, 0xefe2b8],
  [872.5, -760, 0xefbf95],
  [816, -792, 0xf0e4bc],
];
/** Which of them it is, or belongs to, by the middle of its outline. */
export const hostel = ([x, z]: [number, number]) =>
  HOSTELS.find(([a, b]) => Math.hypot(a - x, b - z) < 12);

/** The middle of an outline's corners. */
export const middle = (ring: ArrayLike<number>): [number, number] => {
  let [x, z] = [0, 0];
  for (let i = 0; i < ring.length; i += 2) {
    x += (ring[i] * 2) / ring.length;
    z += (ring[i + 1] * 2) / ring.length;
  }
  return [x, z];
};

/** Is it on the estate, or on another one? */
const onEstate = (x: number, z: number) => x > 1180 && z < -1480;

/** Width of a room behind the wall (m). */
const ROOM = 3.05;
/** What follows what along a wall, as the shader draws it as well: l = loggia, s = stairs. */
const SUN = 'llww';
const BACK = 'wwsw';

export interface Block {
  scheme: Scheme;
  /** Along the block, and its ends on that line. */
  u: [number, number];
  a: number;
  b: number;
  /** The way its loggias look. */
  sun: [number, number];
  /** Length of one staircase's part. */
  part: number;
  look: number;
}

/** How a block lies, and how it is painted; `hex` is what the map would give it. */
export function plan(w: FlatsWall): Block {
  const { ring } = w;
  let u: [number, number] = [Math.cos(w.angle), Math.sin(w.angle)];
  const span = ([x, z]: [number, number]) => {
    const v = ring.map(([p, q]) => p * x + q * z);
    return [Math.min(...v), Math.max(...v)];
  };
  const across = span([-u[1], u[0]]);
  if (across[1] - across[0] > span(u)[1] - span(u)[0]) u = [-u[1], u[0]];
  // From west to east, or from north to south.
  if (Math.abs(u[0]) > 0.5 ? u[0] < 0 : u[1] < 0) u = [-u[0], -u[1]];
  const [a, b] = span(u);
  const [cx, cz] = [0, 1].map((k) => ring.reduce((s, p) => s + p[k], 0) / ring.length);
  const known = KNOWN.find(([x, z]) => Math.hypot(x - cx, z - cz) < 9);
  const look = hash(Math.round(cx), Math.round(cz));
  const students = hostel([cx, cz]);
  const scheme: Scheme = known
    ? known[2]
    : students
      ? { sections: [students[2]], hostel: true }
      : onEstate(cx, cz)
        ? USUAL[Math.floor(look * USUAL.length)]
        : { sections: [w.hex, blend(w.hex, WHITE, 0.55)], gable: w.hex };
  // Loggias look south, or west where a block stands the other way.
  const side: [number, number] = [-u[1], u[0]];
  const right = Math.abs(side[1]) > 0.45 ? side[1] > 0 : side[0] < 0;
  return {
    scheme,
    u,
    a,
    b,
    sun: right ? side : [-side[0], -side[1]],
    part: (b - a) / Math.max(1, Math.round((b - a) / (ROOM * 4))),
    look,
  };
}

const blend = (a: number, b: number, t: number) =>
  [16, 8, 0].reduce(
    (h, s) => h | (Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t) << s),
    0,
  );

/** The foot of the wall below a room, and the way out from there. */
export interface Yard {
  kind: string;
  x: number;
  z: number;
  nx: number;
  nz: number;
}

/** One wall of a block: `near` takes it in relief, `far` as the shader draws it. */
export function flatsWall(
  w: FlatsWall,
  p: Block,
  puts: (x: number, z: number, nx: number, nz: number) => { near: Put | null; far: Put },
  yard: (y: Yard) => void,
): void {
  const { from, to, base, floor, floors, top } = w;
  const L = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const [ex, ez] = [(to[0] - from[0]) / L, (to[1] - from[1]) / L];
  // (Seen from outside, from left to right.)
  const [nx, nz] = [-ez, ex];
  const face = nx * p.sun[0] + nz * p.sun[1];
  const gable = Math.abs(face) < 0.7;
  const sunny = face > 0;
  const cols = Math.max(1, Math.round(L / ROOM));
  const cw = L / cols;
  const along = (c: number) =>
    (from[0] + ex * (c + 0.5) * cw) * p.u[0] + (from[1] + ez * (c + 0.5) * cw) * p.u[1] - p.a;
  const { scheme } = p;
  if (scheme.hostel && L < 8)
    return staircase(w, puts((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, nx, nz));
  const pattern = sunny ? SUN : BACK;
  const start = ((Math.round(along(0) / ROOM) % 4) + 4) % 4;
  const kind = (c: number): string => {
    if (L < 2.3) return 'b';
    if (gable && scheme.corner) {
      // (The wall runs from left to right: towards the sun, or away from it?)
      const last = ex * p.sun[0] + ez * p.sun[1] > 0 ? cols - 1 : 0;
      return c === last ? 'l' : 'b';
    }
    if (gable) return floors > 6 && cols > 2 && c === cols >> 1 ? 'w' : 'b';
    return scheme.hostel ? 'r' : pattern[(start + c) % 4];
  };
  const hue = (c: number, f: number): number => {
    if (scheme.bands) {
      if (scheme.kites && !gable && !sunny) return KITES;
      return scheme.bands.find(([, down]) => floors - f - 0.5 < down)![0];
    }
    if (scheme.stairs !== undefined && !gable && !sunny && kind(c) === 's' && f < floors - 1)
      return scheme.stairs;
    if (gable && scheme.corner) return scheme.gable!;
    if (gable && scheme.over === undefined) {
      // (End walls often have a strip of another colour down their middle.)
      const strip = !scheme.blank && cols > 2 && c === cols >> 1 && p.look < 0.6;
      return strip ? (scheme.hat ?? scheme.sections[0]) : (scheme.gable ?? scheme.sections[0]);
    }
    const s = along(c);
    if (scheme.over !== undefined) {
      const down = (s / Math.max(1, p.b - p.a)) * floors * 0.8;
      if (f >= floors - 1 - down * (p.look > 0.5 ? 1 : 0.6)) return scheme.over;
    }
    if (scheme.hat !== undefined && f === floors - 1) return scheme.hat;
    const k = Math.min(scheme.sections.length * 40, Math.max(0, Math.floor(s / p.part)));
    if (scheme.foot && f < scheme.foot[1] && k % 2 === 0) return scheme.foot[0];
    if (scheme.strips !== undefined && kind(c) === 'w') return scheme.strips;
    if (!sunny && kind(c) === 's')
      return blend(scheme.sections[k % scheme.sections.length], WHITE, 0.6);
    return scheme.sections[k % scheme.sections.length];
  };

  // Neighbouring rooms of one kind of paint go together.
  const same = (a: number, b: number) => {
    for (let f = 0; f < floors; f++) if (hue(a, f) !== hue(b, f)) return false;
    return true;
  };
  for (let c0 = 0, c1; c0 < cols; c0 = c1) {
    for (c1 = c0 + 1; c1 < cols && same(c0, c1);) c1++;
    const [l, r] = [c0 * cw, c1 * cw];
    const at = (d: number): [number, number] => [from[0] + ex * d, from[1] + ez * d];
    const [p0, p1] = [at(l), at(r)];
    const { near, far } = puts((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, nx, nz);
    const kinds = Array.from({ length: c1 - c0 }, (_, k) => kind(c0 + k));
    if (near && L > 2.3)
      kinds.forEach((k, i) => {
        const [x, z] = at((c0 + i + 0.5) * cw);
        yard({ kind: k, x, z, nx, nz });
      });
    for (let f0 = 0, f1; f0 < floors; f0 = f1) {
      const hex = hue(c0, f0);
      for (f1 = f0 + 1; f1 < floors && hue(c0, f1) === hex;) f1++;
      // (The attic belongs to the top storey.)
      const attic = f1 === floors ? top - base - floors * floor : 0;
      const foot: [number, number, number] = [p0[0], base + f0 * floor, p0[1]];
      const h = (f1 - f0) * floor;
      const drawn = new Wall(far, foot, p1, h + attic, hex);
      distant(drawn, kinds, sunny, start + c0, h);
      if (scheme.stairs !== undefined && !gable && !sunny && f1 === floors)
        kinds.forEach((k, i) => {
          if (k !== 's') return;
          for (const put of near ? [near, far] : [far])
            arched(new Wall(put, foot, p1, h, scheme.stairs!), [i * cw, (i + 1) * cw], h - floor);
        });
      if (!near) continue;
      const wall = new Wall(near, foot, p1, h + attic, hex);
      rooms(wall, kinds, [f0, f1], floor, hash(p.look * 50, l, nx), scheme);
      if (attic) roofline(wall, h, hex);
    }
  }
}

/** The round end of a painted strip, over the storeys below `y`. */
function arched(w: Wall, [a, b]: [number, number], y: number): void {
  const N = 12;
  const p = Array.from({ length: N + 1 }, (_, k) => {
    const t = (k / N) * Math.PI;
    return w.at((a + b) / 2 + (Math.cos(t) * (b - a)) / 2, y - 0.01 + Math.sin(t) * 1.25, 0.012);
  });
  w.put(
    p,
    p.map(() => [0, 0]),
    RENDER,
    w.hex,
  );
}

/** Far off, the shader draws the windows. */
function distant(w: Wall, kinds: string[], sunny: boolean, first: number, h: number): void {
  const cw = w.length / kinds.length;
  const code = sunny ? CODE.flatsSun : CODE.flatsBack;
  const floors = h / FLOOR;
  w.panel([0, h, w.length, w.height], 0, RENDER);
  if (kinds.every((k) => 'lws'.includes(k)))
    return w.panel([0, 0, w.length, h], 0, code, w.hex, 1, [
      first,
      floors,
      first + kinds.length,
      0,
    ]);
  kinds.forEach((k, i) => {
    const r: [number, number, number, number] = [i * cw, 0, (i + 1) * cw, h];
    if (k === 'b') w.panel(r, 0, RENDER);
    else if (k === 'l') w.panel(r, 0, CODE.flatsSun, w.hex, 1, [0, floors, 1, 0]);
    else w.panel(r, 0, CODE.flatsSun, w.hex, 1, [2, floors, 3, 0]);
  });
  if (kinds[0] === 'r') for (let y = 0; y < h - 0.1; y += FLOOR) sill(w, [0.2, w.length - 0.2], y);
}
const FLOOR = 2.8;

/** The pale slabs under a hostel's windows. */
const sill = (w: Wall, [a, b]: [number, number], y: number) =>
  w.panel([a, y + 0.22, b, y + 0.84], 0.05, RENDER, 0xdcd8d2);

/** The glazed staircase of a hostel, with the way in. */
function staircase(
  { from, to, base, top }: FlatsWall,
  { near, far }: { near: Put | null; far: Put },
): void {
  const h = top - base;
  for (const put of near ? [far, near] : [far]) {
    const w = new Wall(put, [from[0], base, from[1]], to, h, 0x353c42);
    const l = w.length;
    w.panel([0, 0, l, h - 0.5], 0, CODE.glazing, w.hex, 1, [0, h / 4.4, l / 6, 0]);
    w.block([0, h - 0.5, l, h], 0.06, 0x8b9093, { code: CODE.paint });
    if (put !== near) continue;
    for (let y = FLOOR; y < h - 1; y += FLOOR)
      w.block([0, y - 0.09, l, y + 0.09], 0.05, 0x5d656a, { code: CODE.paint });
    if (l > 5) {
      w.panel([l / 2 - 0.9, 0.02, l / 2 + 0.9, 2.3], 0.03, picture('glassDoor'), 0xffffff, 0.8);
      entrance(w, l / 2, 0);
    }
  }
}
const RENDER = CODE.render;

const pick = <T>(list: readonly T[], n: number): T => list[Math.floor(n * 997) % list.length];
const picture = (n: WindowName) => CODE.window(WINDOWS.indexOf(n));
const CURTAINS = ['lace', 'blind', 'plants', 'lace'] as const;
/** Some windows are the shader's: new ones in white frames, with little to see behind them. */
const plainPane = (w: Wall, r: Rect, out: number, luck: number) => {
  const n = Math.floor(luck * 40);
  w.panel(r, out, CODE.flatsSun, w.hex, 0.8, [2.254, n + 0.8, 2.746, n + 0.307]);
};
const isPlain = (luck: number) => (luck * 31) % 1 < 0.45;
const FRAME = 0xeeedea;
/** One casement of such a window without its frame. */
const PANE: Rect = [2.29, 0.76, 2.47, 0.35];
/** How deep a loggia goes. */
const DEEP = 1.15;

/** The rooms behind a stretch of wall, floor by floor. */
function rooms(
  w: Wall,
  kinds: string[],
  [f0, f1]: [number, number],
  fh: number,
  seed: number,
  scheme: Scheme,
): void {
  const cw = w.length / kinds.length;
  const parapet = scheme.strips ?? (seed < 0.75 ? WHITE : blend(w.hex, WHITE, 0.5));
  for (let f = f0; f < f1; f++) {
    const y = (f - f0) * fh;
    const holes: Opening[] = [];
    let door: number | null = null;
    // Between the loggias the wall runs through.
    let from = 0;
    const stretch = (to: number) => {
      if (to - from > 0.01) {
        const part = new Wall(w.put, at3(w, from, y), at2(w, to), fh, w.hex);
        pierced(
          part,
          0,
          fh,
          holes.splice(0).map((h) => ({ ...h, u: h.u - from })),
          RENDER,
        );
      }
    };
    kinds.forEach((k, i) => {
      const u = (i + 0.5) * cw;
      const luck = hash(seed * 60, i, f * 3);
      if (k === 'w') {
        holes.push({
          u,
          w: 1.5,
          y0: 0.86,
          y1: 2.24,
          deep: 0.17,
          window: pick(CURTAINS, luck),
        });
        if (isPlain(luck)) plainPane(w, [u - 0.75, y + 0.86, u + 0.75, y + 2.24], -0.165, luck);
      } else if (k === 'r') {
        // Students look out of wide windows, over a pale slab.
        const [a, b] = [u - cw / 2 + 0.28, u + cw / 2 - 0.28];
        holes.push({ u, w: b - a, y0: 0.9, y1: 2.28, deep: 0.17, window: pick(CURTAINS, luck) });
        if (isPlain(luck)) plainPane(w, [a, y + 0.9, b, y + 2.28], -0.165, luck);
        sill(w, [a, b], y);
      } else if (k === 's') {
        if (f === 0) {
          door = u;
          holes.push({ u, w: 1.5, y0: 0.02, y1: 2.2, deep: 0.3, window: 'glassDoor' });
        } else {
          holes.push({ u, w: 1.3, y0: 1.35, y1: 2.3, deep: 0.17, window: 'dark2' });
          const pane: Rect = [u - 0.65, y + 1.35, u + 0.65, y + 2.3];
          w.panel(pane, -0.165, CODE.flatsBack, w.hex, 0.8, [2.29, f + 0.82, 2.71, f + 0.48]);
        }
      } else if (k === 'l') {
        const [a, b] = [u - cw / 2 + 0.09, u + cw / 2 - 0.09];
        stretch(a);
        loggia(w, [a, b], y, fh, luck, parapet);
        from = b;
      }
    });
    const sills = holes.filter((h) => h.window !== 'glassDoor');
    stretch(w.length);
    for (const h of sills)
      w.block(
        [h.u - h.w / 2 - 0.05, y + h.y0 - 0.05, h.u + h.w / 2 + 0.05, y + h.y0],
        0.06,
        0xd9d8d3,
        {
          code: CODE.paint,
        },
      );
    if (door !== null) entrance(w, door, y);
  }
}

const at3 = (w: Wall, u: number, y: number) => w.at(u, y, 0) as [number, number, number];
const at2 = (w: Wall, u: number): [number, number] => {
  const p = w.at(u, 0, 0);
  return [p[0], p[2]];
};

/** A loggia between a and b: its back wall with a door and a window, its parapet. */
function loggia(
  w: Wall,
  [a, b]: [number, number],
  y: number,
  fh: number,
  luck: number,
  parapet: number,
): void {
  const y1 = y + fh - 0.2;
  const plaster = RENDER;
  w.panel([a, y1, b, y + fh], 0, RENDER);
  if (luck > 0.84) {
    // Somebody had it glazed.
    const n = 3;
    for (let k = 0; k < n; k++) {
      const [u0, u1] = [a + ((b - a) * k) / n, a + ((b - a) * (k + 1)) / n];
      w.panel([u0 + 0.04, y + 1.04, u1 - 0.04, y1 - 0.05], -0.1, CODE.flatsSun, w.hex, 0.8, PANE);
      w.block([u0 - 0.03, y + 1, u0 + 0.04, y1], -0.03, FRAME, { back: -0.1, code: CODE.paint });
    }
    w.block([a, y1 - 0.06, b, y1], -0.03, FRAME, { back: -0.12, code: CODE.paint });
  } else {
    w.reveal([a, y, b, y1], DEEP, blend(w.hex, WHITE, 0.35));
    w.panel([a, y, b, y1], -DEEP, plaster, blend(w.hex, WHITE, 0.35), 0.55);
    const [m, back] = [luck * 7 - Math.floor(luck * 7) < 0.5, -DEEP + 0.03];
    const d0 = m ? a + 0.16 : b - 1.0;
    const v0 = m ? a + 1.12 : a + 0.16;
    w.panel([d0, y + 0.06, d0 + 0.84, y + 2.2], back, picture('balcony'), 0xffffff, 0.55);
    w.panel(
      [v0, y + 0.86, v0 + (b - a - 1.28), y + 2.2],
      back,
      picture(pick(CURTAINS, luck)),
      0xffffff,
      0.55,
    );
  }
  w.block([a - 0.06, y - 0.1, b + 0.06, y + 1.02], 0.05, parapet, { back: -0.06, code: plaster });
  w.block([a - 0.08, y + 1.02, b + 0.08, y + 1.07], 0.08, 0xc9c8c3, {
    back: -0.09,
    code: CODE.paint,
  });
  if (luck < 0.09) dish(w, a + 0.5 + luck * 18, y + 1.35);
}

/** A satellite dish on the parapet, looking up to the south. */
function dish(w: Wall, u: number, y: number): void {
  const N = 10;
  const p = Array.from({ length: N }, (_, k) => {
    const t = (k / N) * Math.PI * 2;
    return w.at(u + Math.cos(t) * 0.36, y + Math.sin(t) * 0.36, 0.34 - Math.sin(t) * 0.16);
  });
  w.put(
    p,
    p.map(() => [0, 0]),
    CODE.paint,
    0xd4d5d4,
  );
  w.block([u - 0.025, y - 0.4, u + 0.025, y], 0.3, 0x8a8c8e, { back: 0.05, code: CODE.paint });
}

/** The way in: a canopy on two posts, steps, the panel with the bells. */
function entrance(w: Wall, u: number, y: number): void {
  const grey = 0xbab7ae;
  w.block([u - 1.5, y + 2.42, u + 1.5, y + 2.6], 1.5, 0xd8d5cc, { code: CODE.material('worn') });
  w.block([u - 1.52, y + 2.6, u + 1.52, y + 2.66], 1.53, 0x6d7276, { code: CODE.paint });
  for (const s of [-1.4, 1.4])
    w.block([u + s - 0.05, y - 0.3, u + s + 0.05, y + 2.42], 1.42, 0x7c8286, {
      back: 1.32,
      code: CODE.paint,
    });
  w.block([u - 1.6, y - 0.7, u + 1.6, y], 1.6, grey, { code: CODE.material('concrete') });
  w.block([u - 1.6, y - 0.9, u + 1.6, y - 0.16], 1.95, grey, { code: CODE.material('concrete') });
  w.panel([u + 0.86, y + 1.2, u + 1.06, y + 1.6], 0.03, CODE.paint, 0x9ea3a6);
}

/** Vents of the attic, and the sheet that covers the wall's top. */
function roofline(w: Wall, h: number, hex: number): void {
  w.panel([0, h, w.length, w.height], 0, RENDER, hex);
  const n = Math.max(1, Math.round(w.length / 3));
  for (let k = 0; k < n; k++) {
    const u = ((k + 0.5) / n) * w.length;
    w.panel([u - 0.14, h + 0.28, u + 0.14, h + 0.44], 0.006, CODE.paint, 0x3c3d3d, 0.5);
  }
  w.block([0, w.height - 0.02, w.length, w.height + 0.08], 0.09, 0x85898b, { code: CODE.paint });
}

/** On the roof: lift houses on high blocks, chimneys on low ones. */
export function roofHouses(
  w: FlatsWall,
  p: Block,
  inside: (x: number, z: number) => boolean,
  box: (
    x: number,
    y: number,
    z: number,
    size: [number, number, number],
    a: number,
    hex: number,
  ) => void,
): void {
  const mid = w.ring.reduce((s, [x, z]) => s + x * p.sun[0] + z * p.sun[1], 0) / w.ring.length;
  const a = Math.atan2(p.u[1], p.u[0]);
  const parts = Math.max(1, Math.round((p.b - p.a) / p.part));
  const high = w.floors > 6;
  // (A hostel's staircase is a part of its own on the map.)
  if (p.scheme.hostel && p.b - p.a < 8) return;
  for (let k = 0; k < parts; k++) {
    const s = p.a + (k + 0.5) * p.part;
    const at = (d: number, e: number): [number, number] => [
      p.u[0] * (s + d) + p.sun[0] * (mid + e),
      p.u[1] * (s + d) + p.sun[1] * (mid + e),
    ];
    const put = (d: number, e: number, size: [number, number, number], hex: number, up = 0) => {
      const [x, z] = at(d, e);
      if (inside(x, z)) box(x, w.top + 0.1 + up, z, size, a, hex);
    };
    if (high && k % 2 === 0) {
      const hex = p.scheme.hostel
        ? 0xa9b0b3
        : (p.scheme.over ?? p.scheme.hat ?? p.scheme.sections[0]);
      put(0, -1.5, [5.4, 2.9, 4.2], hex);
      put(0, -1.5, [5.7, 0.14, 4.5], 0x8b8f91, 2.9);
      put(1.5, -1.2, [0.07, 3.4, 0.07], 0x777b7e, 3);
    }
    for (const d of [-3.6, 3.4]) put(d, 1.2, [1.7, 1.25, 0.7], 0xcfc9bd);
  }
}
