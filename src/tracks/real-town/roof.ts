/**
 * How to roof a real footprint. A single ridge only fits a rectangle: on an L-shaped or a
 * skewed house it leaves walls standing over the eaves and roofs hanging in the air. So a
 * footprint is cut into simple parts, each with a ridge of its own, all with level eaves.
 */
export type P2 = [x: number, z: number];

/**
 * How a ridge ends: in a gable wall, in a sloping hip, inside a higher roof, or in a party
 * wall, a gable without eaves right against the next house.
 */
export type RidgeEnd = 'gable' | 'hip' | 'open' | 'party';

/** A four-cornered part: eaves along 0→1 and 2→3, the ridge from the middle of 3→0 to 1→2. */
export interface Wing {
  corners: [P2, P2, P2, P2];
  /** The ends at 3→0 and at 1→2. */
  ends: [RidgeEnd, RidgeEnd];
  /** Half the span between the eaves. */
  half: number;
}

export type RoofPlan =
  | { kind: 'wings'; wings: Wing[] }
  /** Convex, but with more than four sides: every side slopes up from its own wall. */
  | { kind: 'tent'; ring: P2[]; half: number; party?: boolean[] }
  /** Any other outline: a sloping edge all round, `half` metres deep, and a flat top. */
  | { kind: 'skirt'; ring: P2[]; top: P2[]; half: number; party?: boolean[] }
  /** Too irregular for a pitched roof. */
  | { kind: 'flat' };

/** Steps in a wall up to this size vanish under the eaves (m). */
const SLACK = 0.45;

/** Leave out the corners that hardly bend the outline. */
export function simplify(ring: P2[], slack = 0.3): P2[] {
  let out = ring.slice();
  while (out.length > 4) {
    let worst = -1;
    let least = slack;
    out.forEach((p, i) => {
      const a = out[(i + out.length - 1) % out.length];
      const b = out[(i + 1) % out.length];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6;
      const off = Math.abs((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) / l;
      if (off < least) [worst, least] = [i, off];
    });
    if (worst < 0) break;
    out = out.filter((_, i) => i !== worst);
  }
  return out;
}

function convex(ring: P2[]): boolean {
  let sign = 0;
  for (let i = 0; i < ring.length; i++) {
    const [a, b, c] = [0, 1, 2].map((k) => ring[(i + k) % ring.length]);
    const turn = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (Math.abs(turn) < 0.05) continue;
    if (sign && Math.sign(turn) !== sign) return false;
    sign = Math.sign(turn);
  }
  return true;
}

/** Keep the part of a polygon where a·x + b·z + c ≥ 0. */
export function clipHalf(ring: P2[], a: number, b: number, c: number): P2[] {
  const out: P2[] = [];
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i];
    const q = ring[(i + 1) % ring.length];
    const dp = a * p[0] + b * p[1] + c;
    const dq = a * q[0] + b * q[1] + c;
    if (dp >= 0) out.push(p);
    if (dp >= 0 !== dq >= 0) {
      const t = dp / (dp - dq);
      out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
    }
  }
  return out;
}

/** Is the point inside the ring? */
export function contains(ring: P2[], [x, z]: P2): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [p, q] = [ring[i], ring[j]];
    if (p[1] > z !== q[1] > z && x < ((q[0] - p[0]) * (z - p[1])) / (q[1] - p[1]) + p[0])
      inside = !inside;
  }
  return inside;
}

/** The distinct values of a list, those within SLACK of each other taken as one. */
function lines(values: number[]): number[] | null {
  const sorted = [...values].sort((a, b) => a - b);
  const groups: number[][] = [];
  for (const v of sorted) {
    const g = groups[groups.length - 1];
    if (g && v - g[g.length - 1] < SLACK) g.push(v);
    else groups.push([v]);
  }
  if (groups.some((g) => g[g.length - 1] - g[0] > 2 * SLACK)) return null;
  // (Outermost lines at the very walls.)
  return groups.map((g, i) =>
    i === 0 ? g[0] : i === groups.length - 1 ? g[g.length - 1] : (g[0] + g[g.length - 1]) / 2,
  );
}

type Rect = [u0: number, u1: number, v0: number, v1: number];

/** Cover a right-angled outline (in its own frame) with the fewest big rectangles. */
function rectangles(ring: P2[]): Rect[] | null {
  const us = lines(ring.map((p) => p[0]));
  const vs = lines(ring.map((p) => p[1]));
  if (!us || !vs || us.length < 2 || vs.length < 2) return null;
  const nearest = (list: number[], v: number) =>
    list.reduce((b, w, i) => (Math.abs(w - v) < Math.abs(list[b] - v) ? i : b), 0);
  const at = ring.map(([u, v]) => [nearest(us, u), nearest(vs, v)]);
  for (let i = 0; i < at.length; i++) {
    const [a, b] = [at[i], at[(i + 1) % at.length]];
    if (a[0] !== b[0] && a[1] !== b[1]) return null; // a slanting wall
  }
  const [nu, nv] = [us.length - 1, vs.length - 1];
  const square = at.map(([i, j]): P2 => [us[i], vs[j]]);
  const inside = Array.from({ length: nu }, (_, i) =>
    Array.from({ length: nv }, (_, j) =>
      contains(square, [(us[i] + us[i + 1]) / 2, (vs[j] + vs[j + 1]) / 2]),
    ),
  );
  const open = inside.map((c) => c.slice());
  const out: Rect[] = [];
  while (open.some((c) => c.some(Boolean))) {
    let best: [number, number, number, number] | null = null;
    let most = 0;
    for (let i = 0; i < nu; i++)
      for (let j = 0; j < nv; j++) {
        let high = nv;
        for (let k = i; k < nu && high > j; k++) {
          let l = j;
          while (l < high && inside[k][l]) l++;
          high = l;
          if (high <= j) break;
          // Count what it newly covers first, then its own size.
          let fresh = 0;
          for (let a = i; a <= k; a++)
            for (let b = j; b < high; b++)
              if (open[a][b]) fresh += (us[a + 1] - us[a]) * (vs[b + 1] - vs[b]);
          const size = fresh + 0.01 * (us[k + 1] - us[i]) * (vs[high] - vs[j]);
          if (fresh > 0 && size > most) [best, most] = [[i, k + 1, j, high], size];
        }
      }
    if (!best) return null;
    const [i0, i1, j0, j1] = best;
    for (let a = i0; a < i1; a++) for (let b = j0; b < j1; b++) open[a][b] = false;
    out.push([us[i0], us[i1], vs[j0], vs[j1]]);
    if (out.length > 9) return null;
  }
  return out;
}

/** `angle`: the direction the longest ridge should take, from +x towards +z. */
export function planRoof(footprint: P2[], angle: number, hip: boolean): RoofPlan {
  const ring = simplify(footprint);
  const end: RidgeEnd = hip ? 'hip' : 'gable';
  const dir: P2 = [Math.cos(angle), Math.sin(angle)];
  if (ring.length === 4 && convex(ring)) {
    // The eaves are the pair of sides that run more along the ridge.
    const along = (i: number) => {
      const [p, q] = [ring[i], ring[(i + 1) % 4]];
      const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      return Math.abs((q[0] - p[0]) * dir[0] + (q[1] - p[1]) * dir[1]) / l;
    };
    const c = (along(0) + along(2) >= along(1) + along(3) ? [0, 1, 2, 3] : [1, 2, 3, 0]).map(
      (i) => ring[i],
    ) as Wing['corners'];
    const e0 = middle(c[3], c[0]);
    const e1 = middle(c[1], c[2]);
    const l = Math.hypot(e1[0] - e0[0], e1[1] - e0[1]) || 1;
    const across = (p: P2) =>
      Math.abs((p[0] - e0[0]) * (e1[1] - e0[1]) - (p[1] - e0[1]) * (e1[0] - e0[0])) / l;
    const spans = c.map(across);
    // (On a house that tapers, the slopes would be twisted: that takes a tent.)
    if (Math.min(...spans) > 0.72 * Math.max(...spans))
      return {
        kind: 'wings',
        wings: [{ corners: c, ends: [end, end], half: spans.reduce((s, v) => s + v, 0) / 4 }],
      };
  }
  // Try the given direction, then that of the longest wall.
  let long = 0;
  let turn = angle;
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length];
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (l > long) [long, turn] = [l, Math.atan2(q[1] - p[1], q[0] - p[0])];
  });
  for (const a of [turn, angle]) {
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const flat = ring.map(([x, z]): P2 => [x * c + z * s, -x * s + z * c]);
    const rects = rectangles(flat);
    if (!rects) continue;
    const ridgeAlongU = Math.abs(Math.cos(angle - a)) > Math.SQRT1_2;
    // (Rectangles never fit quite: gables and eaves belong right over the walls.)
    const snap = (p: P2): P2 =>
      ring.reduce(
        (best, q) => {
          const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
          return d < best.d ? { d, q } : best;
        },
        { d: 0.75, q: p },
      ).q;
    const fitted = wings(rects, ridgeAlongU, end, [c, s]).map((w): Wing => {
      const corners = w.corners.map(snap) as Wing['corners'];
      return new Set(corners).size === 4 ? { ...w, corners } : w;
    });
    return { kind: 'wings', wings: fitted };
  }
  if (convex(ring)) return { kind: 'tent', ring, half: inradius(ring) };
  for (const half of [3, 2.2, 1.5]) {
    const top = inset(ring, half);
    if (top) return { kind: 'skirt', ring, top, half };
  }
  return { kind: 'flat' };
}

/** Does most of a wall p → q have another house behind it, `by` off? */
function behind(p: P2, q: P2, by: P2, taken: (p: P2) => boolean): boolean {
  const at = (f: number): P2 => [
    p[0] + (q[0] - p[0]) * f + by[0],
    p[1] + (q[1] - p[1]) * f + by[1],
  ];
  return [0.12, 0.5, 0.88].filter((f) => taken(at(f))).length > 1;
}

/** Leave the eaves out along the walls where another house (`taken`) stands right behind. */
export function joinRow(plan: RoofPlan, taken: (p: P2) => boolean): RoofPlan {
  if (plan.kind === 'flat') return plan;
  if (plan.kind !== 'wings') {
    const party = plan.ring.map((p, i) => {
      const q = plan.ring[(i + 1) % plan.ring.length];
      const [a, b] = inward(plan.ring, i);
      return behind(p, q, [-0.4 * a, -0.4 * b], taken);
    });
    return { ...plan, party };
  }
  const wings = plan.wings.map((w): Wing => {
    const [a, b, c, d] = w.corners;
    const [e0, e1] = [middle(d, a), middle(b, c)];
    const l = Math.hypot(e1[0] - e0[0], e1[1] - e0[1]) || 1;
    const [ux, uz] = [(e1[0] - e0[0]) / l, (e1[1] - e0[1]) / l];
    const end = (p: P2, q: P2, out: number, was: RidgeEnd): RidgeEnd => {
      if (was === 'open') return was;
      return behind(p, q, [ux * out, uz * out], taken) ? 'party' : was;
    };
    return { ...w, ends: [end(d, a, -0.4, w.ends[0]), end(b, c, 0.4, w.ends[1])] };
  });
  return { kind: 'wings', wings };
}

/** Push every side of an outline outwards by d (inwards if negative); clockwise on the map.
 * The sides marked in `still` stay where they are. */
export function grow(ring: P2[], d: number, still?: boolean[]): P2[] {
  const n = ring.length;
  return ring.map((p, i) => {
    const a = ring[(i + n - 1) % n];
    const b = ring[(i + 1) % n];
    const l1 = Math.hypot(p[0] - a[0], p[1] - a[1]) || 1;
    const l2 = Math.hypot(b[0] - p[0], b[1] - p[1]) || 1;
    const n1 = [(p[1] - a[1]) / l1, -(p[0] - a[0]) / l1];
    const n2 = [(b[1] - p[1]) / l2, -(b[0] - p[0]) / l2];
    const [s1, s2] = [still?.[(i + n - 1) % n], still?.[i]];
    if (s1 && s2) return p;
    if (s1 || s2) {
      // Along the wall that stays, out to the edge of the one that moves.
      const turn = n1[0] * n2[1] - n1[1] * n2[0];
      if (Math.abs(turn) < 0.35) return p;
      const [on, k] = s1 ? [n1, d / turn] : [n2, -d / turn];
      return [p[0] - on[1] * k, p[1] + on[0] * k];
    }
    const k = d / Math.max(0.45, 1 + n1[0] * n2[0] + n1[1] * n2[1]);
    return [p[0] + (n1[0] + n2[0]) * k, p[1] + (n1[1] + n2[1]) * k];
  });
}

/** The outline d metres in from all its walls, if it is wide enough everywhere. */
function inset(ring: P2[], d: number): P2[] | null {
  const n = ring.length;
  const top = grow(ring, -d);
  const side = (p: P2, q: P2, r: P2) =>
    (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  for (let i = 0; i < n; i++) {
    const [p, q] = [ring[i], ring[(i + 1) % n]];
    const [a, b] = [top[i], top[(i + 1) % n]];
    if ((q[0] - p[0]) * (b[0] - a[0]) + (q[1] - p[1]) * (b[1] - a[1]) < 0.02) return null;
    if (!contains(ring, a)) return null;
    for (let k = i + 2; k < n; k++) {
      if ((k + 1) % n === i) continue;
      const [e, f] = [top[k], top[(k + 1) % n]];
      if (side(a, b, e) * side(a, b, f) < 0 && side(e, f, a) * side(e, f, b) < 0) return null;
    }
  }
  return top;
}

const middle = (p: P2, q: P2): P2 => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];

/** Rectangles into wings: the first one leads, the others run into it. */
function wings(rects: Rect[], alongU: boolean, end: RidgeEnd, [c, s]: P2): Wing[] {
  interface Part {
    r: Rect;
    u: boolean;
    half: number;
  }
  const parts: Part[] = [];
  const out: Wing[] = [];
  rects.forEach((r, k) => {
    const [w, d] = [r[1] - r[0], r[3] - r[2]];
    let u = w > d;
    if (k === 0 && Math.max(w, d) < 1.3 * Math.min(w, d)) u = alongU;
    // A wing's ridge runs the way it sticks out of what is already roofed.
    const host = parts.find((p) => overlap(p.r, r) > 0.05);
    if (host) {
      const out_u = Math.max(0, host.r[0] - r[0]) + Math.max(0, r[1] - host.r[1]);
      const out_v = Math.max(0, host.r[2] - r[2]) + Math.max(0, r[3] - host.r[3]);
      if (out_u > 0.1 !== out_v > 0.1) u = out_u > out_v;
    }
    const half = (u ? d : w) / 2;
    const [a0, a1] = u ? [r[0], r[1]] : [r[2], r[3]];
    const [b0, b1] = u ? [r[2], r[3]] : [r[0], r[1]];
    let [from, to] = [a0, a1];
    const ends: [RidgeEnd, RidgeEnd] = [end, end];
    if (host && half <= host.half + 0.05) {
      const [h0, h1] = u ? [host.r[0], host.r[1]] : [host.r[2], host.r[3]];
      const [g0, g1] = u ? [host.r[2], host.r[3]] : [host.r[0], host.r[1]];
      if (g0 < b0 + 0.1 && g1 > b1 - 0.1) {
        // Up to the host's ridge if they cross, or just inside its gable.
        const deep = host.u === u ? 0.4 : (h1 - h0) / 2;
        if (a0 > h0 - 0.1 && a0 < h1 && a1 > h1 + 0.1) [from, ends[0]] = [h1 - deep, 'open'];
        else if (a1 < h1 + 0.1 && a1 > h0 && a0 < h0 - 0.1) [to, ends[1]] = [h0 + deep, 'open'];
      }
    }
    parts.push({ r, u, half });
    // Anticlockwise or not does not matter to the reader: eaves first, then an end.
    const flat: P2[] = u
      ? [
          [from, b0],
          [to, b0],
          [to, b1],
          [from, b1],
        ]
      : [
          [b1, from],
          [b1, to],
          [b0, to],
          [b0, from],
        ];
    out.push({
      corners: flat.map(([x, z]): P2 => [x * c - z * s, x * s + z * c]) as Wing['corners'],
      ends,
      half,
    });
  });
  return out;
}

const overlap = (a: Rect, b: Rect) =>
  Math.max(0, Math.min(a[1], b[1]) - Math.max(a[0], b[0])) *
  Math.max(0, Math.min(a[3], b[3]) - Math.max(a[2], b[2]));

/**
 * How far in from the eaves a wing's roof is over a point (its height over the walls, for a slope
 * of one): below nought off the roof. A wall on its very edge still counts as under it.
 */
export function coverOf({ corners: [a, b, c, d], ends, half }: Wing, p: P2): number {
  const [e0, e1] = [middle(d, a), middle(b, c)];
  const l = Math.hypot(e1[0] - e0[0], e1[1] - e0[1]) || 1;
  const [ux, uz] = [(e1[0] - e0[0]) / l, (e1[1] - e0[1]) / l];
  const [x, z] = [p[0] - e0[0], p[1] - e0[1]];
  const u = x * ux + z * uz;
  if (u < -0.2 || u > l + 0.2) return -1;
  let deep = half - Math.abs(z * ux - x * uz);
  if (ends[0] === 'hip') deep = Math.min(deep, u);
  if (ends[1] === 'hip') deep = Math.min(deep, l - u);
  return deep;
}

/**
 * The stretches (from 0 to 1) of a wing's edge that show: not those in, or against the gable of,
 * another wing. `at` gives the points along the edge, `rise` how high the edge is there.
 */
export function shown(
  others: Wing[],
  at: (f: number) => P2,
  rise: (f: number) => number,
): [number, number][] {
  const N = 60;
  const free = (f: number) => others.every((w) => coverOf(w, at(f)) < rise(f) + 0.12);
  const out: [number, number][] = [];
  let from: number | null = null;
  for (let k = 0; k < N; k++) {
    const open = free((k + 0.5) / N);
    if (open && from === null) from = k / N;
    if (!open && from !== null) {
      out.push([from, k / N]);
      from = null;
    }
  }
  if (from !== null) out.push([from, 1]);
  return out;
}

/** Signed distance of a point from side i of an outline (positive inside a convex one). */
export function inward(ring: P2[], i: number): [a: number, b: number, c: number] {
  const area = ring.reduce((s, p, k) => {
    const q = ring[(k + 1) % ring.length];
    return s + p[0] * q[1] - q[0] * p[1];
  }, 0);
  const [p, q] = [ring[i], ring[(i + 1) % ring.length]];
  const l = (Math.hypot(q[0] - p[0], q[1] - p[1]) || 1) * Math.sign(area || 1);
  const [a, b] = [-(q[1] - p[1]) / l, (q[0] - p[0]) / l];
  return [a, b, -a * p[0] - b * p[1]];
}

/** The largest distance from all the walls of a convex outline, roughly. */
function inradius(ring: P2[]): number {
  const xs = ring.map((p) => p[0]);
  const zs = ring.map((p) => p[1]);
  const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  const sides = ring.map((_, i) => inward(ring, i));
  let best = 0;
  for (let i = 1; i < 16; i++)
    for (let j = 1; j < 16; j++) {
      const [x, z] = [x0 + ((x1 - x0) * i) / 16, z0 + ((z1 - z0) * j) / 16];
      best = Math.max(best, Math.min(...sides.map(([a, b, c]) => a * x + b * z + c)));
    }
  return best;
}
