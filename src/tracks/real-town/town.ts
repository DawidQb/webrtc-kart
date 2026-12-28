import type { Track } from '../track';
import { mulberry32 } from '../../util/rng';
import type { Building } from './map';
import type { LayerName, Masonry } from './masonry';
import { bounds, revolve, squares } from './place';
import {
  clipHalf,
  contains,
  coverOf,
  grow,
  inward,
  joinRow,
  planRoof,
  shown,
  type P2,
  type RoofPlan,
  type Wing,
} from './roof';
import type { Town } from './spec';
import type { RealTerrain } from './terrain';

/**
 * Every building of the town on its real footprint: walls with windows, gable, hip and flat
 * roofs, chimneys, balconies. Shapes and types come from the map; colours are typical ones.
 */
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
  const buildings = town.map.buildings();
  const taken = neighbours(buildings);
  for (const b of buildings) building(m, t, town, terrain, b, rnd, fronts, taken);
  return fronts;
}

/** How wide an outline is, measured across its narrowest way. */
export function thickness(ring: P2[]): number {
  let least = Infinity;
  for (let k = 0; k < 36; k++) {
    const [c, s] = [Math.cos((k * Math.PI) / 36), Math.sin((k * Math.PI) / 36)];
    const v = ring.map(([x, z]) => x * c + z * s);
    least = Math.min(least, Math.max(...v) - Math.min(...v));
  }
  return least;
}

const outline = (b: Building) =>
  Array.from({ length: b.ring.length / 2 }, (_, i): P2 => [b.ring[i * 2], b.ring[i * 2 + 1]]);

/** Does another building by the road stand at the point? */
type Taken = (p: P2, own: Building) => boolean;
function neighbours(buildings: Building[]): Taken {
  const near = squares(
    buildings
      .filter((b) => b.dist < 60)
      .map((b) => {
        const ring = outline(b);
        return { b, ring, box: bounds(ring) };
      }),
  );
  return (p, own) => near(p[0], p[1], 0, ({ b, ring }) => b !== own && contains(ring, p));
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
  for (const u of [-1.02, 1.02]) {
    if (!m.fine) box(u, 0.1, 0.45, [0.04, 0.88, 0.9]);
    else {
      for (const h of [0.12, 0.92]) box(u, h, 0.45, [0.05, 0.06, 0.9]);
      for (let k = 0; k < 4; k++) box(u, 0.1, 0.12 + k * 0.22, [0.035, 0.85, 0.035]);
    }
  }
  m.goto(a[0] + dx * d, a[1] + dz * d);
}

function building(
  m: Masonry,
  t: Track,
  town: Town,
  terrain: RealTerrain,
  given: Building,
  rnd: () => number,
  fronts: ShopFront[],
  taken: Taken,
): void {
  const ring = outline(given);
  // (A lone house 3 m wide is an outbuilding: one storey.)
  const slim = given.type === 'house' && !given.part && thickness(ring) < 4.4;
  const b = slim ? { ...given, floors: 1 } : given;
  const cx = ring.reduce((s, p) => s + p[0], 0) / ring.length;
  const cz = ring.reduce((s, p) => s + p[1], 0) / ring.length;
  m.goto(cx, cz);
  const near = b.dist < 130;
  const heights = ring.map(([x, z]) => terrain.heightAt(x, z));
  const low = Math.min(...heights);
  const high = Math.max(...heights);
  // On a slope, no window goes into the ground on the upper side: a taller plinth below instead.
  const level = Math.max((low + high) / 2, high - 1.1) + 0.1;
  // The wings round a castle's court stand on one level (outbuildings on their own).
  const court = b.castle && town.castle ? terrain.heightAt(...town.castle) + 0.1 : -Infinity;
  const y0 = court > level - 1.5 ? court : level;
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

  const plan: RoofPlan =
    b.roof === 'flat'
      ? { kind: 'flat' }
      : joinRow(planRoof(ring, b.angle, b.roof === 'hip'), (p) => taken(p, b));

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
      [f0, f1] = [0, 1],
    ) => {
      // From f0 to f1 along the wall, seen from outside.
      const at = (f: number) => [q[0] + (p[0] - q[0]) * f, q[1] + (p[1] - q[1]) * f];
      const [u, v] = [at(f0), at(f1)];
      m.face(
        [
          [u[0], ya, u[1]],
          [v[0], ya, v[1]],
          [v[0], yb, v[1]],
          [u[0], yb, u[1]],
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
    };
    // The plinth, down into the ground.
    if (!b.gate) {
      const pl = b.type === 'house' || b.type === 'tenement' || b.type === 'public';
      // Where the ground falls away by a whole storey, the cellar has windows too.
      const ground = Math.max(
        ...[0, 0.5, 1].map((f) =>
          terrain.heightAt(p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f),
        ),
      );
      const windows = s.layer === 'house' || s.layer === 'public' || s.layer === 'tenement';
      const cellar = windows && len > s.bay * 0.62 && base - ground > s.floor - 0.15;
      const foot = cellar ? base - s.floor : base;
      const n = Math.max(1, Math.round(len / s.bay));
      if (cellar) quad(foot, base, s.layer, [0, n / s.tile[0], 0, 1 / s.tile[1]]);
      quad(low - 1.2, foot, 'concrete', [0, len / 4, 0, 0.6], pl ? 0xa59d90 : 0xb5b2aa);
    }
    if (b.type === 'block' && m.flats) {
      const { angle, floors } = b;
      m.flats({ ring, angle, hex: wall, from: q, to: p, base, top, floor: s.floor, floors });
      continue;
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
    // (Not where windows are cut into the wall itself: it would cover them.)
    if (plain && (!m.fine || b.type === 'church'))
      quad(base + clear, top, 'plaster', [0, len / 6, 0, (top - base) / 6]);
    if (b.type === 'church' && near && len > 2) churchWindows(m, p, q, base, top - base);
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
      const out: number[] = [];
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
            if (taken([x, z], b)) return false;
            return Math.abs(pr.d) > t.wallOffset + 0.1 || base + s.floor > t.groundHeight(pr) + 3.4;
          });
          if (free) out.push(k);
        }
      const vy = (k: number) => k / tv;
      if (b.gate) quad(base + clear, top, layer, [0, bn / tu, vy(clear / s.floor), vy(b.floors)]);
      else if (layer === 'blockPlain' && !from && Math.abs(len / bn - 3.6) > 0.4) {
        // Windows keep their size: plain wall on either side of them.
        const half = Math.min(0.5, (bn * 3.6) / len / 2);
        const roof = base + b.floors * s.floor;
        for (const [f0, f1] of [
          [0, 0.5 - half],
          [0.5 + half, 1],
        ])
          if (f1 - f0 > 0.01)
            quad(base, roof, 'plaster', [0, ((f1 - f0) * len) / 6, 0, 1], wall, [f0, f1]);
        quad(base, roof, layer, [w0 / tu, w0 / tu + bn / tu, 0, vy(b.floors)], wall, [
          0.5 - half,
          0.5 + half,
        ]);
      } else if (b.floors > from) {
        m.ways = out;
        quad(base + from * s.floor, base + b.floors * s.floor, layer, [
          w0 / tu,
          w0 / tu + bn / tu,
          vy(from + (from ? 1 : 0)),
          vy(b.floors + (from ? 1 : 0)),
        ]);
      }
      m.ways = [];
      for (const k of out)
        for (let f = 1; f < b.floors; f++)
          balcony(m, q, p, ((k + 0.5) / bays) * len, base + f * s.floor);
      if (top > base + b.floors * s.floor + 0.05)
        quad(base + b.floors * s.floor, top, 'plaster', [0, len / 6, 0, 0.1]);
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

  if (b.type === 'shed' && near) garage(m, t, ring, base, Math.min(top - base, 2.6), b.look);
  if (b.gate && plan.kind === 'wings') archway(m, frame(plan.wings[0]), y0, wall);

  // Roof.
  if (plan.kind === 'flat') {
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
    if (near && (b.type === 'block' || b.type === 'public') && !(b.type === 'block' && m.flats)) {
      // Lift housings and vents, on the roof even if it is not a plain rectangle.
      const [ux, uz] = [Math.cos(b.angle), Math.sin(b.angle)];
      const along = ring.map(([x, z]) => Math.abs((x - cx) * ux + (z - cz) * uz));
      const hu = Math.max(...along);
      m.goto(cx, cz, true);
      for (let k = -1; k <= 1; k++)
        if (contains(ring, [cx + ux * hu * 0.55 * k, cz + uz * hu * 0.55 * k]))
          m.box(
            cx + ux * hu * 0.55 * k,
            top,
            cz + uz * hu * 0.55 * k,
            [2.2, 1.7, 1.4],
            b.angle,
            'plaster',
            0xd8d2c6,
          );
      m.goto(cx, cz);
    }
    m.roof?.({ b, ring, plan, top: top + parapet - 0.3, pitch: 0, hex: roof });
    return;
  }
  const half = plan.kind === 'wings' ? Math.max(...plan.wings.map((w) => w.half)) : plan.half;
  const pitch = Math.min(s.pitch, (b.type === 'church' ? 9 : 6) / Math.max(1, half));
  const look: RoofLook = {
    top,
    pitch,
    over: b.part ? Math.min(0.35, s.eaves) : s.eaves,
    layer: !palace && (red || b.look % 3) && b.type !== 'shed' ? 'tiles' : 'sheet',
    hex: roof,
    house: b.dist < 60 ? (p) => taken(p, b) : null,
    board: b.dist > 260 ? null : [0xe9e6de, 0x5a4030, 0x6d6e70, 0xefece4][b.look % 4],
  };
  if (plan.kind === 'tent') {
    // (Its outline is a simpler one: over any corner left out, the wall must not come through.)
    const sides = plan.ring.map((_, i) => inward(plan.ring, i));
    const out = ring.map(([x, z]) => Math.min(...sides.map(([a, b, c]) => a * x + b * z + c)));
    look.top += Math.min(0.6, Math.max(0, -Math.min(...out))) * pitch;
  }
  m.roof?.({ b, ring, plan, top: look.top, pitch, hex: roof });
  if (plan.kind === 'tent') tentRoof(m, plan.ring, look, plan.party);
  else if (plan.kind === 'skirt') skirtRoof(m, plan, look);
  else
    for (const w of plan.wings) {
      const others = plan.wings.filter((v) => v !== w);
      wingRoof(m, w, others, look, [
        log ? 'wood' : 'plaster',
        b.type === 'house' && b.look % 5 === 0 ? 0x8a6a4a : wall,
      ]);
      // An attic window in the gable.
      const rise = pitch * w.half;
      if (near && rise > 2.2 && b.type !== 'church')
        w.ends.forEach((end, k) => {
          if (end !== 'gable') return;
          const [p, q] = k ? [w.corners[1], w.corners[2]] : [w.corners[3], w.corners[0]];
          if (Math.hypot(q[0] - p[0], q[1] - p[1]) < 2.5) return;
          // (The one in the biggest of the gables in one wall is enough.)
          const mid: P2 = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
          if (others.some((v) => v.half > w.half && coverOf(v, mid) > 1)) return;
          m.goto(cx, cz, true);
          pane(m, p, q, 0.5, top + 0.35, [0.9, 1.06]);
          m.goto(cx, cz);
        });
    }
  if (b.dist > 260) return;
  m.goto(cx, cz, true);
  if (plan.kind !== 'wings') return;
  const { mx, mz, ux, uz, hu, hv } = frame(plan.wings[0]);
  if (b.type === 'church' && near && hv > 2.5) {
    const u = hu * 0.45;
    turret(m, mx + u * ux, top + pitch * hv, mz + u * uz, Math.atan2(uz, ux), 0x5e6b62);
  }
  // Dormers along the roof of the gate wing.
  if (b.castle && !palace)
    for (let u = -hu + 3; u < hu - 2; u += 5.5)
      for (const sv of [1, -1]) {
        const v = sv * hv * 0.55;
        const [x, z] = [mx + u * ux - v * uz, mz + u * uz + v * ux];
        const y = top + pitch * hv * 0.45;
        m.box(x, y - 0.5, z, [1.5, 1.35, 1.6], b.angle, 'plaster', 0x4a3a30);
        m.box(x, y + 0.85, z, [1.9, 0.12, 2], b.angle, 'tiles', roof);
      }
  // Chimneys through the ridge.
  if (b.type !== 'shed' && b.type !== 'church' && hv > 2) {
    const count = palace ? Math.round(hu / 3) : b.type === 'tenement' && hu > 7 ? 2 : 1;
    for (let k = 0; k < count; k++) {
      const u = palace
        ? ((k + 0.5) / count - 0.5) * 2 * hu
        : (rnd() * 0.5 + (k ? 0.15 : -0.65)) * Math.max(0, hu - (b.roof === 'hip' ? hv : 1));
      const v = (rnd() - 0.5) * 1.4;
      const x = mx + u * ux - v * uz;
      const z = mz + u * uz + v * ux;
      const y = top + pitch * (hv - Math.abs(v));
      const a = Math.atan2(uz, ux);
      const brick = palace || b.look % 2 ? 0x9a5a44 : 0xd2cabb;
      if (m.roof && !palace) continue;
      m.box(x, y - 0.6, z, [0.75, 1.9, 0.55], a, 'stone', brick, 1.6);
      m.box(x, y + 1.3, z, [0.95, 0.12, 0.75], a, 'concrete', 0x8c8880);
    }
  }
}

/** A wing's own frame: its middle, the direction of its ridge, half its length and width. */
function frame({ corners: [a, b, c, d], half }: Wing) {
  const [e0, e1] = [
    [(a[0] + d[0]) / 2, (a[1] + d[1]) / 2],
    [(b[0] + c[0]) / 2, (b[1] + c[1]) / 2],
  ];
  const l = Math.hypot(e1[0] - e0[0], e1[1] - e0[1]) || 1;
  return {
    mx: (e0[0] + e1[0]) / 2,
    mz: (e0[1] + e1[1]) / 2,
    ux: (e1[0] - e0[0]) / l,
    uz: (e1[1] - e0[1]) / l,
    hu: l / 2,
    hv: half,
  };
}

interface RoofLook {
  /** The top of the walls. */
  top: number;
  pitch: number;
  /** How far the eaves stand out. */
  over: number;
  layer: LayerName;
  hex: number;
  /** Does another house stand at the point? */
  house: ((p: P2) => boolean) | null;
  /** The colour of the boards along the edges. */
  board: number | null;
}

/** One repeat of the roof tiles (m). */
const TILES = 3.4;

/** A board under a roof's edge, from a to b. */
function edgeBoard(m: Masonry, a: number[], b: number[], hex: number | null): void {
  if (hex === null) return;
  m.face(
    [
      [b[0], b[1] - 0.24, b[2]],
      [a[0], a[1] - 0.24, a[2]],
      // (Right up to the tiles: the sun would shine through the narrowest gap.)
      a,
      b,
    ],
    [
      [0, 0],
      [0.3, 0],
      [0.3, 0.03],
      [0, 0.03],
    ],
    'plaster',
    hex,
  );
}

/** Two slopes on level eaves, with gable walls or hips at the ends. */
function wingRoof(
  m: Masonry,
  w: Wing,
  others: Wing[],
  o: RoofLook,
  [walls, tone]: [LayerName, number],
): void {
  const { mx, mz, ux, uz, hu, hv } = frame(w);
  const c = w.corners;
  const up = o.top + 0.03;
  /** A point of the roof: u along the ridge from the middle, v from it (towards c0 → c1). */
  const at = (u: number, v: number): number[] => {
    const f = (u + hu) / (2 * hu);
    const [p, q] = v < 0 ? [c[3], c[2]] : [c[0], c[1]];
    const l = (Math.hypot(q[0] - p[0], q[1] - p[1]) || 1) * (v < 0 ? -1 : 1);
    const over = Math.max(0, Math.abs(v) - hv);
    // (No house is quite square: from the ridge to the eaves as they really run.)
    const k = Math.min(1, Math.abs(v) / hv);
    const [rx, rz] = [mx + u * ux, mz + u * uz];
    return [
      rx + (p[0] + (q[0] - p[0]) * f - rx) * k + ((q[1] - p[1]) / l) * over,
      up + (hv - Math.abs(v)) * o.pitch,
      rz + (p[1] + (q[1] - p[1]) * f - rz) * k - ((q[0] - p[0]) / l) * over,
    ];
  };
  const run = Math.hypot(1, o.pitch) / TILES;
  /** A piece of the slope: at u0 and u1 of its lower edge v, and of its upper edge w. */
  const piece = (u0: number, u1: number, v: number, t0: number, t1: number, w: number) => {
    const p = [at(u1, v), at(u0, v), at(t0, w), at(t1, w)];
    if (v + w < 0) p.reverse();
    // Measured from the eaves, so that wings in one plane share their rows of tiles.
    const uv = p.map(([x, y, z]) => [
      (x * ux + z * uz) / TILES,
      ((o.over + (y - up) / o.pitch) * Math.hypot(1, o.pitch)) / TILES,
    ]);
    m.face(p, uv, o.layer, o.hex);
  };
  const ends = [0, 1].map((k) => {
    const end = w.ends[k];
    const past = end === 'open' || end === 'party' ? 0 : o.over;
    // Where the edge up a gable shows, on either side of the ridge (from the eaves up).
    const rakes = [1, -1].map((sv) =>
      end === 'gable'
        ? shown(
            others,
            (f) => {
              const [x, , z] = at(k ? hu : -hu, sv * hv * (1 - f));
              return [x, z];
            },
            (f) => f * hv,
          )
        : [],
    );
    return { end, past, rakes, sign: k ? 1 : -1 };
  });
  for (const [side, sv] of [1, -1].entries()) {
    // (Where another house stands against the wall, there is no room for eaves.)
    const next = Array.from({ length: o.house ? 12 : 0 }, (_, i) => {
      const [x, , z] = at(((2 * i + 1) / 12 - 1) * hu, sv * (hv + 0.4));
      return o.house!([x, z]);
    });
    const eaves = shown(
      others,
      (f) => {
        const [x, , z] = at((2 * f - 1) * hu, sv * hv);
        return [x, z];
      },
      (f) => (next[Math.floor(f * 12)] ? -9 : 0),
    );
    const whole = ([[a, b] = [1, 0], ...more]: [number, number][]) => !more.length && !a && b === 1;
    const outer = sv * (hv + o.over);
    const tips = ends.map(({ end, past, sign }) => {
      const low = sign * (hu + past);
      const high = end === 'hip' ? sign * (hu - Math.min(hv, hu - 0.02)) : low;
      return { low, high };
    });
    if (whole(eaves) && ends.every((e) => e.end !== 'gable' || whole(e.rakes[side]))) {
      piece(tips[0].low, tips[1].low, outer, tips[0].high, tips[1].high, 0);
      const [p, q] = [at(tips[0].low, outer), at(tips[1].low, outer)];
      edgeBoard(m, ...(sv > 0 ? ([p, q] as const) : ([q, p] as const)), o.board);
    } else {
      // What is over the walls, and of what stands out only the parts that show. (A hand's
      // breadth inside the wall: those of two wings are never quite in line.)
      const in_ = Math.min(0.35, hv / 3);
      const hip = ends.map((e, k) => (e.end === 'hip' ? tips[k].high : e.sign * hu));
      const low = ends.map((e, k) => (e.end === 'hip' ? tips[k].low : e.sign * hu));
      const mix = (k: number, v: number) =>
        low[k] + (hip[k] - low[k]) * (1 - v / (ends[k].end === 'hip' ? hv + o.over : hv));
      piece(mix(0, hv - in_), mix(1, hv - in_), sv * (hv - in_), hip[0], hip[1], 0);
      for (const [f0, f1] of eaves) {
        const [u0, u1] = [f0, f1].map((f) => (2 * f - 1) * hu);
        const [p0, p1] = [f0 ? u0 : low[0], f1 < 1 ? u1 : low[1]];
        const [q0, q1] = [f0 ? u0 : mix(0, hv - in_), f1 < 1 ? u1 : mix(1, hv - in_)];
        piece(p0, p1, outer, q0, q1, sv * (hv - in_));
        const [p, q] = [at(p0, outer), at(p1, outer)];
        edgeBoard(m, ...(sv > 0 ? ([p, q] as const) : ([q, p] as const)), o.board);
      }
      for (const [k, { rakes, sign }] of ends.entries()) {
        const corner = eaves.some(([f0, f1]) => (k ? f1 === 1 : !f0)) ? hv + o.over : hv;
        for (const [f0, f1] of rakes[side]) {
          const [a, b] = [sign * hu, sign * (hu + o.over)].sort((c, d) => c - d);
          const v0 = f0 ? hv * (1 - f0) : corner;
          piece(a, b, sv * v0, a, b, sv * hv * (1 - f1));
          if (f0) continue;
          const [p, q] = [at(a, sv * corner), at(b, sv * corner)];
          edgeBoard(m, ...(sv > 0 ? ([p, q] as const) : ([q, p] as const)), o.board);
        }
      }
    }
    for (const [k, { rakes, sign }] of ends.entries())
      for (const [f0, f1] of rakes[side]) {
        const u = sign * (hu + o.over);
        const low = eaves.some(([g0, g1]) => (k ? g1 === 1 : !g0)) ? hv + o.over : hv;
        const p = at(u, sv * (f0 ? hv * (1 - f0) : low));
        const q = at(u, sv * hv * (1 - f1));
        edgeBoard(m, ...(sv * sign > 0 ? ([p, q] as const) : ([q, p] as const)), o.board);
      }
  }
  for (const [k, { end, sign }] of ends.entries()) {
    if (end === 'open') continue;
    if (end === 'hip') {
      const u = sign * (hu + o.over);
      const [p, q] = [at(u, sign * (hv + o.over)), at(u, -sign * (hv + o.over))];
      const l = (2 * (hv + o.over)) / TILES;
      m.face(
        [p, q, at(sign * (hu - Math.min(hv, hu - 0.02)), 0)],
        [
          [0, 0],
          [l, 0],
          [l / 2, (hv + o.over) * run],
        ],
        o.layer,
        o.hex,
      );
      edgeBoard(m, q, p, o.board);
      continue;
    }
    const [e, f] = k ? [c[2], c[1]] : [c[0], c[3]];
    const l = Math.hypot(e[0] - f[0], e[1] - f[1]);
    m.face(
      [
        // (A little down over the wall: no light between the two.)
        [e[0], o.top - 0.03, e[1]],
        [f[0], o.top - 0.03, f[1]],
        [(e[0] + f[0]) / 2, up + hv * o.pitch - 0.03, (e[1] + f[1]) / 2],
      ],
      [
        [0, 0],
        [l / 6, 0],
        [l / 12, (hv * o.pitch) / 6],
      ],
      walls,
      tone,
    );
  }
}

/** A convex outline with a slope up from every wall. */
function tentRoof(m: Masonry, ring: P2[], o: RoofLook, party?: boolean[]): void {
  const outer = grow(ring, o.over, party);
  const sides = ring.map((_, i) => inward(ring, i));
  const run = Math.hypot(1, o.pitch) / TILES;
  sides.forEach(([a, b, c], i) => {
    let piece = outer;
    sides.forEach(([e, f, g], k) => {
      if (k !== i && piece.length) piece = clipHalf(piece, e - a, f - b, g - c);
    });
    const deep = (x: number, z: number) => a * x + b * z + c;
    if (piece.length > 2)
      m.cap(
        piece,
        (x, z) => o.top + 0.03 + o.pitch * deep(x, z),
        (x, z) => [(b * x - a * z) / TILES, (deep(x, z) + o.over) * run],
        o.layer,
        o.hex,
      );
    const [p, q] = [outer[i], outer[(i + 1) % outer.length]];
    const y = o.top - o.over * o.pitch + 0.03;
    if (!party?.[i]) edgeBoard(m, [p[0], y, p[1]], [q[0], y, q[1]], o.board);
  });
}

/** A steep edge all round and a flat middle, for outlines that no ridge would fit. */
function skirtRoof(m: Masonry, plan: RoofPlan & { kind: 'skirt' }, o: RoofLook): void {
  const { ring, top: inner, half: deep, party } = plan;
  const outer = grow(ring, o.over, party);
  const low = o.top - o.over * o.pitch + 0.03;
  const high = o.top + deep * o.pitch + 0.03;
  const run = ((deep + o.over) * Math.hypot(1, o.pitch)) / TILES;
  outer.forEach((p, i) => {
    const j = (i + 1) % outer.length;
    const q = outer[j];
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    const along = (r: P2) => ((r[0] - p[0]) * (q[0] - p[0]) + (r[1] - p[1]) * (q[1] - p[1])) / l;
    m.face(
      [
        [q[0], low, q[1]],
        [p[0], low, p[1]],
        [inner[i][0], high, inner[i][1]],
        [inner[j][0], high, inner[j][1]],
      ],
      [
        [l / TILES, 0],
        [0, 0],
        [along(inner[i]) / TILES, run],
        [along(inner[j]) / TILES, run],
      ],
      o.layer,
      o.hex,
    );
    if (!party?.[i]) edgeBoard(m, [p[0], low, p[1]], [q[0], low, q[1]], o.board);
  });
  m.cap(
    inner,
    () => high,
    (x, z) => [x / 8, z / 8],
    'bitumen',
    0x77766f,
  );
}

/** A window in a white frame on the wall p → q of a footprint, `at` (0..1) along it. */
function pane(m: Masonry, p: P2, q: P2, at: number, y: number, [w, h]: [number, number]): void {
  const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
  const [dx, dz] = [(q[0] - p[0]) / len, (q[1] - p[1]) / len];
  const [x, z] = [p[0] + (q[0] - p[0]) * at, p[1] + (q[1] - p[1]) * at];
  m.box(x, y, z, [w + 0.25, h + 0.24, 0.12], Math.atan2(dz, dx), 'plaster', 0xf0efe9);
  const on = (u: number, up: number) => [x + dx * u + dz * 0.075, y + up, z + dz * u - dx * 0.075];
  m.face(
    [on(w / 2, 0.12), on(-w / 2, 0.12), on(-w / 2, 0.12 + h), on(w / 2, 0.12 + h)],
    [
      [0.31, 0.85],
      [0.33, 0.85],
      [0.33, 0.87],
      [0.31, 0.87],
    ],
    'industrial',
    0xffffff,
  );
}

/** Tall round-headed windows in stone frames along a church's wall p → q. */
function churchWindows(m: Masonry, p: P2, q: P2, y: number, high: number): void {
  const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
  const [dx, dz] = [(q[0] - p[0]) / len, (q[1] - p[1]) / len];
  const n = Math.max(1, Math.round(len / 3.6));
  const arch = (u: number, w: number, y0: number, y1: number, out: number, hex: number) => {
    const at = (a: number, h: number) => [
      p[0] + dx * (u + a) + dz * out,
      h,
      p[1] + dz * (u + a) - dx * out,
    ];
    const ring = [at(-w, y0), at(w, y0)];
    for (let k = 0; k <= 8; k++) {
      const a = (k / 8) * Math.PI;
      ring.push(at(Math.cos(a) * w, y1 + Math.sin(a) * w));
    }
    const glass = hex === 0xffffff;
    m.face(
      ring.reverse(),
      ring.map((_, k) => (glass ? [0.31 + (k % 3) * 0.004, 0.85 + (k % 2) * 0.01] : [k / 20, 0])),
      glass ? 'industrial' : 'plaster',
      hex,
    );
  };
  m.goto(p[0], p[1], true);
  for (let k = 0; k < n; k++) {
    const u = ((k + 0.5) / n) * len;
    const w = Math.min(0.62, (len / n) * 0.22);
    arch(u, w + 0.16, y + high * 0.3, y + high * 0.68, 0.04, 0xd9cfb8);
    arch(u, w, y + high * 0.32, y + high * 0.68, 0.07, 0xffffff);
    for (const f of [0.45, 0.58])
      m.box(
        p[0] + dx * u + dz * 0.08,
        y + high * f,
        p[1] + dz * u - dx * 0.08,
        [w * 2, 0.06, 0.05],
        Math.atan2(dz, dx),
        'sheet',
        0x4a4338,
      );
  }
}

/** A ridge turret with a small bell stage, a pointed cap and a cross. */
function turret(m: Masonry, x: number, y: number, z: number, a: number, roof: number): void {
  m.box(x, y - 0.8, z, [1.5, 2.1, 1.5], a, 'plaster', 0xefe9da);
  for (const [u, v] of [
    [0.6, 0.6],
    [0.6, -0.6],
    [-0.6, 0.6],
    [-0.6, -0.6],
  ]) {
    const [c, s] = [Math.cos(a), Math.sin(a)];
    m.box(x + u * c - v * s, y + 1.3, z + u * s + v * c, [0.18, 0.9, 0.18], a, 'wood', 0x6b4a34);
  }
  const cap = [
    [1.05, 2.2],
    [0.62, 2.9],
    [0.2, 3.6],
    [0.02, 4.7],
  ] as [number, number][];
  revolve(m, [x, z], y, [[0, 2.15], ...cap], 8, 'sheet', roof);
  m.box(x, y + 4.6, z, [0.07, 1, 0.07], a, 'sheet', 0xcaa94a);
  m.box(x, y + 5.2, z, [0.5, 0.07, 0.07], a, 'sheet', 0xcaa94a);
}

/** Garage doors along the longest wall by the road, small windows in the others. */
function garage(m: Masonry, t: Track, ring: P2[], y: number, high: number, look: number): void {
  const walls = ring.map((p, i) => {
    const q = ring[(i + 1) % ring.length];
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const [x, z] = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    const c = t.pointAt(t.project(x, y, z).s, 0);
    const faces = (c.x - x) * (q[1] - p[1]) - (c.z - z) * (q[0] - p[0]) > 0;
    return { p, q, len, score: len * (faces ? 1.6 : 1) };
  });
  const front = walls.reduce((a, b) => (b.score > a.score ? b : a));
  m.goto(ring[0][0], ring[0][1], true);
  const paint = [0x6f7d6a, 0x7a5a44, 0x8b8f92, 0x4f6272, 0x9a8f78][look % 5];
  for (const w of walls) {
    const [dx, dz] = [(w.q[0] - w.p[0]) / w.len, (w.q[1] - w.p[1]) / w.len];
    if (w !== front) {
      if (w.len > 2.4) pane(m, w.p, w.q, 0.5, y + high * 0.5, [0.7, 0.5]);
      continue;
    }
    if (w.len < 1.6) continue;
    const n = Math.max(1, Math.floor(w.len / 3.3));
    const wide = Math.min(2.5, w.len - 0.5);
    const h = Math.min(2.1, high - 0.3);
    for (let k = 0; k < n; k++) {
      const u = ((k + 0.5) / n) * w.len;
      const at = (out: number) => [w.p[0] + dx * u + dz * out, w.p[1] + dz * u - dx * out];
      const [fx, fz] = at(0.02);
      const [x, z] = at(0.05);
      const a = Math.atan2(dz, dx);
      m.box(fx, y - 0.3, fz, [wide + 0.24, h + 0.42, 0.1], a, 'concrete', 0xcfcbc0);
      m.box(x, y - 0.3, z, [wide, h + 0.3, 0.1], a, 'sheet', paint);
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
