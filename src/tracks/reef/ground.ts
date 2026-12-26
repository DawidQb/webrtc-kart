import * as THREE from 'three';
import { HOLE } from '../reef';
import type { Track } from '../track';
import { darkness, smooth, zone, zoneAt, type ZoneId } from './zones';

type P3 = [number, number, number];

/** How far from the middle of the Blue Hole its wall stands (m). */
export const PIT = HOLE.r + 12.6;
/** The sea bed on the map: from corner to corner, one point every `CELL` metres. */
const BOUNDS = { x0: -330, x1: 440, z0: -130, z1: 480 } as const;
const CELL = 5;

const hash = (a: number, b: number) => {
  const h = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return h - Math.floor(h);
};

/** Smooth noise, 0..1, about one bump a unit. */
export function noise(x: number, z: number): number {
  const [i, j] = [Math.floor(x), Math.floor(z)];
  const ease = (f: number) => f * f * (3 - 2 * f);
  const [u, v] = [ease(x - i), ease(z - j)];
  const row = (k: number) => hash(i, k) + (hash(i + 1, k) - hash(i, k)) * u;
  return row(j) + (row(j + 1) - row(j)) * v;
}

/**
 * How much higher than the road the sea bed is, `away` metres from its middle, on either side;
 * `n`: the noise there.
 */
function profile(id: ZoneId, side: number, away: number, n: number): number {
  switch (id) {
    case 'reef':
    case 'garden':
      // A channel of sand between banks of coral rock.
      return -0.7 + smooth(11, 27, away) * (n * 8 + 1.2) + smooth(24, 70, away) * (n * 5 - 1);
    case 'kelp':
      return -0.8 + smooth(12, 45, away) * (n * 9 - 2.5);
    case 'wreck':
      return -1.4 + smooth(18, 50, away) * (n * 9 - 3);
    case 'wall':
      // The reef's edge on the right, open water on the left.
      return side < 0
        ? -0.6 + smooth(15, 36, away) * (24 + n * 12)
        : -1 - smooth(9, 34, away) * (38 + n * 10);
    case 'trench':
      return -0.8 + smooth(15, 36, away) * (19 + n * 16);
    case 'whale':
      return -34 - n * 12;
    case 'hole':
      return 0;
  }
}

/** The sea bed: heights on a grid. */
export class Bed {
  private readonly nx = Math.round((BOUNDS.x1 - BOUNDS.x0) / CELL) + 1;
  private readonly nz = Math.round((BOUNDS.z1 - BOUNDS.z0) / CELL) + 1;
  private readonly h: Float32Array;
  /** How much of it is overgrown rock rather than sand (0..1). */
  private readonly reef: Float32Array;

  constructor(private readonly t: Track) {
    // Every 6 m of road pulls the sea bed near it to its own height.
    const pulls: { x: number; y: number; z: number; tx: number; tz: number; id: ZoneId }[] = [];
    for (let i = 0; i < t.n; i += 6) {
      const { id } = zoneAt(t, t.sAt(i)).zone;
      if (id === 'hole') continue;
      pulls.push({ x: t.px[i], y: t.py[i], z: t.pz[i], tx: t.tx[i], tz: t.tz[i], id });
    }
    const whale = zone(t, 'whale');
    this.h = new Float32Array(this.nx * this.nz);
    this.reef = new Float32Array(this.h.length);
    for (let k = 0; k < this.h.length; k++) {
      const x = BOUNDS.x0 + (k % this.nx) * CELL;
      const z = BOUNDS.z0 + Math.floor(k / this.nx) * CELL;
      let [sum, weight, closest] = [0, 0, Infinity];
      let kind: ZoneId = 'reef';
      const n = noise(x * 0.045, z * 0.045);
      const pull = (h: number, away: number) => {
        const m = Math.max(3, away) ** 2;
        const w = 1 / (m * m);
        sum += h * w;
        weight += w;
      };
      for (const p of pulls) {
        const [dx, dz] = [x - p.x, z - p.z];
        // (All of them count, however far: where none did, the bed would end in a tower.)
        const away = Math.sqrt(dx * dx + dz * dz);
        if (away < closest) [closest, kind] = [away, p.id];
        const side = Math.sign(dx * p.tz - dz * p.tx);
        pull(p.y + profile(p.id, side, away, n), away);
      }
      // The reef round the Blue Hole.
      const r = Math.hypot(x - HOLE.x, z - HOLE.z);
      if (r < 190)
        pull(-7 + 5 * noise(x * 0.06, z * 0.06), Math.max(4, Math.abs(r - PIT - 6) * 1.15));
      const grown = { reef: 0.95, garden: 0.95, kelp: 0.55, wreck: 0.3 }[kind as 'reef'] ?? 0;
      this.reef[k] = grown * smooth(10.5, 15, closest) * (0.45 + 0.75 * noise(x * 0.13, z * 0.13));
      const h = sum / weight;
      // … and the hole itself. The road down there hangs on its wall.
      let y = h + (-74 - h) * smooth(PIT + 1.5, PIT - 3, r);
      // Never up through the road (a square of the grid reaches some way), nor into the whale.
      for (let i = 0; i < t.n; i += 3) {
        const [dx, dz] = [x - t.px[i], z - t.pz[i]];
        if (dx * dx + dz * dz > 900) continue;
        const away = Math.sqrt(dx * dx + dz * dz);
        const s = t.sAt(i);
        if (s > whale.from + 14 && s < whale.to)
          y = Math.min(
            y,
            t.py[i] - 3 - 26 * smooth(whale.to - 12, whale.to - 45, s) + 60 * smooth(16, 30, away),
          );
        else if (away < 14.5) y = Math.min(y, t.py[i] - 0.6);
      }
      this.h[k] = y;
    }
  }

  at(x: number, z: number): number {
    const u = Math.min(this.nx - 1.001, Math.max(0, (x - BOUNDS.x0) / CELL));
    const v = Math.min(this.nz - 1.001, Math.max(0, (z - BOUNDS.z0) / CELL));
    const [i, j] = [Math.floor(u), Math.floor(v)];
    const [a, b] = [u - i, v - j];
    const q = (di: number, dj: number) => this.h[(j + dj) * this.nx + i + di];
    // The same two triangles that are drawn.
    return a + b <= 1
      ? q(0, 0) + (q(1, 0) - q(0, 0)) * a + (q(0, 1) - q(0, 0)) * b
      : q(1, 1) + (q(0, 1) - q(1, 1)) * (1 - a) + (q(1, 0) - q(1, 1)) * (1 - b);
  }

  /** How steep it is (rise over run). */
  slope(x: number, z: number): number {
    return (
      Math.hypot(this.at(x + 2, z) - this.at(x - 2, z), this.at(x, z + 2) - this.at(x, z - 2)) / 4
    );
  }

  /** Which way is up from it. */
  normal(x: number, z: number): THREE.Vector3 {
    return new THREE.Vector3(
      this.at(x - CELL, z) - this.at(x + CELL, z),
      2 * CELL,
      this.at(x, z - CELL) - this.at(x, z + CELL),
    ).normalize();
  }

  /** How overgrown it is (0..1). */
  grown(x: number, z: number): number {
    const u = Math.min(this.nx - 1.001, Math.max(0, (x - BOUNDS.x0) / CELL));
    const v = Math.min(this.nz - 1.001, Math.max(0, (z - BOUNDS.z0) / CELL));
    const [i, j] = [Math.floor(u), Math.floor(v)];
    const q = (di: number, dj: number) => this.reef[(j + dj) * this.nx + i + di];
    const row = (dj: number) => q(0, dj) + (q(1, dj) - q(0, dj)) * (u - i);
    return row(0) + (row(1) - row(0)) * (v - j);
  }

  /** In squares, so that what is far away need not be drawn. */
  geometries(): THREE.BufferGeometry[] {
    const out: THREE.BufferGeometry[] = [];
    const size = 20;
    for (let bz = 0; bz < this.nz - 1; bz += size)
      for (let bx = 0; bx < this.nx - 1; bx += size) {
        const [w, d] = [Math.min(size, this.nx - 1 - bx), Math.min(size, this.nz - 1 - bz)];
        const pos: number[] = [];
        const col: number[] = [];
        const nor: number[] = [];
        const fx: number[] = [];
        const idx: number[] = [];
        for (let j = 0; j <= d; j++)
          for (let i = 0; i <= w; i++) {
            const x = BOUNDS.x0 + (bx + i) * CELL;
            const z = BOUNDS.z0 + (bz + j) * CELL;
            const y = this.at(x, z);
            pos.push(x, y, z);
            const n = this.normal(x, z);
            nor.push(n.x, n.y, n.z);
            const grown = this.reef[(bz + j) * this.nx + bx + i];
            const c = bedColour(x, y, z, Math.max(1 - n.y, 0.22 * grown));
            col.push(c.r, c.g, c.b);
            fx.push(grown, 0);
            if (i < w && j < d) {
              const a = j * (w + 1) + i;
              idx.push(a, a + w + 1, a + 1, a + 1, a + w + 1, a + w + 2);
            }
          }
        out.push(geometry(pos, col, idx, nor, fx));
      }
    return out;
  }

  get track(): Track {
    return this.t;
  }
}

const SAND = new THREE.Color(0xecd6b4);
const DEEP = new THREE.Color(0x5a6470);
const ROCK = new THREE.Color(0x8a6f6a);
const BASALT = new THREE.Color(0x343b48);
const CRUST = [0xc2688f, 0xc98a55, 0x8a7ab8, 0x6aa58f, 0xb8a05a].map((h) => new THREE.Color(h));

/** Sand where it is level, rock where it is steep, with a crust of algae in the light. */
export function bedColour(x: number, y: number, z: number, steep: number): THREE.Color {
  const down = smooth(-8, -40, y);
  const sand = SAND.clone().lerp(DEEP, down);
  const rock = ROCK.clone().lerp(BASALT, down);
  // (The height counts as well, or a cliff would be striped from top to bottom.)
  const n = noise(x * 0.05 + 7 + y * 0.1, z * 0.05 - y * 0.08);
  const at = noise(x * 0.035 + y * 0.06, z * 0.035 + 9 - y * 0.08) * 4.4;
  const crust = CRUST[Math.floor(at)]
    .clone()
    .lerp(CRUST[Math.floor(at) + (at < 4 ? 1 : 0)], at % 1);
  rock.lerp(crust, (1 - down) * 0.5 * smooth(0.25, 0.7, n));
  const r = Math.max(smooth(0.05, 0.22, steep), 0.55 * smooth(0.62, 0.8, n) * (1 - down * 0.5));
  return sand.lerp(rock, r);
}

export function geometry(
  pos: number[],
  col: number[],
  idx: number[],
  nor?: number[],
  fx?: number[],
): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute(
    'aFx',
    new THREE.Float32BufferAttribute(fx ?? new Array((pos.length / 3) * 2).fill(0), 2),
  );
  g.setIndex(idx);
  if (nor) g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  else g.computeVertexNormals();
  return g;
}

/**
 * A strip along the road: at each sample a row of points, each with a colour and a glow; `grown`:
 * how overgrown it is; `up`: its normal, if not that of the strip, and how much of it (0..1).
 */
export type Row = {
  p: P3;
  c: THREE.Color;
  glow?: number;
  grown?: number;
  up?: [THREE.Vector3, number];
}[];

export function strip(rows: Row[]): THREE.BufferGeometry {
  const [pos, col, fx, idx]: number[][] = [[], [], [], []];
  const w = rows[0].length;
  rows.forEach((row, j) =>
    row.forEach(({ p, c, glow = 0, grown = 0 }, i) => {
      pos.push(...p);
      col.push(c.r, c.g, c.b);
      fx.push(grown, glow);
      if (j && i) {
        const b = j * w + i;
        idx.push(b - w - 1, b - 1, b - w, b - w, b - 1, b);
      }
    }),
  );
  const g = geometry(pos, col, idx, undefined, fx);
  const nor = g.getAttribute('normal');
  const [n, m] = [new THREE.Vector3(), new THREE.Vector3()];
  rows.flat().forEach(({ up }, i) => {
    if (!up) return;
    n.fromBufferAttribute(nor, i);
    // (A strip wound the other way round has its normals below; the shader turns them.)
    n.lerp(m.copy(up[0]).multiplyScalar(n.y < 0 ? -1 : 1), up[1]).normalize();
    nor.setXYZ(i, n.x, n.y, n.z);
  });
  return g;
}

const at = (t: Track, i: number, d: number, h = 0): P3 => {
  const k = ((i % t.n) + t.n) % t.n;
  return [t.px[k] + t.tz[k] * d, t.py[k] + h, t.pz[k] - t.tx[k] * d];
};

const PLANKS = [0x7a5a3c, 0x6b4d33, 0x866646, 0x5f4530, 0x74563a].map((h) => new THREE.Color(h));
const LINE = new THREE.Color(0xfff6dc);
const GLOW = new THREE.Color(0x37e6d0);

/**
 * The road: sand with a row of shells down the middle, the planks of the wreck, dark rock with
 * glowing edges in the deep. (On the whale there is none: one drives on its skin.)
 */
export function roadGeometries(t: Track): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  const [wreck, whale] = [zone(t, 'wreck'), zone(t, 'whale')];
  const W = t.wallOffset;
  const hw = t.halfWidth;
  const columns = [-W - 0.6, -hw, -hw * 0.5, 0, hw * 0.5, hw, W + 0.6];
  const SPAN = 120;
  const deck = (s: number) => s > wreck.from + 4 && s < wreck.to - 6;
  for (let from = 0; from < t.n; from += SPAN) {
    const rows: Row[] = [];
    const lines: Row[][] = [[], []];
    for (let i = from; i <= Math.min(t.n, from + SPAN); i++) {
      const s = t.sAt(i);
      if (s > whale.from + 1 && s < whale.to - 1 && i % t.n) {
        if (rows.length > 1) out.push(strip(rows.splice(0)));
        for (const l of lines) if (l.length > 1) out.push(strip(l.splice(0)));
        rows.length = lines[0].length = lines[1].length = 0;
        continue;
      }
      const dark = darkness(t, s);
      rows.push(
        columns.map((d) => {
          const p = at(t, i, d, 0.01);
          const edge = Math.abs(d) > hw + 0.01;
          const c = bedColour(p[0], p[1], p[2], 0)
            .lerp(LINE, edge ? 0 : 0.28 * (1 - dark))
            .multiplyScalar(edge ? 0.72 : 1)
            // Black between the boards of the ship.
            .multiplyScalar(deck(s) ? 0.06 : 1);
          return { p, c };
        }),
      );
      // (The planks of the ship have none.)
      if (deck(s)) {
        for (const l of lines) if (l.length > 1) out.push(strip(l.splice(0)));
        lines[0].length = lines[1].length = 0;
        continue;
      }
      const edge = GLOW.clone().lerp(LINE, 1 - smooth(0.25, 0.7, dark));
      const glow = 0.95 * smooth(0.3, 0.75, dark);
      for (const [k, side] of [1, -1].entries())
        lines[k].push(
          [side * (hw + 0.12), side * (hw - 0.14)].map((d) => ({
            p: at(t, i, d, 0.035),
            c: edge,
            glow,
          })),
        );
    }
    for (const r of [rows, ...lines]) if (r.length > 1) out.push(strip(r));
  }
  // The deck of the ship, board by board.
  const boards: Row[] = [];
  const wide = 1.42;
  const n = Math.ceil(W / wide);
  for (let k = -n; k < n; k++)
    for (let i = t.index(wreck.from + 2); t.sAt(i) < wreck.to - 4;) {
      const long = 5 + Math.floor(hash(i, k) * 5);
      const c = PLANKS[Math.floor(hash(k * 3.1, i) * PLANKS.length)];
      const j = Math.min(i + long, t.index(wreck.to - 3));
      const [a, b] = [k * wide + 0.05, (k + 1) * wide - 0.05];
      boards.push(
        [a, b].map((d) => ({ p: at(t, i, d, 0.05), c })),
        [a, b].map((d) => ({ p: at(t, j, d, 0.05), c })),
      );
      i = j + (j === i ? 1 : 0);
    }
  const [pos, col, idx]: number[][] = [[], [], []];
  for (let q = 0; q < boards.length; q += 2) {
    const v = pos.length / 3;
    for (const { p, c } of [...boards[q], ...boards[q + 1]]) {
      pos.push(...p);
      col.push(c.r, c.g, c.b);
    }
    idx.push(v, v + 2, v + 1, v + 1, v + 2, v + 3);
  }
  out.push(geometry(pos, col, idx));
  // Shells down the middle.
  for (let i = 12; i < t.n - 4; i += 9) {
    const s = t.sAt(i);
    if ((s > whale.from - 2 && s < whale.to) || deck(s)) continue;
    const dark = darkness(t, s);
    const c = LINE.clone().lerp(GLOW, dark);
    out.push(
      strip(
        [0, 1.3, 2.7, 4].map((k) => {
          const w = k === 0 || k === 4 ? 0.02 : 0.2;
          return [w, -w].map((d) => {
            const p = at(t, i + Math.floor(k), d, 0.03);
            return { p, c, glow: 0.8 * smooth(0.35, 0.8, dark) };
          });
        }),
      ),
    );
  }
  return out;
}

/** The rock on either side, from the road down (or up) into the sea bed. */
export function vergeGeometries(bed: Bed): THREE.BufferGeometry[] {
  const t = bed.track;
  const [whale, hole] = [zone(t, 'whale'), zone(t, 'hole')];
  const out: THREE.BufferGeometry[] = [];
  const W = t.wallOffset;
  for (const side of [1, -1]) {
    let rows: Row[] = [];
    const flush = () => {
      if (rows.length > 1) out.push(strip(rows));
      rows = [];
    };
    for (let i = 0; i <= t.n; i += 2) {
      const s = t.sAt(i);
      const none =
        (s > whale.from + 2 && s < whale.to - 2) ||
        (s >= hole.from && s < hole.to + (side > 0 ? 0 : 33));
      if (none && i < t.n) {
        flush();
        continue;
      }
      const steps = [W + 0.3, W + 1.6, W + 3.4, W + 5.4, W + 7.6, W + 10.5];
      const row: Row = steps.map((d, k) => {
        const p = at(t, i, side * d);
        const f = [0, 0.12, 0.45, 0.8, 1, 1][k];
        // (Over the Blue Hole it is a ledge.)
        const over = Math.hypot(p[0] - HOLE.x, p[2] - HOLE.z) < PIT + 6 && s > hole.to;
        const low = Math.max(
          bed.at(p[0], p[2]) - [0, 0, 0, 0, 0.15, 1.6][k],
          over ? p[1] - 7 : -999,
        );
        const lump = (noise(p[0] * 0.5, p[2] * 0.5) - 0.35) * [0.05, 0.25, 1.1, 0.8, 0, 0][k];
        // Not over another part of the road.
        p[1] += (low - p[1]) * f + lump;
        // Out there it looks like the bed it runs into, so that no seam is seen.
        const up = bed.normal(p[0], p[2]);
        const grown = f * f * bed.grown(p[0], p[2]);
        const steep = Math.max(1 - up.y, 0.22 * bed.grown(p[0], p[2]));
        const c = bedColour(p[0], p[1], p[2], 0.08 + 0.1 * Math.abs(low - p[1]));
        c.lerp(bedColour(p[0], p[1], p[2], steep), over ? 0 : f);
        return { p, c, grown, up: [up, over ? 0 : f] };
      });
      rows.push(side > 0 ? row.reverse() : row);
      if (rows.length > 60) {
        const last = rows[rows.length - 1];
        flush();
        rows.push(last);
      }
    }
    flush();
  }
  return out;
}

/** The wall of the Blue Hole, and the shelf the road runs on. */
export function holeGeometries(bed: Bed): THREE.BufferGeometry[] {
  const t = bed.track;
  const hole = zone(t, 'hole');
  const W = t.wallOffset;
  const out: THREE.BufferGeometry[] = [];
  const [from, to] = [t.index(hole.from), t.index(hole.to) + 34];
  const shelf: Row[] = [];
  const wall: Row[] = [];
  const colour = (p: P3, steep: number) => bedColour(p[0], p[1], p[2], steep);
  // How high the wall is: up to the next turn of the road, or to the reef.
  const heights: number[] = [];
  for (let i = from; i <= to; i += 2) {
    const k = i % t.n;
    const own = t.py[k];
    const [ox, , oz] = at(t, i, W + 1.4);
    let top = bed.at(...rim(ox, oz, 9)) + 0.6;
    for (let j = 0; j < t.n; j += 2)
      if (t.py[j] > own + 6 && Math.hypot(t.px[j] - ox, t.pz[j] - oz) < W + 3)
        top = Math.min(top, t.py[j] - 3.4);
    heights.push(Math.max(0, (top - own) * smooth(hole.from - 8, hole.from + 34, t.sAt(k))));
  }
  // It rises and falls like a rock, not like the end of a slab.
  const step = 0.7 * (t.sAt(2) - t.sAt(0));
  for (let i = 1; i < heights.length; i++) heights[i] = Math.min(heights[i], heights[i - 1] + step);
  for (let i = heights.length - 2; i >= 0; i--)
    heights[i] = Math.min(heights[i], heights[i + 1] + step);
  for (let i = from; i <= to; i += 2) {
    const k = i % t.n;
    const own = t.py[k];
    const bump = (h: number, d: number) =>
      (noise(k * 0.13 + 50, h * 0.22 + d) - 0.4) * 2 + (noise(k * 0.5, h * 0.8) - 0.5) * 0.7;
    // Under the road, from its inner edge back to the wall.
    const under: [number, number][] = [
      [-W - 0.3, 0],
      [-W - 1.2, -0.8],
      [-W - 0.9, -2.6],
      [-W + 2, -4.6],
      [0, -7.5],
      [W + 1.5, -11],
      [W + 4, -9.5],
      [W + 6.2, -5.5],
      [W + 6.6, -2],
      [W + 4.6, -0.2],
    ];
    shelf.push(
      under
        .map(([d, h], q) => {
          const p = at(t, i, d - (q > 0 ? bump(h, 3) * 0.6 : 0), h);
          return { p, c: colour(p, q ? 0.4 : 0.1) };
        })
        .reverse(),
    );
    if (i > t.index(hole.to) + 6) continue;
    const [ox, , oz] = at(t, i, W + 1.4);
    const tall = heights[(i - from) / 2];
    // Where the hole is open to the sea, it is no more than a low bank of rock.
    const open = 1 - smooth(1, 6, tall);
    const low = 0.5 + 1.1 * noise(k * 0.21, 3);
    const height = Math.max(low, tall);
    const rows = 12;
    const row: Row = [
      [W + 0.4, 0],
      [W + 1.3, 0.08 + 0.12 * noise(k * 0.4, 7)],
    ].map(([d, h]) => {
      const p = at(t, i, d, h);
      return { p, c: colour(p, 0.12) };
    });
    for (let q = 0; q <= rows; q++) {
      const u = q / rows;
      const h = 0.15 + u * (height - 0.15);
      // Leaning out over the road a little half way up, never nearer than its edge.
      const lean = Math.max(0, 0.9 + bump(h, 9)) * smooth(0, 3, h) + 1.7 * smooth(0.72, 1, u);
      // A bank is round: it rises, levels out and falls off behind.
      const p = at(
        t,
        i,
        W + 1.9 + lean * (1 - open) + 2.4 * u * open,
        h + (Math.sin((u * Math.PI) / 2) - u) * height * open,
      );
      row.push({ p, c: colour(p, 0.3) });
    }
    const [bx, bz] = rim(ox, oz, 9);
    const back = at(t, i, W + 6.2, -4);
    const p: P3 = [bx, Math.min(own + height, bed.at(bx, bz)) - 0.4, bz];
    for (let q = 0; q < 3; q++) p[q] += (back[q] - p[q]) * open;
    row.push({ p, c: colour(p, 0.2) });
    wall.push(row.reverse());
  }
  for (const rows of [shelf, wall])
    for (let i = 0; i < rows.length - 1; i += 40) out.push(strip(rows.slice(i, i + 41)));
  return out;
}

/** The point on the edge of the Blue Hole behind (x, z), `out` metres beyond it. */
function rim(x: number, z: number, out = 4): [number, number] {
  const [dx, dz] = [x - HOLE.x, z - HOLE.z];
  const r = Math.hypot(dx, dz);
  return [HOLE.x + (dx / r) * (PIT + out), HOLE.z + (dz / r) * (PIT + out)];
}
