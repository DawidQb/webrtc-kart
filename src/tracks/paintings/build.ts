import * as THREE from 'three';
import { mulberry32 } from '../../util/rng';
import { Kit } from '../kit';
import { laneTable, side, Soup } from '../soup';
import type { Track } from '../track';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BACKDROP, GROUND, RUNNING } from './brush';
import { swellWeight } from './night';
import { GATE, inside, isHall, type Room, type RoomId } from './rooms';

/** The shell of every room: its ground, its walls (or backdrop), its road and barriers. */

/** How far the land lies above the lowest road of the picture, away from the road (m). */
const LAND: Partial<Record<RoomId, (x: number, z: number) => number>> = {
  starry: (x, z) => 2.5 + 3 * Math.sin(x * 0.045 + 1) * Math.cos(z * 0.05),
  seurat: () => 0,
  grunwald: (x, z) => 1.5 + 1.6 * Math.sin(x * 0.05) * Math.sin(z * 0.06 + 1),
  klimt: (x, z) => 1.2 + 1.2 * Math.sin(x * 0.07) * Math.cos(z * 0.06),
  scream: () => FJORD,
  leonardo: () => 0,
};
/** The water under Munch's bridge. */
export const FJORD = -7;
/** Where a picture's endless ground lies (its walls show it from there on). */
export const LOW: Partial<Record<RoomId, number>> = {
  starry: 1,
  grunwald: 0.6,
  klimt: 0.6,
  scream: FJORD,
};

interface RoadLook {
  road: [number, number];
  /** A stripe along both edges, and the verge beside it. */
  edge: number;
  verge: number;
  rail: 'wall' | 'bars' | 'rope';
  rails: [number, number];
  /** Coloured squares along the edge stripes. */
  squares?: readonly number[];
  /** Lines along which squares run to the beat: how far left of the middle, how wide. */
  running?: readonly (readonly [number, number])[];
}

const ROADS: Record<RoomId, RoadLook> = {
  hall: {
    road: [0x8f2230, 0x8f2230],
    edge: 0xd8a93c,
    verge: 0x7a4a26,
    rail: 'rope',
    rails: [0, 0],
  },
  court: {
    road: [0x27406e, 0x27406e],
    edge: 0xd8a93c,
    verge: 0x7a4a26,
    rail: 'rope',
    rails: [0, 0],
  },
  sculpture: {
    road: [0x8f2230, 0x8f2230],
    edge: 0xd8a93c,
    verge: 0x7a4a26,
    rail: 'rope',
    rails: [0, 0],
  },
  attic: {
    road: [0x9c7a50, 0x8c6a44],
    edge: 0xe8dcc0,
    verge: 0x7a5836,
    rail: 'wall',
    rails: [0x5a3c22, 0x6e4b2c],
  },
  starry: {
    road: [0xc9ad6c, 0xbfa062],
    edge: 0xf0dc8c,
    verge: 0x4a6f58,
    rail: 'wall',
    rails: [0x35589a, 0x5f86bc],
  },
  wave: {
    road: [0xe0bf80, 0xcfa866],
    edge: 0xf6efdc,
    verge: 0x9a7440,
    rail: 'wall',
    rails: [0x274a7e, 0xf6efdc],
  },
  seurat: {
    road: [0xeeddae, 0xe9d5a0],
    edge: 0xfaf3da,
    verge: 0xb9cc6a,
    rail: 'wall',
    rails: [0x3f7f3c, 0x5c9a44],
  },
  grunwald: {
    road: [0x9a7a50, 0x8a6a42],
    edge: 0xb89a68,
    verge: 0x6a5a34,
    rail: 'wall',
    rails: [0x4a3018, 0x5f4022],
  },
  klimt: {
    road: [0x4a3a68, 0x443460],
    edge: 0xe6b84a,
    verge: 0x5a7a34,
    rail: 'wall',
    rails: [0xe0b040, 0x2a2018],
  },
  scream: {
    road: [0xa8714e, 0x8f5a40],
    edge: 0xd8955a,
    verge: 0x7a4c3a,
    rail: 'bars',
    rails: [0xb0683c, 0x8a4c34],
  },
  leonardo: {
    road: [0xfff4d6, 0xfff4d6],
    edge: 0x6a3c1c,
    verge: 0xd8bc84,
    rail: 'wall',
    rails: [0x7a4a24, 0xe8d2a0],
  },
  mondrian: {
    road: [0x8a8f96, 0x8a8f96],
    edge: 0x121212,
    verge: 0xf4f1e8,
    rail: 'wall',
    rails: [0x121212, 0xf4f1e8],
    squares: [0xf4c80f, 0xd21f1a, 0xf4c80f, 0x1b3f9c, 0xf4c80f, 0xf4f1e8],
    running: [
      [5.5, 1],
      [0, 0.6],
      [-5.5, 1],
    ],
  },
};

export interface Site {
  t: Track;
  room: Room;
  k: Kit;
  rnd: () => number;
  /** Height of the ground. */
  ground(x: number, z: number): number;
  /** Distance to the middle of the road. */
  off(x: number, z: number): number;
  /** Circles (x, z, radius) in which something stands. */
  taken: [number, number, number][];
  /** Which way scattered things look, given a random angle (default: that one). */
  turn?(x: number, z: number, any: number): number;
}

/** Work in a frame `into` metres into the room and `d` to the left of the road, facing it. */
export function beside(
  { t, room, k, ground }: Site,
  into: number,
  d: number,
  fn: () => void,
  turn = 0,
) {
  const p = t.pointAt(room.from + into, d);
  k.at(p.x, ground(p.x, p.z), p.z, p.yaw + (Math.sign(d) * Math.PI) / 2 + turn, fn);
}

/** The same, but facing the karts that come. */
export function towards(
  { t, room, k, ground }: Site,
  into: number,
  d: number,
  fn: () => void,
  turn = 0,
) {
  const p = t.pointAt(room.from + into, d);
  k.at(p.x, d ? ground(p.x, p.z) : p.y, p.z, p.yaw + turn, fn);
}

/** Scatter up to `n` things about `r` in radius over the land, clear of the road and each other. */
export function scatter(
  site: Site,
  n: number,
  r: number,
  fn: (x: number, z: number) => void,
  {
    near = 0,
    far = Infinity,
    where,
  }: { near?: number; far?: number; where?: (x: number, z: number) => boolean } = {},
): void {
  const { room, rnd, k, t, taken } = site;
  const xs = room.outline.map((p) => p[0]);
  const zs = room.outline.map((p) => p[1]);
  const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  for (let i = 0, put = 0; i < n * 30 && put < n; i++) {
    const [x, z] = [x0 + rnd() * (x1 - x0), z0 + rnd() * (z1 - z0)];
    if (!inside(room, x, z, r + 1)) continue;
    const d = site.off(x, z);
    if (d < t.wallOffset + r + near || d > far) continue;
    // Nothing stands in the way of the frames.
    if (where && !where(x, z)) continue;
    if (taken.some(([a, b, c]) => Math.hypot(a - x, b - z) < c + r)) continue;
    taken.push([x, z, r]);
    put++;
    const any = rnd() * Math.PI * 2;
    k.at(x, site.ground(x, z), z, site.turn?.(x, z, any) ?? any, () => fn(x, z));
  }
}

/** Keep a place free of scattered things. */
export function keep(site: Site, into: number, d: number, r: number): void {
  const p = site.t.pointAt(site.room.from + into, d);
  site.taken.push([p.x, p.z, r]);
}

const constant = (n: number, value: number): THREE.BufferAttribute => {
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a[i * 3] = value;
  return new THREE.BufferAttribute(a, 3);
};

const smooth = (a: number, b: number, x: number) => {
  const f = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return f * f * (3 - 2 * f);
};

/** What `buildShell` makes: meshes without a material yet. */
export interface Shell {
  site: Site;
  ground: THREE.BufferGeometry;
  walls: THREE.BufferGeometry;
  road: THREE.BufferGeometry;
}

/** How much things at (x, z) go with the swell: an attribute the shader reads. */
export function lifted(t: Track, room: Room, g: THREE.BufferGeometry): THREE.BufferGeometry {
  const p = g.getAttribute('position');
  const a = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    const { s } = t.project(p.getX(i), 0, p.getZ(i));
    let into = t.wrapS(s - room.from);
    if (into > room.length) into = 0;
    a[i] = swellWeight(room, into);
  }
  return g.setAttribute('aLift', new THREE.BufferAttribute(a, 1));
}

/** What is near the road, for all rooms. */
export const nearRoad = (t: Track) => laneTable([t], 48);

export function buildShell(t: Track, room: Room, near = nearRoad(t)): Shell {
  const hall = isHall(room.id);
  const land = LAND[room.id];
  const wall = t.wallOffset;
  const ground = (x: number, z: number): number => {
    if (hall || room.id === 'mondrian') return -0.02;
    if (room.id === 'scream') return FJORD;
    const { d, i, lane } = near(x, z);
    const high = land ? land(x, z) : 0;
    if (!lane) return high;
    const under = lane.py[i] - 0.05;
    const f = smooth(wall + 1.5, wall + 16, d);
    return under + (high - under) * f;
  };
  const site: Site = {
    t,
    room,
    k: new Kit(true),
    rnd: mulberry32(1000 + room.index * 77),
    ground,
    off: (x, z) => near(x, z).d,
    taken: [],
  };

  // The ground, under the road where that is.
  const xs = room.outline.map((p) => p[0]);
  const zs = room.outline.map((p) => p[1]);
  const step = hall ? 8 : 4;
  const [x0, z0] = [Math.min(...xs) - step, Math.min(...zs) - step];
  const nx = Math.ceil((Math.max(...xs) + step - x0) / step) + 1;
  const nz = Math.ceil((Math.max(...zs) + step - z0) / step) + 1;
  const pos = new Float32Array(nx * nz * 3);
  for (let b = 0; b < nz; b++)
    for (let a = 0; a < nx; a++) {
      const [x, z] = [x0 + a * step, z0 + b * step];
      const { d, i, lane } = near(x, z);
      const y = ground(x, z);
      const low = lane && d < wall + 5 && room.id !== 'scream' ? Math.min(y, lane.py[i] - 0.3) : y;
      pos.set([x, hall ? -0.02 : low, z], (b * nx + a) * 3);
    }
  const idx: number[] = [];
  for (let b = 0; b < nz - 1; b++)
    for (let a = 0; a < nx - 1; a++) {
      const v = b * nx + a;
      if (
        ![v, v + 1, v + nx, v + nx + 1].some((q) => inside(room, pos[q * 3], pos[q * 3 + 2], -step))
      )
        continue;
      idx.push(v, v + nx, v + 1, v + 1, v + nx, v + nx + 1);
    }
  const floor = new THREE.BufferGeometry();
  floor.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  floor.setAttribute('color', constant(nx * nz, GROUND));
  floor.setIndex(idx);
  floor.computeVertexNormals();

  return { site, ground: floor, walls: buildWalls(t, room), road: buildRoad(site) };
}

/** Walls and ceiling, seen from inside, with an opening behind each frame. */
function buildWalls(t: Track, room: Room): THREE.BufferGeometry {
  const pos: number[] = [];
  const o = room.outline;
  const mid = o.reduce((m, p) => [m[0] + p[0] / o.length, m[1] + p[1] / o.length], [0, 0]);
  const quad = (a: [number, number], b: [number, number], y0: number, y1: number) => {
    // Turned so that its front looks at the middle of the room.
    const turn = (b[0] - a[0]) * (mid[1] - a[1]) - (b[1] - a[1]) * (mid[0] - a[0]);
    const [p, q] = turn > 0 ? [a, b] : [b, a];
    pos.push(p[0], y0, p[1], q[0], y0, q[1], q[0], y1, q[1]);
    pos.push(p[0], y0, p[1], q[0], y1, q[1], p[0], y1, p[1]);
  };
  const low = isHall(room.id) ? -0.1 : -16;
  const gates = [room.from, room.to].map((s) => t.pointAt(s));
  o.forEach((a, i) => {
    const b = o[(i + 1) % o.length];
    const g = room.gates.findIndex(
      ([u, v, w]) =>
        Math.abs(u * a[0] + v * a[1] + w) < 0.01 && Math.abs(u * b[0] + v * b[1] + w) < 0.01,
    );
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const [ex, ez] = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    // Each wall runs on a little behind the next, so that no hairline shows between them; but one
    // that meets the wall with a gate stops just short of it, not to show in the room beyond.
    const over = (p: readonly number[]) =>
      g < 0 && room.gates.some(([u, v, w]) => Math.abs(u * p[0] + v * p[1] + w) < 0.01)
        ? -0.05
        : 0.15;
    const from: [number, number] = [a[0] - ex * over(a), a[1] - ez * over(a)];
    const to: [number, number] = [b[0] + ex * over(b), b[1] + ez * over(b)];
    if (g < 0) return quad(from, to, low, room.height);
    const c = (gates[g].x - a[0]) * ex + (gates[g].z - a[1]) * ez;
    const at = (u: number): [number, number] => [a[0] + ex * u, a[1] + ez * u];
    quad(from, at(c - GATE.half), low, room.height + 0.5);
    quad(at(c + GATE.half), to, low, room.height + 0.5);
    quad(at(c - GATE.half - 0.1), at(c + GATE.half + 0.1), GATE.height, room.height + 0.5);
    quad(at(c - GATE.half), at(c + GATE.half), low, -0.05);
  });
  for (let i = 1; i < o.length - 1; i++) {
    const [a, b, c] = [o[0], o[i], o[i + 1]];
    // Out over the walls, for the same reason.
    for (const p of [a, b, c])
      pos.push(p[0] + (p[0] - mid[0]) * 0.01, room.height - 0.05, p[1] + (p[1] - mid[1]) * 0.01);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', constant(pos.length / 3, BACKDROP));
  g.computeVertexNormals();
  return g;
}

function buildRoad({ t, room, k }: Site): THREE.BufferGeometry {
  const look = ROADS[room.id];
  const soup = new Soup();
  const hw = t.halfWidth;
  const wall = t.wallOffset;
  const first = Math.floor((room.from / t.length) * t.n);
  const count = Math.ceil((room.length / t.length) * t.n) + 1;
  const at = (i: number) => (first + i) % t.n;
  for (let q = 0; q < count; q++) {
    const [i, j] = [at(q), at(q + 1)];
    const strip = (a: number, b: number, h: number, hex: number) =>
      soup.quad(side(t, i, a, h), side(t, i, b, h), side(t, j, b, h), side(t, j, a, h), hex);
    const parts = 4;
    for (let p = 0; p < parts; p++)
      strip(hw - (p / parts) * 2 * hw, hw - ((p + 1) / parts) * 2 * hw, 0.02, look.road[q % 2]);
    for (const e of [-1, 1]) {
      strip(e * wall, e * hw, 0.015, look.verge);
      const wide = look.squares ? 1 : 0.4;
      const hex = look.squares
        ? look.squares[(Math.floor(q / 2) * (e > 0 ? 5 : 7)) % look.squares.length]
        : look.edge;
      strip(e * hw, e * (hw - wide), 0.035, hex);
      const up = (d: number, a: number, b: number, c: number) =>
        soup.quad(side(t, i, d, a), side(t, j, d, a), side(t, j, d, b), side(t, i, d, b), c);
      if (look.rail === 'wall') {
        const c = look.rails[Math.floor(q / 3) % 2];
        up(e * wall, -0.4, 0.95, c);
        strip(e * wall, e * (wall + 0.35), 0.95, c);
        up(e * (wall + 0.35), -0.4, 0.95, c);
      } else if (look.rail === 'bars') {
        for (const y of [0.45, 0.85, 1.25]) {
          up(e * wall, y, y + 0.17, look.rails[0]);
          strip(e * wall, e * (wall + 0.16), y + 0.17, look.rails[1]);
        }
        // The bridge's side.
        up(e * (wall + 0.2), -0.9, 0.02, look.rails[1]);
        strip(e * wall, e * (wall + 0.2), 0.015, look.verge);
      }
    }
  }
  if (look.rail !== 'wall') {
    const gap = look.rail === 'rope' ? 3.2 : 4;
    const n = Math.floor(room.length / gap);
    for (let q = 0; q < n; q++)
      for (const e of [-1, 1]) {
        const p = t.pointAt(room.from + (q + 0.5) * (room.length / n), e * wall);
        k.at(p.x, p.y, p.z, p.yaw, () => {
          if (look.rail === 'bars') {
            k.box(0.2, 1.5, 0.2, look.rails[1]);
            if (q % 3 === 0) k.box(0.7, 9, 0.7, 0x5a3a34, 0, -9.6);
          } else {
            k.cyl(0.055, 0.055, 1, 6, 0xd8a93c);
            k.cyl(0.22, 0.26, 0.08, 9, 0xb8862c);
            k.cyl(0.02, 0.12, 0.14, 6, 0xf3d27a, 0, 0.98);
          }
        });
        if (look.rail === 'rope' && q < n - 1) {
          // Velvet ropes, hanging a little.
          const s = room.length / n;
          const pts = [0, 0.25, 0.5, 0.75, 1].map((f) => {
            const r = t.pointAt(room.from + (q + 0.5 + f) * s, e * wall);
            return new THREE.Vector3(r.x, r.y + 0.92 - 0.36 * 4 * f * (1 - f), r.z);
          });
          k.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 5, 0.06, 4), 0x9a1f2c);
        }
      }
  }
  const road = soup.geometry();
  if (!look.running) return road;
  const [pos, col]: [number[], number[]] = [[], []];
  look.running.forEach(([d, w], l) => {
    for (let q = 0; q < count; q++) {
      const [i, j] = [at(q), at(q + 1)];
      const [a, b] = [q, q + 1].map((f) => (f * t.length) / t.n);
      const [p0, p1] = [side(t, i, d + w / 2, 0.045), side(t, i, d - w / 2, 0.045)];
      const [p2, p3] = [side(t, j, d - w / 2, 0.045), side(t, j, d + w / 2, 0.045)];
      for (const [p, s] of [
        [p0, a],
        [p1, a],
        [p2, b],
        [p0, a],
        [p2, b],
        [p3, b],
      ] as const) {
        pos.push(...p);
        col.push(RUNNING, s, l);
      }
    }
  });
  const lines = new THREE.BufferGeometry();
  lines.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  lines.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  lines.computeVertexNormals();
  return mergeGeometries([road, lines]);
}
