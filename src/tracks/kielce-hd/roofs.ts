import { MAP } from '../kielce-real/data';
import { ROTUNDA } from '../kielce-real/landmarks';
import type { HouseRoof } from '../real-town/masonry';
import { contains, type Wing } from '../real-town/roof';
import type { HdMasonry } from './masonry';
import { CODE } from './materials';
import { Piece, Sloping, type P2, type P3 } from './pieces';
import { hash, type Put } from './relief';

/**
 * What stands on the roofs: stacks of chimneys, aerials and dishes, windows in the slopes, and on
 * flat ones hatches, vents and the units of the air conditioning; on the malls whole rows of them
 * between the skylights. There are no pictures from above to go by: it is what such roofs in
 * Poland have on them.
 */

const [BRICK, PALE, SLAB] = [0x9a5a44, 0xd2cabb, 0x8c8880];
const [ZINC, WHITE, DARK] = [0xa9b0b3, 0xe3e5e4, 0x33383b];
/** Houses further than this from the lap have but a plain chimney (m). */
const NEAR = 105;

const brickwork = CODE.material('brick');
const plaster = CODE.material('worn');

/** A wing's own frame: along its ridge and across it, and how high its roof is where. */
function frame({ corners: [a, b, c, d], half }: Wing, top: number, pitch: number) {
  const e0: P2 = [(a[0] + d[0]) / 2, (a[1] + d[1]) / 2];
  const e1: P2 = [(b[0] + c[0]) / 2, (b[1] + c[1]) / 2];
  const long = Math.hypot(e1[0] - e0[0], e1[1] - e0[1]) || 1;
  const [ux, uz] = [(e1[0] - e0[0]) / long, (e1[1] - e0[1]) / long];
  const [mx, mz] = [(e0[0] + e1[0]) / 2, (e0[1] + e1[1]) / 2];
  const height = (x: number, z: number) => {
    const [dx, dz] = [x - mx, z - mz];
    const [u, v] = [dx * ux + dz * uz, dz * ux - dx * uz];
    if (Math.abs(u) > long / 2 || Math.abs(v) > half) return -Infinity;
    return top + 0.03 + pitch * (half - Math.abs(v));
  };
  const at = (u: number, v: number): P2 => [mx + u * ux - v * uz, mz + u * uz + v * ux];
  return { hu: long / 2, hv: half, along: [ux, uz] as P2, height, at };
}

type Puts = readonly (readonly [Put, boolean])[];
const both = (m: HdMasonry, x: number, z: number): Puts => {
  const { near, far } = m.aloft(x, z);
  return [
    [near, true],
    [far, false],
  ];
};

export function buildRoofs(m: HdMasonry): void {
  for (const r of m.roofs) {
    if (r.b.type === 'church' || r.b.type === 'shed' || r.b.castle) continue;
    if (r.plan.kind === 'flat') flatRoof(m, r);
    else slopes(m, r);
  }
}

// --- houses with ridges --------------------------------------------------------------------------

function slopes(m: HdMasonry, { b, ring, plan, top, pitch }: HouseRoof): void {
  const luck = (...i: number[]) => hash(ring[0][0], ring[0][1], ...i);
  const near = b.dist < NEAR;
  const town = b.type === 'tenement';
  const hue = b.look % 2 ? BRICK : PALE;
  if (plan.kind === 'flat') return;
  if (plan.kind !== 'wings') {
    // On the flat middle of the roof, or its tip: what is far enough in from all sides.
    if (b.dist > 260) return;
    const n = Math.max(...ring.map(([x]) => x)) - Math.min(...ring.map(([x]) => x));
    const spots = within(ring, plan.half + (plan.kind === 'tent' ? 0 : 0.6), 5.5);
    const high = top + plan.half * pitch;
    spots.slice(0, near ? 6 : 1).forEach(([x, z], k) => {
      const deep = plan.kind === 'tent' ? 0.5 : 0;
      stack(m, [x, high - deep, z], b.angle, 1.1 + deep, 1 + luck(k) * 0.9, hue, near, luck(k, 1));
    });
    if (plan.kind === 'skirt' && near && n > 12)
      spots.slice(6, 12).forEach(([x, z], k) => unit(m, [x, high, z], b.angle, luck(k, 9)));
    return;
  }
  const frames = plan.wings.map((w) => ({ w, ...frame(w, top, pitch) }));
  frames.forEach((f, i) => {
    const { hu, hv, at, along, w } = f;
    if (hv < 2 || hu < 1.5 || (i && !near)) return;
    const others = frames.filter((o) => o !== f);
    /** Is it this roof that one sees there? */
    const bare = (u: number, v: number) => {
      const [x, z] = at(u, v);
      return others.every((o) => o.height(x, z) < f.height(x, z) - 0.05);
    };
    const ridge = top + pitch * hv;
    const a = Math.atan2(along[1], along[0]);
    const limit = (k: number) => {
      const end = w.ends[k];
      return hu - (end === 'hip' ? hv + 0.4 : end === 'party' ? 0.45 : 0.9);
    };
    const taken: number[] = [];
    const chimney = (u: number, v: number, long: number, across: boolean, k: number) => {
      if (!bare(u, v)) return;
      const [x, z] = at(u, v);
      const y = top + pitch * (hv - Math.abs(v));
      const reach = across ? long / 2 : 0.3;
      const foot = 0.25 + reach * pitch;
      const up = ridge - y + 0.95 + luck(k, i) * 0.35;
      stack(
        m,
        [x, y - foot, z],
        across ? a + Math.PI / 2 : a,
        up + foot,
        long,
        hue,
        near,
        luck(k, i, 2),
      );
      taken.push(u);
    };
    if (!near) return chimney((luck(1) - 0.5) * hu, 0.4, 0.8, false, 0);
    // Right against the house next door, and over the kitchens in between.
    w.ends.forEach((end, k) => {
      if (end !== 'party' || luck(k, i, 3) > 0.75) return;
      const sd = luck(k, i, 4) < 0.5 ? 1 : -1;
      chimney((k ? 1 : -1) * (hu - 0.42), sd * hv * 0.3, 1.2 + luck(k, i, 5) * 1.2, true, 20 + k);
    });
    const n = i ? 1 : town ? Math.max(1, Math.round((hu * 2) / 8.5)) : hu > 7 ? 2 : 1;
    for (let k = 0; k < n; k++) {
      const [lo, hi] = [-limit(0), limit(1)];
      if (hi <= lo) break;
      const u = lo + ((k + 0.3 + luck(k, i, 6) * 0.4) / n) * (hi - lo);
      if (taken.some((v) => Math.abs(v - u) < 2.6)) continue;
      const sd = (k + b.look) % 2 ? 1 : -1;
      chimney(
        u,
        sd * (0.45 + luck(k, i, 7) * 0.7),
        town ? 0.9 + luck(k, i, 8) * 0.9 : 0.62,
        false,
        k,
      );
    }
    if (b.dist > 62) return;
    const put = both(m, ...at(0, 0));
    const outer = f.w.ends.map((e, k) => (k ? 1 : -1) * (hu - (e === 'hip' ? hv + 0.8 : 1.1)));
    for (const side of [1, -1]) {
      // The slope's right, for whoever looks at it, and the way up it.
      const right: P3 = [along[0] * -side, 0, along[1] * -side];
      const rise: P3 = [along[1] * side, pitch, -along[0] * side];
      const slope = (u: number, v: number, p: Put) => {
        const [x, z] = at(u, side * v);
        return new Sloping(p, [x, top + 0.03 + pitch * (hv - v), z], right, rise);
      };
      // Windows of the rooms under the roof, in a row.
      if (hv > 3.2 && luck(side, i, 11) < (town ? 0.4 : 0.32)) {
        const rooms = Math.min(5, Math.max(1, Math.floor((outer[1] - outer[0]) / 3.2)));
        for (let k = 0; k < rooms; k++) {
          const u = outer[0] + ((k + 0.5) / rooms) * (outer[1] - outer[0]);
          const v = hv * 0.52;
          const clear = [-0.6, 0.6].every(
            (d) => bare(u + d, side * (v - 0.7)) && bare(u + d, side * (v + 0.7)),
          );
          if (!clear || taken.some((q) => Math.abs(q - u) < 0.9) || luck(side, k, 12) < 0.15)
            continue;
          for (const [p, fine] of put) roofWindow(slope(u, v, p), fine);
        }
      }
      // A low rail that keeps the snow from sliding down into the street.
      if (town && luck(side, i, 13) < 0.6 && outer[1] > outer[0])
        for (const [p, fine] of put) {
          const s = slope(0, hv - 0.45, p);
          const ends = [-side * outer[0], -side * outer[1]].sort((c, d) => c - d);
          const parts = Math.max(1, Math.round((ends[1] - ends[0]) / 2));
          for (let k = 0; k < parts; k++) {
            const [r0, r1] = [k, k + 1].map((q) => ends[0] + (q / parts) * (ends[1] - ends[0]));
            const u = -side * ((r0 + r1) / 2);
            if (!bare(u, side * (hv - 0.45))) continue;
            if (!fine) {
              s.flat(
                [
                  [r0, 0.02, 0.02],
                  [r1, 0.02, 0.02],
                  [r1, 0.02, 0.2],
                  [r0, 0.02, 0.2],
                ],
                DARK,
              );
              continue;
            }
            for (const o of [0.07, 0.19])
              s.box([r0, 0, o - 0.012], [r1, 0.024, o + 0.012], DARK, { under: true });
            s.box([r0, 0, -0.02], [r0 + 0.03, 0.03, 0.2], DARK);
          }
        }
    }
  });
}

function roofWindow(s: Piece, fine: boolean): void {
  const [w, h] = [0.39, 0.59];
  s.box([-w - 0.07, -h - 0.07, -0.05], [w + 0.07, h + 0.07, 0.07], 0x4b4f52);
  if (fine) s.box([-w - 0.16, h + 0.07, -0.02], [w + 0.16, h + 0.2, 0.03], 0x6a6f72);
  glassy(s, [-w, -h, w, h], 0.078);
}

/** A pane that is seen from outside by day. */
function glassy(s: Piece, [r0, u0, r1, u1]: [number, number, number, number], o: number): void {
  s.flat(
    [
      [r0, u0, o],
      [r1, u0, o],
      [r1, u1, o],
      [r0, u1, o],
    ],
    0x35434b,
  );
}

/** A stack of flues, `long` metres along `a`, from `at` up. */
function stack(
  m: HdMasonry,
  at: [number, number, number],
  a: number,
  high: number,
  long: number,
  hex: number,
  near: boolean,
  luck: number,
): void {
  const [w, d] = [long / 2, 0.24];
  const code = hex === BRICK ? brickwork : plaster;
  const [x, , z] = at;
  const build = (p: Piece, fine: boolean) => {
    p.box([-w, 0, -d], [w, high, d], hex, { code });
    p.box([-w - 0.07, high, -d - 0.07], [w + 0.07, high + 0.09, d + 0.07], SLAB, { under: fine });
    if (!fine) return;
    // A step in the masonry under the slab, and the holes the smoke comes out of.
    p.box([-w - 0.035, high - 0.5, -d - 0.035], [w + 0.035, high - 0.42, d + 0.035], hex, {
      code,
      under: true,
    });
    const n = Math.max(1, Math.round(long / 0.34));
    for (let k = 0; k < n; k++) {
      const r = -w + ((k + 0.5) / n) * long;
      for (const o of [d + 0.004, -d - 0.004]) {
        const hole: P3[] = [
          [r - 0.08, high - 0.32, o],
          [r + 0.08, high - 0.32, o],
          [r + 0.08, high - 0.08, o],
          [r - 0.08, high - 0.08, o],
        ];
        p.flat(o > 0 ? hole : hole.reverse(), 0x17140f);
      }
    }
    if (luck > 0.35) {
      // A steel flue of a newer stove, with its hat.
      const r = (luck - 0.65) * long;
      p.turned(
        [r, 0],
        [
          [0.07, high],
          [0.07, high + 0.55],
        ],
        9,
        ZINC,
      );
      p.turned(
        [r, 0],
        [
          [0.02, high + 0.58],
          [0.13, high + 0.6],
          [0.01, high + 0.7],
        ],
        9,
        ZINC,
      );
    }
  };
  if (!near) {
    m.goto(x, z, true);
    return build(new Piece(m.here(), at, -a), false);
  }
  for (const [put, fine] of both(m, x, z)) {
    const p = new Piece(put, at, -a);
    build(p, fine);
    if (luck < 0.42) aerial(p, fine, [w * 0.6, high, d + 0.05], luck * 14);
    else if (luck < 0.62) dish(put, [x, at[1] + high - 0.35, z], fine);
  }
}

/** A mast with an aerial for the television: a boom with rods across it. */
function aerial(p: Piece, fine: boolean, [r, u, o]: P3, turn: number): void {
  const top = u + 1.9;
  p.pipe(
    [
      [r, u - 0.6, o],
      [r, top, o],
    ],
    0.018,
    fine ? 5 : 3,
    0x7f8589,
  );
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  const at = (q: number, side: number, up = 0): P3 => [
    r + c * q - s * side,
    top - 0.12 + up,
    o + s * q + c * side,
  ];
  p.pipe([at(-0.45, 0), at(0.75, 0)], 0.012, 3, 0x9aa0a3);
  if (!fine) return;
  for (let k = 0; k < 8; k++) {
    const q = -0.3 + k * 0.145;
    const half = 0.24 - k * 0.014;
    p.pipe([at(q, -half), at(q, half)], 0.005, 3, 0xb4b9bb);
  }
  for (const up of [-0.13, 0.13])
    p.pipe([at(-0.42, -0.26, up), at(-0.42, 0.26, up)], 0.005, 3, 0xb4b9bb);
}

/** Looking up at the satellites in the south. */
const SOUTHWARD: P3 = [-0.22, 0.52, 0.82];

export function dish(put: Put, [x, y, z]: number[], fine: boolean, size = 0.4): void {
  const [ex, ey, ez] = SOUTHWARD;
  const l = Math.hypot(ex, ez);
  // (Its rings lie across the way it looks: `right` × `up` is out.)
  const right: P3 = [ez / l, 0, -ex / l];
  const up: P3 = [(-ey * ex) / l, l, (-ey * ez) / l];
  const s = new Sloping(put, [x + ex * 0.5, y + 0.1, z + ez * 0.5], right, up);
  const n = fine ? 16 : 7;
  const ring = (r: number, o: number): P3[] =>
    Array.from({ length: n }, (_, k) => {
      const t = (k / n) * Math.PI * 2;
      return [Math.cos(t) * r * size, Math.sin(t) * r * size * 1.08, o * size];
    });
  const rings = [ring(1, 0.26), ring(0.62, 0.1), ring(0.05, 0)];
  for (let i = 0; i < 2; i++)
    for (let k = 0; k < n; k++) {
      const j = (k + 1) % n;
      const q = [rings[i][k], rings[i][j], rings[i + 1][j], rings[i + 1][k]];
      s.flat(q, 0xd9dad8);
      s.flat(q.map(([r, u, o]): P3 => [r, u, o - 0.01]).reverse(), 0xa9acab);
    }
  s.pipe(
    [
      [0, 0, -0.5],
      [0, 0, 0],
    ],
    0.02,
    4,
    0x7f8589,
  );
  if (!fine) return;
  s.pipe(
    [
      [0, -size, 0.1],
      [0, -size * 0.35, size * 1.15],
    ],
    0.012,
    4,
    0x7f8589,
  );
  s.box(
    [-0.035, -size * 0.35 - 0.04, size * 1.1],
    [0.035, -size * 0.35 + 0.04, size * 1.3],
    0xe3e5e4,
    { under: true },
  );
}

// --- flat roofs ----------------------------------------------------------------------------------

/** Points of a grid that lie at least `margin` metres inside an outline, in no order one sees. */
function within(ring: P2[], margin: number, step: number, a = 0): P2[] {
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const local = ring.map(([x, z]): P2 => [x * c + z * s, z * c - x * s]);
  const [us, vs] = [0, 1].map((i) => local.map((p) => p[i]));
  const far = (u: number, v: number) =>
    local.every(([ax, ay], i) => {
      const [bx, by] = local[(i + 1) % local.length];
      const [ex, ey] = [bx - ax, by - ay];
      const f = ((u - ax) * ex + (v - ay) * ey) / (ex * ex + ey * ey || 1);
      const k = Math.max(0, Math.min(1, f));
      return Math.hypot(ax + ex * k - u, ay + ey * k - v) > margin;
    });
  const spots: P2[] = [];
  const [u0, u1, v0, v1] = [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)];
  const [nu, nv] = [u1 - u0, v1 - v0].map((l) => Math.max(1, Math.floor(l / step)));
  for (let i = 0; i < nu; i++)
    for (let j = 0; j < nv; j++) {
      const u = u0 + ((i + 0.5) / nu) * (u1 - u0);
      const v = v0 + ((j + 0.5) / nv) * (v1 - v0);
      const p: P2 = [u * c - v * s, v * c + u * s];
      if (contains(ring, p) && far(u, v)) spots.push(p);
    }
  return spots.sort((p, q) => hash(...p) - hash(...q));
}

function flatRoof(m: HdMasonry, { b, ring, top }: HouseRoof): void {
  // (Blocks of flats have their own, see ./flats.)
  if (b.dist > NEAR || b.type === 'block') return;
  const xs = ring.map(([x]) => x);
  const zs = ring.map(([, z]) => z);
  const [cx, cz] = [xs, zs].map((l) => l.reduce((p, q) => p + q, 0) / l.length);
  const [ux, uz] = [Math.cos(b.angle), Math.sin(b.angle)];
  // (The shared town puts three housings along the middle of public ones.)
  const middle = ([x, z]: P2) => Math.abs((z - cz) * ux - (x - cx) * uz) < 2.6;
  const spots = within(ring, 1.5, 4.6, b.angle).filter((p) => b.type !== 'public' || !middle(p));
  spots.slice(0, Math.min(16, 2 + Math.round(spots.length * 0.4))).forEach(([x, z], k) => {
    unit(m, [x, top, z], b.angle, hash(x, z, k));
  });
}

/** One of the things that stand on flat roofs. */
function unit(m: HdMasonry, at: [number, number, number], a: number, luck: number): void {
  const kind = Math.floor(luck * 10);
  const more = luck * 10 - kind;
  for (const [put, fine] of both(m, at[0], at[2])) {
    const p = new Piece(put, at, -a + (more < 0.5 ? 0 : Math.PI));
    if (kind < 3) condenser(p, fine, 0);
    else if (kind < 4) {
      condenser(p, fine, -0.65);
      condenser(p, fine, 0.65);
    } else if (kind < 7) vent(p, fine, more);
    else if (kind < 8) {
      p.box([-0.45, -0.1, -0.45], [0.45, 0.32, 0.45], ZINC);
      p.box([-0.5, 0.32, -0.5], [0.5, 0.38, 0.5], 0x7d8487, { under: fine });
    } else dome(p, fine);
  }
}

/** The outdoor unit of an air conditioner, on two feet. */
function condenser(p: Piece, fine: boolean, r: number): void {
  p.box([r - 0.46, 0.12, -0.17], [r + 0.46, 0.82, 0.17], WHITE, { under: true });
  if (!fine) return;
  for (const f of [-0.32, 0.32])
    p.box([r + f - 0.04, -0.05, -0.22], [r + f + 0.04, 0.12, 0.22], DARK);
  const n = 14;
  const disc = (radius: number, o: number, hex: number) =>
    p.flat(
      Array.from({ length: n }, (_, k): P3 => {
        const t = (k / n) * Math.PI * 2;
        return [r - 0.12 + Math.cos(t) * radius, 0.47 + Math.sin(t) * radius, o];
      }),
      hex,
    );
  disc(0.29, 0.172, 0x9ca1a2);
  disc(0.27, 0.174, 0x2c3032);
  disc(0.07, 0.177, 0x9ca1a2);
  p.box([r + 0.24, 0.2, 0.17], [r + 0.26, 0.74, 0.176], 0xb5b9b9);
}

/** A pipe through the roof, with a hat or a bend. */
function vent(p: Piece, fine: boolean, luck: number): void {
  const n = fine ? 10 : 5;
  const [r, h] = [0.08 + luck * 0.09, 0.45 + luck * 0.55];
  p.turned(
    [0, 0],
    [
      [r, -0.1],
      [r, h],
    ],
    n,
    ZINC,
  );
  p.turned(
    [0, 0],
    [
      [r * 0.4, h + 0.05],
      [r * 1.8, h + 0.07],
      [0.01, h + 0.2],
    ],
    n,
    ZINC,
  );
  if (fine)
    p.turned(
      [0, 0],
      [
        [r + 0.12, 0],
        [r + 0.01, 0.09],
      ],
      n,
      0x6f7679,
    );
}

/** A little dome of milky plastic. */
function dome(p: Piece, fine: boolean): void {
  p.box([-0.62, -0.1, -0.62], [0.62, 0.34, 0.62], 0xc3c6c5);
  if (!fine) return p.box([-0.55, 0.34, -0.55], [0.55, 0.52, 0.55], 0xdfe7e8);
  const rows = [
    [0.58, 0.34],
    [0.5, 0.48],
    [0.28, 0.58],
    [0, 0.6],
  ];
  for (let i = 0; i < 3; i++) {
    const [[a, u], [b, v]] = [rows[i], rows[i + 1]];
    for (let k = 0; k < 4; k++) {
      const [c, s] = [Math.cos((k * Math.PI) / 2), Math.sin((k * Math.PI) / 2)];
      const q = (r: number, h: number, o: number): P3 => [r * c + o * s, h, o * c - r * s];
      p.flat([q(-a, u, a), q(a, u, a), q(b, v, b), q(-b, v, b)], 0xdfe7e8, CODE.tinted);
    }
  }
}

// --- the malls -----------------------------------------------------------------------------------

/** A big box of the ventilation: louvres, a fan on top, and a duct down into the roof. */
function handler(p: Piece, fine: boolean, long: number, luck: number): void {
  const h = long / 2;
  p.box([-h, 0.25, -1], [h, 2.15, 1], 0xc4c9ca, { under: true });
  for (const r of [-h + 0.2, h - 0.2]) p.box([r - 0.1, -0.1, -1], [r + 0.1, 0.25, 1], 0x5d6366);
  p.box([h, 0.6, -0.55], [h + 1.3, 1.6, 0.55], 0xaeb4b6, { under: true });
  p.box([h + 0.5, -0.1, -0.55], [h + 1.3, 0.6, 0.55], 0xaeb4b6);
  if (!fine) return;
  const parts = Math.round(long / 1.1);
  for (let k = 0; k < parts; k++) {
    const [r0, r1] = [k, k + 1].map((v) => -h + (v / parts) * long);
    for (const o of [1, -1]) {
      const louvres = (k + Math.floor(luck * 4)) % 3 === 0;
      for (let j = 0; louvres && j < 8; j++)
        p.box(
          [r0 + 0.12, 0.5 + j * 0.18, o > 0 ? 1 : -1.03],
          [r1 - 0.12, 0.57 + j * 0.18, o > 0 ? 1.03 : -1],
          0x6e7577,
          { under: true },
        );
      p.box([r1 - 0.015, 0.3, o > 0 ? 1 : -1.012], [r1 + 0.015, 2.1, o > 0 ? 1.012 : -1], 0x868d8f);
    }
  }
  for (let k = 0; k < Math.floor(long / 2); k++) {
    const r = -h + 1 + k * 2;
    p.turned(
      [r, 0],
      [
        [0.62, 2.15],
        [0.62, 2.4],
        [0.55, 2.42],
      ],
      16,
      0x8f9698,
    );
    p.turned(
      [r, 0],
      [
        [0.55, 2.38],
        [0.01, 2.36],
      ],
      16,
      0x24282a,
    );
  }
}

/** A long gable of glass over a passage: panes in white frames. */
function skylight(p: Piece, fine: boolean, long: number, half: number): void {
  const h = long / 2;
  const [eaves, ridge] = [0.5, 0.5 + half * 0.42];
  p.box([-h - 0.15, -0.2, -half - 0.15], [h + 0.15, eaves, half + 0.15], 0xd2d6d6);
  const n = Math.max(1, Math.round(long / 1.5));
  for (const s of [1, -1]) {
    const q = (r0: number, r1: number, lift: number): P3[] => {
      const line: P3[] = [
        [r0, eaves + lift, s * half],
        [r1, eaves + lift, s * half],
        [r1, ridge + lift, 0],
        [r0, ridge + lift, 0],
      ];
      return s > 0 ? line : line.reverse();
    };
    p.flat(q(-h, h, 0), 0x46606a, CODE.tinted);
    if (fine)
      for (let k = 0; k <= n; k++)
        p.flat(q(-h + (k / n) * long - 0.04, -h + (k / n) * long + 0.04, 0.03), WHITE);
  }
  for (const s of [1, -1]) {
    const end: P3[] = [
      [s * h, eaves, s * half],
      [s * h, eaves, -s * half],
      [s * h, ridge, 0],
    ];
    p.flat(end, 0x46606a, CODE.tinted);
  }
  p.box([-h, ridge - 0.02, -0.06], [h, ridge + 0.06, 0.06], WHITE);
}

/**
 * What a mall has on its roof: skylights along its passages, then rows of machines, vents and
 * hatches in between. `y`: the level of the roof; `a`: which way the building runs.
 */
function mall(
  m: HdMasonry,
  ring: P2[],
  y: number,
  a: number,
  lights: { at: P2; long: number; half: number; a?: number }[],
  taken: [x: number, z: number, r: number][] = [],
): void {
  const [c, s] = [Math.cos(a), Math.sin(a)];
  for (const { at, long, half, a: own = a } of lights) {
    const [lc, ls] = [Math.cos(own), Math.sin(own)];
    for (let u = -long / 2; u <= long / 2; u += half)
      taken.push([at[0] + lc * u, at[1] + ls * u, half + 1.4]);
    for (const [put, fine] of both(m, ...at))
      skylight(new Piece(put, [at[0], y, at[1]], -own), fine, long, half);
  }
  const open = ([x, z]: P2, r: number) =>
    taken.every(([u, w, q]) => Math.hypot(u - x, w - z) > q + r);
  for (const [x, z] of within(ring, 5.5, 15, a)) {
    if (!open([x, z], 3.4) || hash(x, z, 1) > 0.62) continue;
    const luck = hash(x, z, 2);
    const long = 3.4 + Math.round(luck * 3) * 1.1;
    for (const [put, fine] of both(m, x, z))
      handler(new Piece(put, [x, y, z], -a), fine, long, luck);
    for (const u of [-2, 0, 2, 4]) taken.push([x + c * u, z + s * u, 1.7]);
  }
  for (const [x, z] of within(ring, 2.5, 6.5, a)) {
    if (!open([x, z], 1) || hash(x, z, 3) > 0.5) continue;
    unit(m, [x, y, z], a, hash(x, z, 4));
    taken.push([x, z, 1.2]);
  }
}

/** Galeria Echo, but for its rotunda, and Galeria Korona. */
export function mallRoofs(m: HdMasonry, terrain: { heightAt(x: number, z: number): number }): void {
  const long = Math.atan2(99, 159);
  const outline = MAP.outline('Galeria Echo');
  const [rx, rz] = ROTUNDA;
  mall(
    m,
    outline,
    terrain.heightAt(1180, -960) + 19.6,
    long,
    [
      { at: [1052, -1068], long: 84, half: 3.4 },
      { at: [1112, -1003], long: 46, half: 3 },
      { at: [1118, -868], long: 52, half: 3, a: long + Math.PI / 2 },
    ],
    [
      [rx, rz, 39],
      [1002, -1153.5, 11],
    ],
  );
  const ring = MAP.outline('Galeria Korona');
  const y = ring.reduce((sum, [x, z]) => sum + terrain.heightAt(x, z), 0) / ring.length;
  mall(m, ring, y + 20.4, -0.06, [
    { at: [325, -468], long: 74, half: 4 },
    { at: [352, -432], long: 40, half: 3, a: -0.4 },
  ]);
}
