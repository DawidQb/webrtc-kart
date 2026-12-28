import * as THREE from 'three';
import { mulberry32 } from '../../util/rng';
import type { Track } from '../track';
import { beam, type Masonry } from './masonry';
import { revolve, type FreeGround } from './place';
import type { RoadExtras } from './road';
import type { Sign, Town, TrainRun } from './spec';
import type { RealTerrain } from './terrain';
import type { ShopFront } from './town';
import { paint } from './textures';

/** Street furniture: lamps, poles and wires, signs, level crossings, the railway, bus stops. */
/** (On its own out here: a function remembers all that was at hand where it was written.) */
const running = (trains: { update(time: number): void }[]) => (time: number) => {
  for (const v of trains) v.update(time);
};

export function buildProps(
  m: Masonry,
  t: Track,
  town: Town,
  terrain: RealTerrain,
  extras: RoadExtras,
  fronts: ShopFront[],
  free: FreeGround,
  /** How large the signs are painted. */
  scale = 1,
): { meshes: THREE.Mesh[]; textures: THREE.Texture[]; update(time: number): void } {
  const meshes: THREE.Mesh[] = [];
  const textures: THREE.Texture[] = [];
  const len = t.length;

  // Fence and guardrail posts.
  const postMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  for (const kind of ['steel', 'wood'] as const) {
    const list = extras.posts.filter((p) => p.kind === kind);
    const geo =
      kind === 'steel'
        ? new THREE.BoxGeometry(0.12, 1.4, 0.16).translate(0, 0.02, 0)
        : new THREE.CylinderGeometry(0.075, 0.085, 1.7, 7).translate(0, 0.2, 0);
    const im = new THREE.InstancedMesh(geo, postMat, Math.max(1, list.length));
    im.count = list.length;
    const q = new THREE.Matrix4();
    const c = new THREE.Color(kind === 'steel' ? 0xa4abaf : 0x7d6248);
    list.forEach((p, i) => {
      im.setMatrixAt(i, q.makeRotationY(p.yaw).setPosition(p.x, p.y, p.z));
      im.setColorAt(i, c);
    });
    im.castShadow = true;
    meshes.push(im);
  }

  // Lamps: old-style lanterns in the old town and the park, tall steel ones on the streets.
  const steel = 0x9aa1a5;
  const iron = 0x2a2f31;
  const lantern = (s: number, d: number) => {
    const p = t.pointAt(s, d);
    m.busy.push([p.x, p.z, 0.25]);
    m.goto(p.x, p.z, true);
    m.box(p.x, p.y - 0.4, p.z, [0.34, 1, 0.34], -p.yaw, 'sheet', iron);
    m.box(p.x, p.y + 0.6, p.z, [0.13, 3.3, 0.13], -p.yaw, 'sheet', iron);
    m.box(p.x, p.y + 3.9, p.z, [0.42, 0.55, 0.42], -p.yaw, 'plaster', 0xfff3d0);
    m.box(p.x, p.y + 4.45, p.z, [0.56, 0.14, 0.56], -p.yaw, 'sheet', iron);
  };
  const tall = (s: number, sd: number) => {
    const o = t.wallOffset + 0.7;
    const p = t.pointAt(s, sd * o);
    const e = t.pointAt(s, sd * (o - 2.6));
    m.busy.push([p.x, p.z, 0.15]);
    m.goto(p.x, p.z, true);
    // (Beside a bridge it stands down on the bank.)
    const foot = m.fine ? Math.max(0.6, p.y - terrain.heightAt(p.x, p.z) + 0.3) : 0.6;
    m.box(p.x, p.y - foot, p.z, [0.17, 8.6 + foot, 0.17], -p.yaw, 'sheet', steel);
    beam(m, [p.x, p.y + 8.5, p.z], [e.x, e.y + 8.9, e.z], [0.09, 0.09], 'sheet', steel);
    m.box(e.x, e.y + 8.84, e.z, [0.95, 0.12, 0.34], -p.yaw, 'plaster', 0xe9ecec);
  };
  // Sienkiewicza's lamps: a tall post that ends in a big scroll, with a lantern hanging from it.
  /** An old-style post: a swan's neck over the street with a bell of a lantern under it. */
  const crook = (s: number, sd: number) => {
    const o = t.wallOffset + 0.4;
    const p = t.pointAt(s, sd * o);
    const iron = 0x2c3633;
    m.busy.push([p.x, p.z, 0.25]);
    m.goto(p.x, p.z, true);
    const turned: [number, number][] = [
      [0.24, -0.4],
      [0.24, 0.25],
      [0.17, 0.35],
      [0.19, 0.9],
      [0.1, 1.05],
      [0.07, 3],
      [0.1, 3.05],
      [0.1, 3.15],
      [0.06, 3.2],
      [0.045, 4.9],
    ];
    revolve(m, [p.x, p.z], p.y, turned, 8, 'sheet', iron);
    // `out` metres from the post towards the middle of the street, `h` above the pavement.
    const at = (out: number, h: number) => {
      const q = t.pointAt(s, sd * (o - out));
      return [q.x, p.y + h, q.z];
    };
    const R = 0.62;
    const neck = (k: number) => {
      const a = Math.PI - (k / 9) * Math.PI * 1.05;
      return at(R + Math.cos(a) * R, 4.85 + Math.sin(a) * R * 1.15);
    };
    for (let k = 0; k < 9; k++) beam(m, neck(k), neck(k + 1), [0.06, 0.06], 'sheet', iron);
    // A small curl in the corner of the bow.
    const curl = (k: number) => {
      const [a, r] = [-0.6 + k * 0.8, 0.27 - k * 0.026];
      return at(0.36 + Math.cos(a) * r, 4.72 + Math.sin(a) * r);
    };
    for (let k = 0; k < 7; k++) beam(m, curl(k), curl(k + 1), [0.03, 0.03], 'sheet', iron);
    const [x, , z] = at(R * 2, 0);
    const bell: [number, number][] = [
      [0.3, 4.36],
      [0.24, 4.5],
      [0.1, 4.62],
      [0.05, 4.8],
    ];
    const glass: [number, number][] = [
      [0.02, 4],
      [0.13, 4.06],
      [0.2, 4.2],
      [0.2, 4.37],
    ];
    revolve(m, [x, z], p.y, bell, 8, 'sheet', iron);
    revolve(m, [x, z], p.y, glass, 8, 'plaster', 0xfff3d0);
  };
  const each = (from: number, to: number, step: number, fn: (s: number, i: number) => void) => {
    for (let s = from * len + step / 2, i = 0; s < to * len; s += step, i++) fn(s, i);
  };
  const o = t.wallOffset + 0.5;
  const signs = town.signs.map((s) => signPlace(t, s, free));
  for (const { from, to, step, kind, shift = 0 } of town.lamps)
    each(from, to, step, (s, i) => {
      const sd = i % 2 ? 1 : -1;
      // Not against (or in) a wall: a few metres along, or left out.
      const at = [0, 3, -3, 6, -6].find((ds) => {
        const p = t.pointAt(s + shift + ds, sd * o);
        const sign = signs.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 2.4);
        return !sign && free(p.x, p.z, 0.35);
      });
      if (at === undefined) return;
      if (kind === 'tall') tall(s + at, sd);
      else if (kind === 'crook') crook(s + at, sd);
      else lantern(s + shift + at, sd * o);
    });

  // Concrete poles carrying the low-voltage lines.
  for (const [a, b] of town.poles) {
    let last: PoleSpot | null = null;
    for (const p of polePlaces(t, [a * len, b * len], free)) {
      m.goto(p.x, p.z, true);
      m.busy.push([p.x, p.z, 0.2]);
      m.box(p.x, p.y - 1, p.z, [0.3, 9.4, 0.24], -p.yaw, 'concrete', 0xc6c2b8);
      m.box(p.x, p.y + 7.9, p.z, [1.5, 0.1, 0.1], -p.yaw, 'sheet', 0x6c6f70);
      // (No wires through a house.)
      const from = last;
      const open = [0.2, 0.35, 0.5, 0.65, 0.8].every(
        (f) => !from || free(from.x + (p.x - from.x) * f, from.z + (p.z - from.z) * f, 0.7),
      );
      if (last && open)
        for (const w of [-0.6, 0, 0.6]) {
          // Wires sag: four straight pieces each.
          const [a, b] = [last, p].map((q) => [
            q.x + Math.cos(q.yaw) * w,
            q.y + 8.2 - (w ? 0.16 : -0.1),
            q.z - Math.sin(q.yaw) * w,
          ]);
          for (let k = 0; k < 4; k++) {
            const at = (f: number) =>
              a.map((v, i) => v + (b[i] - v) * f - (i === 1 ? 4 * f * (1 - f) * 0.7 : 0));
            beam(m, at(k / 4), at((k + 1) / 4), [0.025, 0.025], 'sheet', 0x33373a);
          }
        }
      last = p;
    }
  }

  railway(m, town, terrain);
  for (const f of town.crossings) levelCrossing(m, t, f * len, f === town.crossings[0]);
  const boards = buildSigns(m, t, terrain, town, fronts, free, scale);
  meshes.push(...boards.meshes);
  textures.push(...boards.textures);
  for (const [f, sd] of town.busStops) busStop(m, t, f * len, sd, free);
  const trains = town.trains.map((run) => buildTrain(town, terrain, run));
  meshes.push(...trains.map((v) => v.mesh));
  return { meshes, textures, update: running(trains) };
}

export interface PoleSpot {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

/**
 * Where the poles of a line stand: about every 33 m, on whichever side of the road keeps the
 * poles and the wires between them clear of the houses.
 */
export function polePlaces(t: Track, [from, to]: [number, number], free: FreeGround): PoleSpot[] {
  interface Option {
    at: PoleSpot;
    side: number;
    cost: number;
    before: Option | null;
  }
  let row: Option[] = [];
  for (let s = from + 16; s < to; s += 33) {
    const next: Option[] = [];
    for (const side of [-1, 1])
      for (const ds of [0, -5, 5, -10, 10]) {
        const at = t.pointAt(s + ds, side * (t.wallOffset + 1.1));
        const own = Math.abs(ds) * 0.1 + (free(at.x, at.z, 1) ? 0 : 60);
        let best: Option = { at, side, cost: own, before: null };
        if (row.length) best.cost = Infinity;
        for (const b of row) {
          let cost = b.cost + own + (b.side === side ? 0 : 6);
          for (let k = 1; k < 9; k++) {
            const f = k / 9;
            const [x, z] = [b.at.x + (at.x - b.at.x) * f, b.at.z + (at.z - b.at.z) * f];
            if (!free(x, z, 1.4)) cost += 5;
          }
          if (cost < best.cost) best = { at, side, cost, before: b };
        }
        next.push(best);
      }
    row = next;
  }
  const out: PoleSpot[] = [];
  let o = row.length ? row.reduce((a, b) => (b.cost < a.cost ? b : a)) : null;
  for (; o; o = o.before) out.push(o.at);
  return out.reverse();
}

/** The railway: two rails on sleepers along the surveyed track. */
function railway(m: Masonry, town: Town, terrain: RealTerrain): void {
  for (const line of town.map.rails()) {
    for (let i = 0; i < line.length - 2; i += 2) {
      const [ax, az, bx, bz] = line.subarray(i, i + 4);
      const l = Math.hypot(bx - ax, bz - az);
      if (l < 0.5) continue;
      const n = Math.ceil(l / 12);
      const sx = -(bz - az) / l;
      const sz = (bx - ax) / l;
      for (let k = 0; k < n; k++) {
        const p = [k / n, (k + 1) / n].map((f) => {
          const x = ax + (bx - ax) * f;
          const z = az + (bz - az) * f;
          return [x, railHeight(terrain, x, z), z];
        });
        m.goto(p[0][0], p[0][2], true);
        for (const g of [-0.75, 0.75])
          beam(
            m,
            [p[0][0] + sx * g, p[0][1], p[0][2] + sz * g],
            [p[1][0] + sx * g, p[1][1], p[1][2] + sz * g],
            [0.08, 0.16],
            'sheet',
            0x8b8178,
          );
      }
    }
  }
}

const railHeight = (terrain: RealTerrain, x: number, z: number) => terrain.heightAt(x, z) + 0.12;

/** St Andrew's crosses, lights and raised half barriers at a level crossing. */
function levelCrossing(m: Masonry, t: Track, s: number, gates: boolean): void {
  for (const dir of [-1, 1]) {
    const p = t.pointAt(s + dir * 9, -dir * (t.wallOffset + 0.55));
    m.goto(p.x, p.z, true);
    m.box(p.x, p.y - 0.4, p.z, [0.12, 4.1, 0.12], -p.yaw, 'sheet', 0xb9bec1);
    const side = [Math.cos(p.yaw), -Math.sin(p.yaw)];
    for (const k of [-1, 1])
      beam(
        m,
        [p.x - side[0] * 0.55, p.y + 3.2 - k * 0.32, p.z - side[1] * 0.55],
        [p.x + side[0] * 0.55, p.y + 3.2 + k * 0.32, p.z + side[1] * 0.55],
        [0.05, 0.17],
        'plaster',
        0xf5f3ec,
      );
    m.box(p.x, p.y + 2, p.z, [0.62, 0.5, 0.16], -p.yaw, 'sheet', 0x202325);
    if (!gates) continue;
    // The barrier arm, up.
    const q = t.pointAt(s + dir * 7.6, -dir * (t.wallOffset + 0.6));
    m.box(q.x, q.y - 0.2, q.z, [0.5, 1.3, 0.5], -q.yaw, 'sheet', 0xe0b43a);
    for (let k = 0; k < 8; k++)
      beam(
        m,
        [q.x, q.y + 1 + k * 0.75, q.z],
        [q.x, q.y + 1.75 + k * 0.75, q.z],
        [0.12, 0.08],
        'plaster',
        k % 2 ? 0xf3f1ea : 0xc4262e,
      );
  }
}

/** Where along the lap there is room for a bus shelter near `where` (m). */
export function busStopPlace(
  t: Track,
  where: number,
  sd: number,
  free: FreeGround,
): number | undefined {
  const d = sd * (t.wallOffset + 1.7);
  return [0, 6, -6, 12, -12, 20, -20, 30, -30, 42, -42]
    .map((ds) => where + ds)
    .find((v) =>
      [-2.4, 0, 2.4].every((k) => {
        const p = t.pointAt(v + k, d + sd * 0.2);
        return free(p.x, p.z, 1.6);
      }),
    );
}

function busStop(m: Masonry, t: Track, where: number, sd: number, free: FreeGround): void {
  const d = sd * (t.wallOffset + 1.7);
  const s = busStopPlace(t, where, sd, free);
  if (s === undefined) return;
  const p = t.pointAt(s, d);
  const a = -p.yaw + Math.PI / 2; // the long side runs along the road
  const steel = 0x4d5a61;
  const at = (u: number, out: number) => t.pointAt(s + u, d + sd * out);
  const post = (u: number, out: number) => {
    const q = at(u, out);
    m.box(q.x, p.y - 0.4, q.z, [0.09, 2.8, 0.09], a, 'sheet', steel);
  };
  m.goto(p.x, p.z, true);
  m.box(p.x, p.y + 2.4, p.z, [4.4, 0.14, 1.9], a, 'sheet', steel);
  for (const u of [-2, -0.67, 0.67, 2]) post(u, 0.75);
  for (const u of [-2, 2]) post(u, -0.55);
  // Panes between the posts, off the ground.
  const pane = (u: number, out: number, w: number, turn: number) => {
    const q = at(u, out);
    m.pane([q.x, p.y + 0.3, q.z], [w, 1.9, 0.03], turn, 0xa9c3cb);
  };
  for (const u of [-1.335, 0, 1.335]) pane(u, 0.75, 1.24, a);
  pane(-2, 0.1, 1.2, a + Math.PI / 2);
  const b = at(0, 0.4);
  m.box(b.x, p.y + 0.42, b.z, [2.6, 0.07, 0.42], a, 'wood', 0xb08a62);
  for (const u of [-1, 1]) {
    const q = at(u, 0.4);
    m.box(q.x, p.y - 0.2, q.z, [0.08, 0.62, 0.36], a, 'sheet', steel);
  }
}

// --- signs -------------------------------------------------------------------------------------

/** What a sign, a shop board or a building's lettering looks like (letters have no board). */
interface Picture {
  bg?: string;
  fg: string;
  text: string | string[];
  w: number;
  h: number;
}

/**
 * Where a sign stands: as near its place as it is clear of the houses, and so is the view to it.
 * In a street too narrow for it, a smaller one (`size` of the full one) does.
 */
export function signPlace(t: Track, s: Sign, free: FreeGround) {
  for (const size of [1, 0.8, 0.62]) {
    const at = (ds: number, k = 0) =>
      t.pointAt(s.at * t.length + ds, s.side * (t.wallOffset + 0.6 + (size * s.w * (1 + k)) / 2));
    const ds = [0, 4, -4, 8, -8, 12, -12, 17, -17, 23, -23, 30, -30].find((ds) =>
      [0, 4].every((back) =>
        [-1, -0.5, 0, 0.5, 1].every((k) => {
          const p = at(ds - back, k);
          return free(p.x, p.z, 0.25);
        }),
      ),
    );
    if (ds !== undefined || size === 0.62) return { ...at(ds ?? 0), size };
  }
  throw new Error('unreachable');
}

/** Width and height of the boards over the shops (m). */
const SHOP: [number, number] = [5, 0.78];

/**
 * Where the shops on a stretch are, and which of the names each gets. `at` is a point of its front:
 * metres to the right of its middle, out from the wall, and above the floor.
 */
export function shopPlaces(
  t: Track,
  { on, names }: NonNullable<Town['shops']>[number],
  fronts: ShopFront[],
  free: FreeGround,
  signs: { x: number; z: number }[],
  seed: number,
  taken = new Set<ShopFront>(),
) {
  const rnd = mulberry32(seed);
  const used: { x: number; z: number; name: number }[] = [];
  return fronts.flatMap((f) => {
    if (taken.has(f) || f.s < on[0] * t.length || f.s > on[1] * t.length) return [];
    taken.add(f);
    const len = Math.hypot(f.b[0] - f.a[0], f.b[1] - f.a[1]);
    const [dx, dz] = [(f.b[0] - f.a[0]) / len, (f.b[1] - f.a[1]) / len];
    const n = Math.floor(len / 6.2);
    return Array.from({ length: n }, (_, k) => k).flatMap((k) => {
      const pick = Math.floor(rnd() * names.length);
      const awning = rnd();
      if (rnd() < 0.12) return [];
      const mid = (len * (k + 0.5)) / n;
      const at = (u: number, out: number, h: number) => [
        f.a[0] + dx * (mid + u) - dz * out,
        f.y + h,
        f.a[1] + dz * (mid + u) + dx * out,
      ];
      const hw = SHOP[0] / 2;
      // (Not right behind a sign: one could read neither.)
      const [mx, , mz] = at(0, 1.6, 0);
      if (signs.some((q) => Math.hypot(q.x - mx, q.z - mz) < 4.6)) return [];
      // (Nor where the house next door cuts it off.)
      const clear = [-hw, 0, hw].every((u) => {
        const [x, , z] = at(u, 0.14, 0);
        return free(x, z, 0);
      });
      if (!clear) return [];
      // (The same trade never twice within sight, if there are enough of them.)
      const room = (name: number) =>
        Math.min(
          ...used.map((q) =>
            names[q.name][2] === names[name][2] ? Math.hypot(q.x - mx, q.z - mz) : 999,
          ),
          999,
        );
      const order = names.map((_, i) => (pick + i) % names.length);
      const far = Math.max(...order.map(room));
      const name = order.find((i) => room(i) >= Math.min(60, far))!;
      used.push({ x: mx, z: mz, name });
      const [x, , z] = at(0, 1.35, 0);
      /** `d`: how far from the middle of the lap an awning ends. */
      return [{ name, at, awning, d: Math.abs(t.project(x, f.y, z).d) }];
    });
  });
}

function buildSigns(
  m: Masonry,
  t: Track,
  terrain: RealTerrain,
  town: Town,
  fronts: ShopFront[],
  free: FreeGround,
  scale: number,
): { meshes: THREE.Mesh[]; textures: THREE.Texture[] } {
  const SIGNS = town.signs;
  const letters = town.letters ?? [];
  // Shop boards: one picture for each name, whatever the number of shops that carry it.
  const names = (town.shops ?? []).flatMap((s) => s.names);
  const boards = names.map(([bg, fg, text]) => ({ bg, fg, text: [text], w: SHOP[0], h: SHOP[1] }));
  // One picture under the other, in as many columns as keep the texture under 4096 px.
  const RH = 128;
  const W = 512;
  const count = SIGNS.length + letters.length + boards.length;
  const cols = Math.ceil(count / 32);
  const rows = Math.ceil(count / cols);
  /** Where picture `i` is in the texture: the coordinates of a point (u, v) of it. */
  const cell = (i: number, u: number, v: number) => [
    (Math.floor(i / rows) + u) / cols,
    1 - ((i % rows) + 1 - v) / rows,
  ];
  const map = paint(
    W * cols,
    RH * rows,
    (c) =>
      [...SIGNS, ...letters, ...boards].forEach((s: Picture, i) => {
        c.save();
        c.translate(Math.floor(i / rows) * W, 0);
        const y = (i % rows) * RH;
        if (s.bg) {
          c.fillStyle = s.fg;
          c.fillRect(0, y, W, RH);
          c.fillStyle = s.bg;
          c.beginPath();
          c.roundRect(6, y + 5, W - 12, RH - 10, 14);
          c.fill();
        } else {
          // Too faint to be drawn, but it keeps the letters' edges from going dark.
          c.fillStyle = s.fg;
          c.globalAlpha = 0.3;
          c.fillRect(0, y, W, RH);
          c.globalAlpha = 1;
        }
        c.fillStyle = s.fg;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        // Letters keep their shape whatever the board's proportions.
        const squash = (W / RH) * (s.h / s.w);
        const lines = typeof s.text === 'string' ? [s.text] : s.text;
        const line = (RH - 16) / lines.length;
        lines.forEach((text, k) => {
          let size = line * 0.82;
          do c.font = `700 ${(size -= 1)}px system-ui, sans-serif`;
          while (c.measureText(text).width * squash > W - 44);
          c.save();
          c.translate(W / 2, y + 8 + line * (k + 0.54));
          c.scale(squash, 1);
          c.fillText(text, 0, 0);
          c.restore();
        });
        c.restore();
      }),
    { repeat: false, fallback: 0x1d4f91, scale },
  );
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const places = SIGNS.map((s) => signPlace(t, s, free));
  SIGNS.forEach((sign, i) => {
    const p = places[i];
    const s = { ...sign, w: sign.w * p.size, h: sign.h * p.size };
    // Facing the drivers: its right is their right.
    const rx = -Math.cos(p.yaw);
    const rz = Math.sin(p.yaw);
    const corners = [
      [-1, 0],
      [1, 0],
      [1, 1],
      [-1, 1],
    ];
    /** Its corners `back` behind it, in the order of somebody who looks at it from there. */
    const behind = (back: number) =>
      corners.map(([a, b]) => [
        p.x - (rx * a * s.w) / 2 + Math.sin(p.yaw) * back,
        p.y + s.y + b * s.h,
        p.z - (rz * a * s.w) / 2 + Math.cos(p.yaw) * back,
      ]);
    const face = (at: number[][]) => {
      const v = pos.length / 3;
      corners.forEach(([a, b], k) => {
        pos.push(...at[k]);
        uv.push(...cell(i, (a + 1) / 2, b));
      });
      idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
    };
    face(
      corners.map(([a, b]) => [
        p.x + (rx * a * s.w) / 2,
        p.y + s.y + b * s.h,
        p.z + (rz * a * s.w) / 2,
      ]),
    );
    m.goto(p.x, p.z, true);
    if (m.fine) {
      // Streets have their names on both sides of a plate; the back of a road sign is bare.
      const bare = (at: number[][]) =>
        m.face(
          at,
          corners.map(([a, b]) => [((a + 1) * s.w) / 12, (b * s.h) / 6]),
          'sheet',
          0xc3c8ca,
        );
      bare(behind(0.015));
      if (s.w <= 2.5) {
        face(behind(0.125));
        const [a, b, c, d] = behind(0.11);
        bare([b, a, d, c]);
      }
    }
    for (const k of s.w > 2.5 ? [-0.38, 0.38] : [0]) {
      const back = 0.07;
      m.box(
        p.x + rx * k * s.w + Math.sin(p.yaw) * back,
        p.y - 0.8,
        p.z + rz * k * s.w + Math.cos(p.yaw) * back,
        [0.08, s.y + s.h + 0.8, 0.08],
        -p.yaw,
        'sheet',
        0x9ea5a8,
      );
    }
  });
  letters.forEach((s, i) => {
    const row = SIGNS.length + i;
    const y = terrain.heightAt(...(s.ground ?? [s.x, s.z])) + s.up;
    const l = Math.hypot(...s.face);
    const [nx, nz] = s.face.map((v) => v / l);
    // Letters run from the left to the right of somebody looking at the wall.
    const n = s.bend ? 14 : 1;
    for (let k = 0; k <= n; k++) {
      const u = (k / n - 0.5) * s.w;
      const a = s.bend ? u / s.bend : 0;
      const [side, back] = s.bend ? [Math.sin(a) * s.bend, (1 - Math.cos(a)) * s.bend] : [u, 0];
      const x = s.x + nz * side - nx * back;
      const z = s.z - nx * side - nz * back;
      const v = pos.length / 3;
      pos.push(x, y, z, x, y + s.h, z);
      // (Up to its edge, a picture has a line of its neighbour's colour in it.)
      const [du, dv] = m.fine ? [0.02, 0.05] : [0, 0];
      const f = du + (k / n) * (1 - 2 * du);
      uv.push(...cell(row, f, dv), ...cell(row, f, 1 - dv));
      if (k < n) idx.push(v, v + 2, v + 3, v, v + 3, v + 1);
    }
  });
  let first = SIGNS.length + letters.length;
  const taken = new Set<ShopFront>();
  for (const stretch of town.shops ?? []) {
    for (const { name, at, d, awning } of shopPlaces(
      t,
      stretch,
      fronts,
      free,
      places,
      first,
      taken,
    )) {
      const hw = SHOP[0] / 2;
      const row = first + name;
      const v = pos.length / 3;
      // Seen from the street, a is on the left.
      pos.push(...at(-hw, 0.1, 2.72), ...at(hw, 0.1, 2.72));
      pos.push(...at(hw, 0.1, 2.72 + SHOP[1]), ...at(-hw, 0.1, 2.72 + SHOP[1]));
      uv.push(...cell(row, 0, 0), ...cell(row, 1, 0), ...cell(row, 1, 1), ...cell(row, 0, 1));
      idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
      if (awning < 0.55 && d > t.wallOffset + 0.4) {
        const [x, , z] = at(0, 1.35, 0);
        m.goto(x, z, true);
        m.face(
          [at(-hw, 1.3, 2.3), at(hw, 1.3, 2.3), at(hw, 0.05, 2.74), at(-hw, 0.05, 2.74)],
          [
            [0, 0],
            [0.8, 0],
            [0.8, 0.2],
            [0, 0.2],
          ],
          'plaster',
          [0x8c2f2f, 0x2f5d4a, 0xe4dccb, 0x2f3f5c, 0xc2752f][Math.floor(awning * 90) % 5],
        );
      }
    }
    first += stretch.names.length;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(
    g,
    new THREE.MeshLambertMaterial({
      map,
      side: THREE.DoubleSide,
      alphaTest: letters.length ? 0.45 : 0,
    }),
  );
  mesh.name = 'signs';
  mesh.castShadow = true;
  return { meshes: [mesh], textures: [map] };
}

// --- the train ---------------------------------------------------------------------------------

/** A regional electric train, there and back along a stretch of line with a halt on it. */
function buildTrain(
  town: Town,
  terrain: RealTerrain,
  spec: TrainRun,
): {
  mesh: THREE.InstancedMesh;
  update(time: number): void;
} {
  // The longest rail line in the map is the main track.
  const lines = town.map.rails().map((l) => ({ l, n: l.length / 2 }));
  let best: { pts: THREE.Vector3[]; s: number[] } = { pts: [], s: [] };
  for (const { l } of lines) {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i < l.length; i += 2) pts.push(new THREE.Vector3(l[i], 0, l[i + 1]));
    if (pts.length > 1 && pts[0].x > pts[pts.length - 1].x) pts.reverse();
    const s = [0];
    for (let i = 1; i < pts.length; i++) s.push(s[i - 1] + pts[i].distanceTo(pts[i - 1]));
    if (s[s.length - 1] > (best.s[best.s.length - 1] ?? 0)) best = { pts, s };
  }
  const nearest = (x: number, z: number) => {
    let k = 0;
    best.pts.forEach((p, i) => {
      if (Math.hypot(p.x - x, p.z - z) < Math.hypot(best.pts[k].x - x, best.pts[k].z - z)) k = i;
    });
    return best.s[k];
  };
  const from = nearest(...spec.from) + spec.trim[0];
  const to = nearest(...spec.to) - spec.trim[1];
  const halt = nearest(...spec.halt);
  const at = (s: number) => {
    let i = 1;
    while (i < best.s.length - 1 && best.s[i] < s) i++;
    const f = (s - best.s[i - 1]) / (best.s[i] - best.s[i - 1] || 1);
    return best.pts[i - 1].clone().lerp(best.pts[i], f);
  };
  // Each car: a white body with a dark window band and a yellow and blue stripe.
  const CARS = 4;
  const L = 17;
  const parts: [number, number, number, number, number, number, number][] = [
    // w, h, l, x, y, z, colour
    [2.8, 2.7, L - 0.5, 0, 1, 0, 0xf1f1ee],
    [2.84, 0.85, L - 1.6, 0, 2.1, 0, 0x1f262c],
    [2.83, 0.35, L - 0.5, 0, 1.35, 0, 0xf0b51f],
    [2.83, 0.3, L - 0.5, 0, 1.02, 0, 0x24508c],
    [2.3, 0.4, L - 2, 0, 3.7, 0, 0x8d9296],
    [2.2, 0.6, L - 4, 0, 0.4, 0, 0x2d3032],
  ];
  const im = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0),
    new THREE.MeshLambertMaterial({ color: 0xffffff }),
    CARS * parts.length,
  );
  im.name = 'train';
  im.castShadow = true;
  im.frustumCulled = false;
  const c = new THREE.Color();
  for (let k = 0; k < CARS * parts.length; k++)
    im.setColorAt(k, c.setHex(parts[k % parts.length][6]));
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const M = new THREE.Matrix4();
  const local = new THREE.Matrix4();
  const run = to - from - CARS * L;
  const update = (time: number) => {
    // There and back: 60 s each way with a pause at the halt.
    const T = 150;
    const u = (time % T) / T;
    const leg = u < 0.5 ? u * 2 : 2 - u * 2;
    const stop = Math.min(0.9, Math.max(0.1, (halt - from - (CARS * L) / 2) / run));
    const ease = (x: number) => x * x * (3 - 2 * x);
    const pos =
      leg < 0.4
        ? ease(leg / 0.4) * stop
        : leg < 0.6
          ? stop
          : stop + ease((leg - 0.6) / 0.4) * (1 - stop);
    for (let k = 0; k < CARS; k++) {
      const s = from + pos * run + k * L;
      const a = at(s + 2.5);
      const b = at(s + L - 2.5);
      const mid = a.clone().lerp(b, 0.5);
      q.setFromAxisAngle(up, Math.atan2(b.x - a.x, b.z - a.z));
      M.compose(
        new THREE.Vector3(mid.x, railHeight(terrain, mid.x, mid.z), mid.z),
        q,
        new THREE.Vector3(1, 1, 1),
      );
      parts.forEach(([w, h, l, x, y, z], i) => {
        local.makeScale(w, h, l).setPosition(x, y, z);
        im.setMatrixAt(k * parts.length + i, local.premultiply(M));
      });
    }
    im.instanceMatrix.needsUpdate = true;
  };
  update(0);
  return { mesh: im, update };
}
