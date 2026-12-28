import * as THREE from 'three';
import type { FreeGround } from '../real-town/place';
import { contains } from '../real-town/roof';
import { paint } from '../real-town/textures';
import type { Track } from '../track';
import { hash } from './relief';
import { lapFinder, type HdMasonry } from './masonry';
import {
  CANOPIES,
  FENCES,
  FLOWERBEDS,
  LOW_LAMPS,
  NOISE_BARRIERS,
  TALL_LAMPS,
} from './roadside-map';
import type { At, Things } from './traffic';

/**
 * What stands beside the neighbouring streets: their lamps, noise barriers and fences, petrol
 * stations and flowerbeds, all where the map has them.
 */

type P2 = [x: number, z: number];

const STEEL = 0x8f979b;
const DARK = 0x3a4045;

/** Corners x, z, x, z… in pairs. */
const pairs = (line: number[]): P2[] =>
  Array.from({ length: line.length / 2 }, (_, i) => [line[i * 2], line[i * 2 + 1]]);

/** Points along a line about `step` metres apart, its corners among them. */
function along(line: P2[], step: number): P2[] {
  const out: P2[] = [line[0]];
  for (let i = 0; i + 1 < line.length; i++) {
    const [[ax, az], [bx, bz]] = [line[i], line[i + 1]];
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / step));
    for (let k = 1; k <= n; k++) out.push([ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n]);
  }
  return out;
}

/** What is given in metres to the right, up and out of a point, looking along (ox, oz). */
const from =
  ([x, z]: P2, y: number, [ox, oz]: P2): At =>
  (r, u, out) => [x + oz * r + ox * out, y + u, z - ox * r + oz * out];

/** Fascia, stripe on it, and pumps. */
const LOOKS = {
  red: [0xf2f2f0, 0xd0202a, 0xd0202a],
  blue: [0x1f4f9a, 0xf2f2f0, 0x1f4f9a],
  green: [0x1d7a3c, 0xf0d43a, 0xf0f1ee],
  yellow: [0xf3c61d, 0xc9242b, 0xf3c61d],
} as const;

/** A roof on posts with pumps under it, or the bays of a car wash. */
function canopy(
  m: HdMasonry,
  o: Things,
  { corners, look, wash = false }: (typeof CANOPIES)[number],
  ground: (x: number, z: number) => number,
): void {
  const [a, b, c] = pairs(corners);
  const [w, d] = [Math.hypot(b[0] - a[0], b[1] - a[1]), Math.hypot(c[0] - b[0], c[1] - b[1])];
  const mid: P2 = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2];
  // The long way is to the right.
  const [long, deep, e] =
    w > d ? [w, d, [b[0] - a[0], b[1] - a[1]]] : [d, w, [c[0] - b[0], c[1] - b[1]]];
  const out: P2 = [-e[1] / long, e[0] / long];
  const feet = [a, b, c, mid].map((p) => ground(...p));
  const y = Math.max(...feet);
  const low = Math.min(...feet) - y - 0.4;
  const at = from(mid, y, out);
  const [fascia, stripe, pump] = LOOKS[look];
  o.goto(...mid);
  const [hl, hd] = [long / 2, deep / 2];
  const under = wash ? 3.1 : 4.7;
  const high = wash ? 0.55 : 0.95;
  o.box(at, [-hl, under, -hd], [hl, under + high, hd], fascia);
  o.box(
    at,
    [-hl - 0.03, under + high * 0.3, -hd - 0.03],
    [hl + 0.03, under + high * 0.52, hd + 0.03],
    stripe,
  );
  const busy = (r: number, f: number, size: number) => {
    const [x, , z] = at(r, 0, f);
    m.busy.push([x, z, size]);
  };
  if (wash) {
    const bays = Math.max(2, Math.round(long / 5));
    for (let k = 0; k <= bays; k++) {
      const r = -hl + 0.12 + ((long - 0.24) * k) / bays;
      o.box(at, [r - 0.06, low, -hd + 0.2], [r + 0.06, 2.6, hd - 0.2], 0xb9c6cc);
      for (const f of [-hd + 0.15, hd - 0.15])
        o.box(at, [r - 0.09, low, f - 0.09], [r + 0.09, under, f + 0.09], STEEL);
      busy(r, 0, 1);
    }
    return;
  }
  // A white ceiling with lamps set into it.
  const ceiling = (r: number, f: number, p: number, q: number, down: number, glow: number) => {
    const h = under - down;
    o.flat(
      [at(r - p, h, f - q), at(r + p, h, f - q), at(r + p, h, f + q), at(r - p, h, f + q)],
      0xf4f4f2,
      glow,
    );
  };
  ceiling(0, 0, hl - 0.05, hd - 0.05, 0.02, 0);
  for (let i = 0; i < Math.floor(long / 4); i++)
    for (const f of [-hd * 0.55, 0, hd * 0.55]) {
      const r = (i + 0.5 - Math.floor(long / 4) / 2) * 4;
      ceiling(r, f, 0.35, 0.35, 0.05, 0.5);
    }
  const rows = Math.max(1, Math.round(deep / 8));
  const islands = Math.max(1, Math.round(long / 9));
  for (let i = 0; i < islands; i++)
    for (let j = 0; j < rows; j++) {
      const [r, f] = [((i + 0.5) / islands - 0.5) * long, ((j + 0.5) / rows - 0.5) * deep];
      // Each on the ground where it is: the yard may slope.
      const [ix, , iz] = at(r, 0, f);
      const foot = Math.max(
        ...[-2.4, 0, 2.4].map((d) => ground(ix + (e[0] / long) * d, iz + (e[1] / long) * d)),
      );
      const on = from([ix, iz], foot, out);
      o.box(on, [-2.4, -0.8, -0.55], [2.4, 0.14, 0.55], 0xb7b5ae);
      o.box(on, [-0.2, 0.1, -0.2], [0.2, y + under - foot, 0.2], 0xdfe1e1);
      for (const s of [-1.35, 1.35]) {
        o.box(on, [s - 0.45, 0.14, -0.28], [s + 0.45, 1.5, 0.28], pump);
        o.box(on, [s - 0.5, 1.5, -0.32], [s + 0.5, 1.95, 0.32], 0xf4f4f2);
        for (const n of [-0.3, 0.28])
          o.box(on, [s - 0.3, 0.95, n], [s + 0.3, 1.4, n + 0.02], 0x15181a);
      }
      busy(r, f, 2.6);
      const luck = hash(corners[0], i, j);
      if (luck > 0.6) continue;
      const [x, , z] = at(r + (luck - 0.3) * 3, 0, f + 1.9);
      m.cars.push({
        at: [x, ground(x, z), z],
        a: Math.atan2(-out[0], out[1]),
        hex: [0xd9dcde, 0x2b2f36, 0x8a1f24, 0x3e5f86, 0x9da3a6][Math.floor(luck * 71) % 5],
      });
      m.busy.push([x, z, 2.4]);
    }
}

/** Fences, noise barriers, lamps, petrol stations and beds; gives the fences, one can see through. */
export function buildRoadside(
  m: HdMasonry,
  o: Things,
  t: Track,
  free: FreeGround,
  ground: (x: number, z: number) => number,
  street: (p: P2, more: number) => boolean,
): { meshes: THREE.Mesh[]; textures: THREE.Texture[] } {
  const find = lapFinder(t, 140);
  const lap = ([x, z]: P2) => find(x, z)?.d ?? 999;
  for (const c of CANOPIES) canopy(m, o, c, ground);

  // --- noise barriers: steel posts every four metres, and level panels between them
  for (const line of NOISE_BARRIERS) {
    const posts = along(pairs(line), 4);
    const green = hash(line[0], line[1]) < 0.6;
    const bands = green
      ? [0x7d9582, 0x8ba28d, 0x9bb09a, 0xabbda8]
      : [0xa3a59f, 0xb0b2ab, 0xbdbfb7, 0xcacbc3];
    const stands = posts.map(
      (p) => lap(p) > t.wallOffset + 1.6 && !street(p, 0.5) && free(...p, 0.3),
    );
    posts.forEach((p, i) => {
      if (!stands[i]) return;
      const [x, z] = p;
      const q = posts[i + 1] ?? posts[i - 1];
      const l = Math.hypot(q[0] - x, q[1] - z);
      o.goto(x, z);
      const g = ground(x, z);
      const at = from(p, g, [(q[0] - x) / l, (q[1] - z) / l]);
      o.box(at, [-0.11, -0.6, -0.08], [0.11, 4.35, 0.08], 0x5b6266);
      m.busy.push([x, z, 0.7]);
      if (!stands[i + 1]) return;
      const h = ground(...q);
      if (street([(x + q[0]) / 2, (z + q[1]) / 2], 0.3)) return;
      m.busy.push([(x + q[0]) / 2, (z + q[1]) / 2, 1.6]);
      const [foot, low] = [Math.max(g, h), Math.min(g, h)];
      // (Two sheets, back to back: one alone would throw stripes of shadow on its own back.)
      const [ox, oz] = [((z - q[1]) / l) * 0.04, ((q[0] - x) / l) * 0.04];
      const band = (y0: number, y1: number, hex: number) => {
        for (const k of [1, -1]) {
          const [a, b] = k > 0 ? [p, q] : [q, p];
          const [ax, az, bx, bz] = [a[0] + ox * k, a[1] + oz * k, b[0] + ox * k, b[1] + oz * k];
          o.flat(
            [
              [ax, y0, az],
              [bx, y0, bz],
              [bx, y1, bz],
              [ax, y1, az],
            ],
            hex,
          );
        }
      };
      band(low - 0.5, foot + 0.35, 0xa8a69f);
      for (const k of [1, -1]) {
        const [a, b] = k > 0 ? [p, q] : [q, p];
        m.blank.push({
          from: [a[0] + ox * k, foot, a[1] + oz * k],
          to: [b[0] + ox * k, b[1] + oz * k],
          high: 4.2,
          kind: 'fence',
        });
      }
      for (let k = 0; k < 8; k++)
        band(foot + 0.35 + k * 0.48, foot + 0.83 + k * 0.48, bands[k >> 1]);
    });
  }

  // --- lamps; one that would stand in the street steps back from it
  const lamp = (x: number, z: number, turn: number, tall: boolean) => {
    const [c, s] = [Math.cos((turn / 180) * Math.PI), Math.sin((turn / 180) * Math.PI)];
    const back = [0, 0.4, 0.8, 1.2, 1.7].find((b) => {
      const p: P2 = [x - c * b, z - s * b];
      return (
        lap(p) > t.wallOffset + 2 && !street(p, 0.3) && free(...p, 0.4) && !m.blocked(...p, 0.4)
      );
    });
    if (back === undefined) return;
    const p: P2 = [x - c * back, z - s * back];
    const y = ground(...p);
    o.goto(...p);
    m.busy.push([...p, 0.25]);
    const at = from(p, y, [c, s]);
    if (tall) {
      o.pipe([at(0, -0.4, 0), at(0, 8.4, 0.01)], 0.075, 5, STEEL);
      o.pipe([at(0, 8.3, 0), at(0, 8.75, 0.5), at(0, 8.85, 1.5)], 0.045, 4, STEEL);
      o.box(at, [-0.14, 8.8, 1.35], [0.14, 8.9, 2.05], 0xc9cdce);
    } else {
      o.pipe([at(0, -0.4, 0), at(0, 4.1, 0.01)], 0.05, 5, DARK);
      o.box(at, [-0.2, 4.1, -0.2], [0.2, 4.18, 0.2], DARK);
      o.box(at, [-0.15, 3.92, -0.15], [0.15, 4.1, 0.15], 0xf3efe2);
    }
  };
  for (let i = 0; i < TALL_LAMPS.length; i += 3)
    lamp(TALL_LAMPS[i], TALL_LAMPS[i + 1], TALL_LAMPS[i + 2], true);
  for (let i = 0; i < LOW_LAMPS.length; i += 2) lamp(LOW_LAMPS[i], LOW_LAMPS[i + 1], 0, false);

  // --- flowerbeds: low plants, close together
  for (const line of FLOWERBEDS) {
    const ring = pairs(line);
    const [xs, zs] = [ring.map((p) => p[0]), ring.map((p) => p[1])];
    const kind = hash(line[0], line[1]);
    for (let x = Math.min(...xs); x < Math.max(...xs); x += 0.85)
      for (let z = Math.min(...zs); z < Math.max(...zs); z += 0.85) {
        const luck = hash(x, z);
        const p: P2 = [x + luck * 0.4, z + hash(z, x) * 0.4];
        if (!contains(ring, p) || lap(p) < t.wallOffset + 1.4 || m.blocked(...p, 0.4)) continue;
        m.shrubs.push({
          at: [p[0], ground(...p) - 0.08, p[1]],
          wide: 0.95 + luck * 0.3,
          tall: 0.4 + kind * 0.4 + luck * 0.2,
          look: (kind * 7 + luck * 0.25) % 1,
        });
      }
  }

  // --- fences of welded wire
  const [pos, uv, idx]: number[][] = [[], [], []];
  for (const line of FENCES) {
    const posts = along(pairs(line), 2.5);
    const stands = posts.map(
      (p) => lap(p) > t.wallOffset + 1 && !street(p, 0.2) && free(...p, 0.1),
    );
    let run = 0;
    posts.forEach((p, i) => {
      if (!stands[i]) return;
      const [x, z] = p;
      const g = ground(x, z);
      const q = posts[i + 1] ?? posts[i - 1];
      const l = Math.hypot(q[0] - x, q[1] - z);
      o.goto(x, z);
      const at = from(p, g, [(q[0] - x) / l, (q[1] - z) / l]);
      o.box(at, [-0.03, -0.4, -0.03], [0.03, 1.62, 0.03], 0x4c5a50);
      if (!stands[i + 1]) return;
      const h = ground(...q);
      const v = pos.length / 3;
      pos.push(x, g + 0.05, z, q[0], h + 0.05, q[1], q[0], h + 1.58, q[1], x, g + 1.58, z);
      uv.push(run, 0, run + l / 0.5, 0, run + l / 0.5, 1.53 / 0.5, run, 1.53 / 0.5);
      idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
      run += l / 0.5;
    });
  }
  const map = paint(
    64,
    64,
    (c) => {
      c.clearRect(0, 0, 64, 64);
      c.fillStyle = '#4c5a50';
      for (let k = 0; k < 8; k++) c.fillRect(k * 8, 0, 2, 64);
      for (let k = 0; k < 2; k++) c.fillRect(0, k * 32, 64, 3);
    },
    { fallback: 0x4c5a50 },
  );
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const wire = new THREE.Mesh(
    g,
    new THREE.MeshStandardMaterial({
      map,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      roughness: 0.6,
    }),
  );
  wire.name = 'fences';
  return { meshes: [wire], textures: [map] };
}
