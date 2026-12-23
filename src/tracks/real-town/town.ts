import type { Track } from '../track';
import { mulberry32 } from '../../util/rng';
import type { Building } from './map';
import type { LayerName, Masonry } from './masonry';
import type { Town } from './spec';
import type { RealTerrain } from './terrain';

/**
 * Every building of the town on its real footprint: walls with windows, gable, hip and flat
 * roofs, chimneys, balconies. Shapes and types come from the map; colours are typical ones.
 */
type P2 = [number, number];

const WALLS: Record<Building['type'], number[]> = {
  house: [
    0xf0e6cf, 0xf3efe4, 0xe9d3a2, 0xe6c39a, 0xd9dcd2, 0xf4e8b9, 0xdfc9b0, 0xeeeae0, 0xc9d3b8,
    0xe8ddd0, 0xd8a878, 0xf0f0ec, 0xe3cfc2, 0xcfd6da,
  ],
  tenement: [
    0xeadcb4, 0xe2c3ab, 0xd6cdb8, 0xc9cdb6, 0xe9e2cd, 0xd9b5a2, 0xf0ebdc, 0xc3cace, 0xe3d09a,
    0xddc3b8, 0xd0d0c8, 0xeee3c8,
  ],
  block: [0xf0e4c4, 0xe9d2ab, 0xdfe3d6, 0xf2ead6, 0xe6d9c6, 0xd8e0e0, 0xeccfa8],
  industrial: [0xd7dadb, 0xc3cace, 0xb4c0c8, 0xdcd8cc, 0xaeb7ae],
  retail: [0xd9dcdc, 0xc9ccd0, 0xe4e1d8, 0xb9bfc4],
  shed: [0xd8d2c4, 0xb9b2a4, 0xc9b79a, 0xa8a69e, 0x9a8468],
  church: [0xf2ede0],
  public: [0xf0e3c4, 0xe6e4da, 0xe8cfa6, 0xd9ddd6, 0xefd9c0],
};
/** The passage through the castle wing: height of the arch's springing and of its crown. */
const GATE = [3.4, 6.2];

const RED_ROOFS = [0xc06041, 0xb0563c, 0xcb6f4a, 0xa64c39, 0xb96448];
const DARK_ROOFS = [0x5b4a42, 0x4a4b4e, 0x6b3c30, 0x55565a, 0x70554a, 0x7a3b2d, 0x46403c];
const FLAT_ROOFS = [0x77766f, 0x8a8880, 0x6a6b6c, 0x9a978d];

interface Shape {
  floor: number;
  bay: number;
  layer: LayerName;
  /** Bays and floors in one repeat of the wall texture. */
  tile: [number, number];
  pitch: number;
  eaves: number;
}

const SHAPES: Record<Building['type'], Shape> = {
  house: { floor: 2.9, bay: 3.3, layer: 'house', tile: [3, 2], pitch: 0.84, eaves: 0.7 },
  tenement: { floor: 3.6, bay: 2.7, layer: 'tenement', tile: [3, 2], pitch: 0.72, eaves: 0.4 },
  block: { floor: 2.8, bay: 7.4, layer: 'block', tile: [1, 2], pitch: 0, eaves: 0 },
  industrial: { floor: 4.2, bay: 8, layer: 'industrial', tile: [1, 2], pitch: 0, eaves: 0 },
  retail: { floor: 5.2, bay: 9, layer: 'retail', tile: [1, 1], pitch: 0, eaves: 0 },
  shed: { floor: 2.5, bay: 3, layer: 'plaster', tile: [2, 2], pitch: 0.6, eaves: 0.35 },
  church: { floor: 4.5, bay: 4, layer: 'plaster', tile: [2, 2], pitch: 1.25, eaves: 0.4 },
  public: { floor: 3.5, bay: 3.6, layer: 'public', tile: [3, 2], pitch: 0.55, eaves: 0.5 },
};

/** Keep the part of a polygon where a·x + b·z + c ≥ 0. */
function clipHalf(ring: P2[], a: number, b: number, c: number): P2[] {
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
function contains(ring: P2[], [x, z]: P2): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [p, q] = [ring[i], ring[j]];
    if (p[1] > z !== q[1] > z && x < ((q[0] - p[0]) * (z - p[1])) / (q[1] - p[1]) + p[0])
      inside = !inside;
  }
  return inside;
}

/** Push every edge of a counter-clockwise ring outwards by d. */
function grow(ring: P2[], d: number): P2[] {
  const n = ring.length;
  return ring.map((p, i) => {
    const a = ring[(i + n - 1) % n];
    const b = ring[(i + 1) % n];
    const l1 = Math.hypot(p[0] - a[0], p[1] - a[1]) || 1;
    const l2 = Math.hypot(b[0] - p[0], b[1] - p[1]) || 1;
    const n1 = [(p[1] - a[1]) / l1, -(p[0] - a[0]) / l1];
    const n2 = [(b[1] - p[1]) / l2, -(b[0] - p[0]) / l2];
    const k = d / Math.max(0.45, 1 + n1[0] * n2[0] + n1[1] * n2[1]);
    return [p[0] + (n1[0] + n2[0]) * k, p[1] + (n1[1] + n2[1]) * k];
  });
}

/** A shop's wall facing the race: from a to b (its outside on the left), and its foot. */
export interface ShopFront {
  a: P2;
  b: P2;
  y: number;
  /** Where along the lap (m). */
  s: number;
}

export function buildTown(m: Masonry, t: Track, town: Town, terrain: RealTerrain): ShopFront[] {
  const rnd = mulberry32(4711);
  const fronts: ShopFront[] = [];
  for (const b of town.map.buildings()) building(m, t, town, terrain, b, rnd, fronts);
  return fronts;
}

/** An iron balcony on the wall a → b, `d` along it (the wall's outside is on its left). */
function balcony(m: Masonry, a: P2, b: P2, d: number, y: number): void {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const [dx, dz] = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
  const turn = Math.atan2(dz, dx);
  const box = (u: number, h: number, out: number, size: [number, number, number], iron = true) =>
    m.box(
      a[0] + dx * (d + u) - dz * out,
      y + h,
      a[1] + dz * (d + u) + dx * out,
      size,
      turn,
      iron ? 'sheet' : 'concrete',
      iron ? 0x23262a : 0xcfc8ba,
    );
  m.goto(a[0] + dx * d, a[1] + dz * d, true);
  box(0, -0.06, 0.45, [2.1, 0.16, 0.95], false);
  for (const h of [0.12, 0.92]) box(0, h, 0.88, [2.05, 0.06, 0.05]);
  for (let k = -4; k <= 4; k++) box(k * 0.25, 0.1, 0.88, [0.035, 0.85, 0.035]);
  for (const u of [-1.02, 1.02]) box(u, 0.1, 0.45, [0.04, 0.88, 0.9]);
  m.goto(a[0] + dx * d, a[1] + dz * d);
}

function building(
  m: Masonry,
  t: Track,
  town: Town,
  terrain: RealTerrain,
  b: Building,
  rnd: () => number,
  fronts: ShopFront[],
): void {
  const ring: P2[] = [];
  for (let i = 0; i < b.ring.length; i += 2) ring.push([b.ring[i], b.ring[i + 1]]);
  const cx = ring.reduce((s, p) => s + p[0], 0) / ring.length;
  const cz = ring.reduce((s, p) => s + p[1], 0) / ring.length;
  m.goto(cx, cz);
  const near = b.dist < 130;
  const heights = ring.map(([x, z]) => terrain.heightAt(x, z));
  const low = Math.min(...heights);
  // All wings of a castle stand on one level.
  const y0 =
    b.castle && town.castle
      ? terrain.heightAt(...town.castle) + 0.1
      : (low + Math.max(...heights)) / 2 + 0.1;
  // The New Castle: two high storeys in cream under low grey roofs with rows of chimneys.
  const palace = b.castle && b.tone === 2;
  const s = palace ? { ...SHAPES.tenement, floor: 4.6, bay: 3.4, pitch: 0.42 } : SHAPES[b.type];
  const log = town.logHouses && b.type === 'house' && b.look === 7 && b.floors === 1;
  const own = town.facades?.find((f) => contains(ring, f.at));
  const wall = own
    ? own.hex
    : b.castle
      ? palace
        ? 0xefe3cd
        : 0xf1ecdd
      : log
        ? 0xd9c4a8
        : WALLS[b.type][b.look % WALLS[b.type].length];
  const red = b.tone === 1 || (b.tone === 0 && (b.look * 7) % 10 < (b.type === 'tenement' ? 6 : 4));
  const roofs = b.roof === 'flat' ? FLAT_ROOFS : red ? RED_ROOFS : DARK_ROOFS;
  const roof = palace ? 0x9eacb4 : roofs[b.look % roofs.length];
  const raised = b.type === 'house' ? 0.5 : 0;
  // The passage through the castle wing: its walls start above the road.
  const clear = b.gate ? GATE[1] : 0;
  const base = y0 + raised;
  const top = base + b.floors * s.floor + (b.type === 'house' ? 0.5 : b.type === 'block' ? 0.7 : 0);

  // The roof's frame: u along the ridge, v across it.
  const ux = Math.cos(b.angle);
  const uz = Math.sin(b.angle);
  let u0 = Infinity;
  let u1 = -Infinity;
  let v0 = Infinity;
  let v1 = -Infinity;
  for (const [x, z] of ring) {
    const u = (x - cx) * ux + (z - cz) * uz;
    const v = -(x - cx) * uz + (z - cz) * ux;
    u0 = Math.min(u0, u);
    u1 = Math.max(u1, u);
    v0 = Math.min(v0, v);
    v1 = Math.max(v1, v);
  }
  const mx = cx + ((u0 + u1) / 2) * ux - ((v0 + v1) / 2) * uz;
  const mz = cz + ((u0 + u1) / 2) * uz + ((v0 + v1) / 2) * ux;
  const hu = (u1 - u0) / 2;
  const hv = (v1 - v0) / 2;
  const pitch = Math.min(s.pitch, 7.5 / Math.max(1, hv));
  const U = (x: number, z: number) => (x - mx) * ux + (z - mz) * uz;
  const V = (x: number, z: number) => -(x - mx) * uz + (z - mz) * ux;
  /** Height of the roof above the eaves (below them outside the walls). */
  const rise = (x: number, z: number): number => {
    if (b.roof === 'flat') return 0;
    const side = hv - Math.abs(V(x, z));
    return pitch * (b.roof === 'hip' ? Math.min(side, hu - Math.abs(U(x, z))) : side);
  };

  // Walls.
  const n = ring.length;
  const off = Math.floor(rnd() * 6);
  for (let i = 0; i < n; i++) {
    const p = ring[i];
    const q = ring[(i + 1) % n];
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (len < 0.05) continue;
    const quad = (
      ya: number,
      yb: number,
      layer: LayerName,
      uv: [number, number, number, number],
      hex = wall,
    ) =>
      m.face(
        [
          [q[0], ya, q[1]],
          [p[0], ya, p[1]],
          [p[0], yb, p[1]],
          [q[0], yb, q[1]],
        ],
        [
          [uv[0], uv[2]],
          [uv[1], uv[2]],
          [uv[1], uv[3]],
          [uv[0], uv[3]],
        ],
        layer,
        hex,
      );
    // The plinth, down into the ground.
    if (!b.gate) {
      const pl = b.type === 'house' || b.type === 'tenement' || b.type === 'public';
      quad(low - 1.2, base, 'concrete', [0, len / 4, 0, 0.6], pl ? 0xa59d90 : 0xb5b2aa);
    }
    const plain = len < s.bay * 0.62 || b.type === 'shed' || b.type === 'church';
    const bays = Math.max(1, Math.round(len / s.bay));
    let layer: LayerName = log ? 'wood' : s.layer;
    if (b.type === 'tenement' && b.look % 3 === 1) layer = 'tenementArch';
    if (town.stucco && b.type === 'tenement' && b.look % 3 === 2) layer = 'stucco';
    if (b.type === 'block' && len < 16) layer = 'blockPlain';
    if (own?.layer) layer = own.layer;
    const [tu, tv] = layer === 'blockPlain' ? [3, 2] : s.tile;
    const bn = layer === 'blockPlain' ? Math.max(1, Math.round(len / 3.6)) : bays;
    const w0 = (off + i) % 3;
    if (plain) quad(base + clear, top, 'plaster', [0, len / 6, 0, (top - base) / 6]);
    else {
      let from = 0;
      let shops = false;
      // Shops at street level in the old town and wherever a town house faces the race.
      if (b.type === 'tenement' && b.dist < 60 && !b.castle && own?.shops !== false) {
        const ex = (p[0] + q[0]) / 2 + ((q[1] - p[1]) / len) * 9;
        const ez = (p[1] + q[1]) / 2 - ((q[0] - p[0]) / len) * 9;
        const pr = t.project(ex, y0, ez);
        const c = t.pointAt(pr.s, 0);
        if (Math.hypot(ex - c.x, ez - c.z) < 13) {
          const r = (b.look + i) % 2 ? 0.5 : 0;
          const u = w0 / 3;
          quad(base, base + s.floor, 'shop', [u, u + bays / 3, r, r + 0.5]);
          from = 1;
          shops = true;
          fronts.push({ a: q, b: p, y: base, s: pr.s });
        }
      }
      if (b.gate) from = 0;
      const vy = (k: number) => k / tv;
      if (b.gate) quad(base + clear, top, layer, [0, bn / tu, vy(clear / s.floor), vy(b.floors)]);
      else if (b.floors > from)
        quad(base + from * s.floor, base + b.floors * s.floor, layer, [
          w0 / tu,
          w0 / tu + bn / tu,
          vy(from + (from ? 1 : 0)),
          vy(b.floors + (from ? 1 : 0)),
        ]);
      if (shops && town.balconies)
        for (let k = (b.look + i) % 4; k < bays; k += 4) {
          const d = (k + 0.5) / bays;
          // Only behind the barrier, or well above the karts.
          const [ox, oz] = [(q[1] - p[1]) / len, (p[0] - q[0]) / len];
          const free = [-1.1, 1.1].every((u) => {
            const e = d + u / len;
            const x = q[0] + (p[0] - q[0]) * e + ox;
            const z = q[1] + (p[1] - q[1]) * e + oz;
            const pr = t.project(x, y0, z);
            return Math.abs(pr.d) > t.wallOffset + 0.1 || base + s.floor > t.groundHeight(pr) + 3.4;
          });
          if (free)
            for (let f = 1; f < b.floors; f++) balcony(m, q, p, d * len, base + f * s.floor);
        }
      if (top > base + b.floors * s.floor + 0.05)
        quad(base + b.floors * s.floor, top, 'plaster', [0, len / 6, 0, 0.1]);
    }
    // Gables: up to the roof, with its ridge where the wall crosses it.
    if (b.roof !== 'flat') {
      const pts: P2[] = [p];
      const vp = V(...p);
      const vq = V(...q);
      if (vp * vq < 0) {
        const k = vp / (vp - vq);
        pts.push([p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]);
      }
      pts.push(q);
      const up = pts.map(([x, z]) => Math.max(0, rise(x, z)));
      if (Math.max(...up) > 0.15) {
        const poly = [
          [q[0], top, q[1]],
          [p[0], top, p[1]],
          ...pts.map(([x, z], k) => [x, top + up[k], z]),
        ];
        m.face(
          poly,
          poly.map((a) => [Math.hypot(a[0] - q[0], a[2] - q[1]) / 6, (a[1] - top) / 6]),
          log ? 'wood' : 'plaster',
          b.type === 'house' && b.look % 5 === 0 ? 0x8a6a4a : wall,
        );
        // An attic window in the gable.
        const peak = Math.max(...up);
        if (near && peak > 2.2 && pts.length === 3 && b.type !== 'church') {
          const [gx, gz] = pts[1];
          const dx = (q[0] - p[0]) / len;
          const dz = (q[1] - p[1]) / len;
          m.goto(cx, cz, true);
          m.box(gx, top + 0.35, gz, [1.15, 1.3, 0.12], Math.atan2(dz, dx), 'plaster', 0xf0efe9);
          m.face(
            [
              [gx + dx * 0.45 + dz * 0.075, top + 0.47, gz + dz * 0.45 - dx * 0.075],
              [gx - dx * 0.45 + dz * 0.075, top + 0.47, gz - dz * 0.45 - dx * 0.075],
              [gx - dx * 0.45 + dz * 0.075, top + 1.53, gz - dz * 0.45 - dx * 0.075],
              [gx + dx * 0.45 + dz * 0.075, top + 1.53, gz + dz * 0.45 - dx * 0.075],
            ],
            [
              [0.31, 0.85],
              [0.33, 0.85],
              [0.33, 0.87],
              [0.31, 0.87],
            ],
            'industrial',
            0xffffff,
          );
          m.goto(cx, cz);
        }
      }
    }
    // Balconies in rows on the blocks nearest to the road.
    if (b.type === 'block' && near && layer === 'block') {
      const dx = (q[0] - p[0]) / len;
      const dz = (q[1] - p[1]) / len;
      m.goto(cx, cz, true);
      for (let k = 0; k < bn; k++) {
        const d = len - (len / bn) * (k + 0.52);
        for (let f = 1; f < b.floors; f++) {
          const bx = p[0] + dx * d + dz * 0.55;
          const bz = p[1] + dz * d - dx * 0.55;
          const y = base + f * s.floor;
          const a = Math.atan2(dz, dx);
          m.box(bx, y - 0.12, bz, [3, 0.14, 1.1], a, 'concrete', 0xcfcbc2);
          m.box(
            bx + dz * 0.52,
            y,
            bz - dx * 0.52,
            [3, 0.95, 0.06],
            a,
            'sheet',
            [0xc98f5a, 0x8fa78f, 0xb9b1a0, 0x9fb0bd][b.look % 4],
          );
        }
      }
      m.goto(cx, cz);
    }
  }

  if (b.gate) archway(m, { mx, mz, ux, uz, hu, hv }, y0, wall);

  // Roof.
  if (b.roof === 'flat') {
    const parapet = b.type === 'shed' ? 0.15 : 0.45;
    m.cap(
      ring,
      () => top + parapet - 0.3,
      (x, z) => [x / 8, z / 8],
      'bitumen',
      roof,
    );
    for (let i = 0; i < n; i++) {
      const p = ring[i];
      const q = ring[(i + 1) % n];
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
      m.face(
        [
          [q[0], top, q[1]],
          [p[0], top, p[1]],
          [p[0], top + parapet, p[1]],
          [q[0], top + parapet, q[1]],
        ],
        [
          [0, 0],
          [len / 6, 0],
          [len / 6, 0.08],
          [0, 0.08],
        ],
        'sheet',
        0x8d8f90,
      );
    }
    if (near && (b.type === 'block' || b.type === 'public')) {
      m.goto(cx, cz, true);
      for (let k = -1; k <= 1; k++)
        m.box(
          mx + ux * hu * 0.55 * k,
          top,
          mz + uz * hu * 0.55 * k,
          [2.2, 1.7, 1.4],
          b.angle,
          'plaster',
          0xd8d2c6,
        );
      m.goto(cx, cz);
    }
    return;
  }
  const over = b.part ? Math.min(0.35, s.eaves) : s.eaves;
  const outer = grow(ring, over);
  const layer: LayerName = !palace && (red || b.look % 3) && b.type !== 'shed' ? 'tiles' : 'sheet';
  const slope = Math.hypot(1, pitch);
  const surface = (
    piece: P2[],
    along: (x: number, z: number) => number,
    down: (x: number, z: number) => number,
  ) => {
    if (piece.length < 3) return;
    m.cap(
      piece,
      (x, z) => top + 0.12 + rise(x, z),
      (x, z) => [along(x, z) / 3.4, (-down(x, z) * slope) / 3.4],
      layer,
      roof,
    );
  };
  // (a·x + b·z + c for V ≥ 0 and U ≥ 0.)
  const vA = [-uz, ux, mx * uz - mz * ux];
  const uA = [ux, uz, -mx * ux - mz * uz];
  for (const sv of [1, -1]) {
    let half = clipHalf(outer, vA[0] * sv, vA[1] * sv, vA[2] * sv);
    if (b.roof === 'hip')
      for (const su of [1, -1])
        // hv - |v| ≤ hu - |u|
        half = clipHalf(
          half,
          vA[0] * sv - uA[0] * su,
          vA[1] * sv - uA[1] * su,
          vA[2] * sv - uA[2] * su + hu - hv,
        );
    surface(half, U, (x, z) => Math.abs(V(x, z)));
  }
  if (b.roof === 'hip')
    for (const su of [1, -1]) {
      let end = clipHalf(outer, uA[0] * su, uA[1] * su, uA[2] * su);
      for (const sv of [1, -1])
        end = clipHalf(
          end,
          uA[0] * su - vA[0] * sv,
          uA[1] * su - vA[1] * sv,
          uA[2] * su - vA[2] * sv - hu + hv,
        );
      surface(end, V, (x, z) => Math.abs(U(x, z)));
    }
  if (b.dist > 260) return;
  // Eaves boards round the roof's edge, and the soffit's shade behind them.
  m.goto(cx, cz, true);
  const board = [0xe9e6de, 0x5a4030, 0x6d6e70, 0xefece4][b.look % 4];
  for (let i = 0; i < n; i++) {
    const p = outer[i];
    const q = outer[(i + 1) % n];
    const ridge: P2[] = [p];
    const vp = V(...p);
    const vq = V(...q);
    if (vp * vq < 0) {
      const k = vp / (vp - vq);
      ridge.push([p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]);
    }
    ridge.push(q);
    for (let k = 0; k < ridge.length - 1; k++) {
      const [a, c] = [ridge[k], ridge[k + 1]];
      const ya = top + 0.14 + rise(...a);
      const yc = top + 0.14 + rise(...c);
      m.face(
        [
          [c[0], yc - 0.26, c[1]],
          [a[0], ya - 0.26, a[1]],
          [a[0], ya, a[1]],
          [c[0], yc, c[1]],
        ],
        [
          [0, 0],
          [0.3, 0],
          [0.3, 0.03],
          [0, 0.03],
        ],
        'plaster',
        board,
      );
    }
  }
  // Dormers along the roof of the gate wing.
  if (b.castle && !palace)
    for (let u = -hu + 3; u < hu - 2; u += 5.5)
      for (const sv of [1, -1]) {
        const v = sv * hv * 0.55;
        const [x, z] = [mx + u * ux - v * uz, mz + u * uz + v * ux];
        const y = top + rise(x, z);
        m.box(x, y - 0.5, z, [1.5, 1.35, 1.6], b.angle, 'plaster', 0x4a3a30);
        m.box(x, y + 0.85, z, [1.9, 0.12, 2], b.angle, 'tiles', roof);
      }
  // Chimneys through the ridge.
  if (b.type !== 'shed' && b.type !== 'church' && hv > 2) {
    const count = palace ? Math.round(hu / 3) : b.type === 'tenement' && hu > 7 ? 2 : 1;
    for (let k = 0; k < count; k++) {
      const u = palace
        ? ((k + 0.5) / count - 0.5) * 2 * hu
        : (rnd() * 0.5 + (k ? 0.15 : -0.65)) * Math.max(0, hu - 1);
      const v = (rnd() - 0.5) * 1.4;
      const x = mx + u * ux - v * uz;
      const z = mz + u * uz + v * ux;
      const y = top + rise(x, z);
      const brick = palace || b.look % 2 ? 0x9a5a44 : 0xd2cabb;
      m.box(x, y - 0.6, z, [0.75, 1.9, 0.55], b.angle, 'stone', brick, 1.6);
      m.box(x, y + 1.3, z, [0.95, 0.12, 0.75], b.angle, 'concrete', 0x8c8880);
    }
  }
}

/** The castle gate: a wide, flat arch on both fronts and the vault between them. */
function archway(
  m: Masonry,
  f: { mx: number; mz: number; ux: number; uz: number; hu: number; hv: number },
  y0: number,
  wall: number,
): void {
  const at = (u: number, v: number, y: number) => [
    f.mx + u * f.ux - v * f.uz,
    y0 + y,
    f.mz + u * f.uz + v * f.ux,
  ];
  const [spring, crown] = GATE;
  const h = (u: number) => spring + (crown - spring) * Math.sqrt(Math.max(0, 1 - (u / f.hu) ** 2));
  const N = 20;
  const stone = 0xd8cdb4;
  for (let i = 0; i < N; i++) {
    const [a, b] = [i, i + 1].map((k) => -Math.cos((k / N) * Math.PI) * f.hu);
    const uv = (u: number, y: number) => [u / 6, y / 6];
    for (const sv of [1, -1]) {
      const v = sv * f.hv;
      // Spandrel, and a stone band following the arch, a little proud of the wall.
      const front = (
        y: (u: number) => number,
        z: (u: number) => number,
        d: number,
        hex: number,
      ) => {
        const quad = [
          at(a, v + d * sv, y(a)),
          at(b, v + d * sv, y(b)),
          at(b, v + d * sv, z(b)),
          at(a, v + d * sv, z(a)),
        ];
        const t = [uv(a, y(a)), uv(b, y(b)), uv(b, z(b)), uv(a, z(a))];
        m.face(sv > 0 ? quad : quad.reverse(), sv > 0 ? t : t.reverse(), 'plaster', hex);
      };
      front(h, () => crown + 0.02, 0, wall);
      front(h, (u) => h(u) + 0.55, 0.08, stone);
      const lip = [
        at(a, v, h(a)),
        at(b, v, h(b)),
        at(b, v + 0.08 * sv, h(b)),
        at(a, v + 0.08 * sv, h(a)),
      ];
      m.face(
        sv > 0 ? lip.reverse() : lip,
        lip.map((_, k) => [k & 1, k >> 1]),
        'plaster',
        stone,
        0.8,
      );
    }
    const vault = [at(a, f.hv, h(a)), at(b, f.hv, h(b)), at(b, -f.hv, h(b)), at(a, -f.hv, h(a))];
    m.face(
      vault.reverse(),
      [
        [0, 2],
        [0.4, 2],
        [0.4, 0],
        [0, 0],
      ],
      'plaster',
      wall,
      0.7,
    );
  }
}
