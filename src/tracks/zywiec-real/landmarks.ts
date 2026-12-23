import * as THREE from 'three';
import { Kit } from '../kit';
import type { Track } from '../track';
import { LANDMARK_SITES } from './data';
import type { LayerName, Masonry } from './masonry';
import {
  bellTower,
  chineseHouse,
  coCathedral,
  florian,
  oldCastle,
  TONES,
  townHall,
} from './monuments';
import { BRIDGES, type RealTerrain } from './terrain';

/** Which surface a landmark's colour is made of. */
function surfaceOf(hex: number): LayerName {
  const c = new THREE.Color(hex);
  const { h, s, l } = c.getHSL({ h: 0, s: 0, l: 0 }, THREE.SRGBColorSpace);
  if (hex === TONES.shingle) return 'tiles';
  if (hex === TONES.glass || hex === TONES.iron || hex === TONES.dome) return 'sheet';
  if ((h < 0.06 || h > 0.97) && s > 0.35 && l < 0.55) return 'tiles';
  if (h > 0.35 && h < 0.5 && s > 0.15) return 'sheet'; // green copper
  if (s < 0.14 && l > 0.3 && l < 0.8) return 'stone';
  return 'plaster';
}

export function buildLandmarks(m: Masonry, t: Track, terrain: RealTerrain): void {
  const place = (
    build: (k: Kit) => void,
    x: number,
    z: number,
    turn: number,
    scale: [number, number, number],
    sink = 0.2,
  ) => {
    const k = new Kit();
    build(k);
    const r = 9;
    const y = Math.min(
      ...[-r, 0, r].flatMap((a) => [-r, 0, r].map((b) => terrain.heightAt(x + a, z + b))),
    );
    m.goto(x, z);
    m.kit(
      k,
      new THREE.Matrix4().compose(
        new THREE.Vector3(x, y - sink, z),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turn),
        new THREE.Vector3(...scale),
      ),
      surfaceOf,
    );
  };
  const site = (name: string) => LANDMARK_SITES[name];

  /** The turn that makes a model's front (-z) face (dx, dz). */
  const facing = (dx: number, dz: number) => Math.atan2(-dx, -dz);

  // The town hall closes the east side of the Rynek and looks west across it.
  {
    const [x, z, a] = site('Urząd Miejski w Żywcu');
    place(townHall, x, z, facing(Math.cos(a), Math.sin(a)), [1, 1, 1]);
  }
  {
    const [x, z, a] = site('Konkatedra Narodzenia Najświętszej Maryi Panny');
    place(coCathedral, x, z, facing(Math.cos(a), Math.sin(a)), [1, 1, 1]);
  }
  {
    const [x, z] = site('Dzwonnica');
    // It stands right on the street, which is a little wider here than in Żywiec: step back.
    const s = t.project(x, 0, z);
    const p = t.pointAt(s.s, Math.sign(s.d) * Math.max(Math.abs(s.d), t.wallOffset + 6.9));
    place(bellTower, p.x, p.z, p.yaw, [1, 1, 1]);
  }
  {
    // The castle's front runs along the drive, 9 m from its middle.
    const n = [0.872, 0.49];
    place(oldCastle, -199.5 - n[0] * 0.6, 41 - n[1] * 0.6, facing(n[0], n[1]), [1, 1, 1], 0.4);
  }
  {
    const [x, z] = site('Domek Chiński');
    place(chineseHouse, x, z, 0.3, [0.9, 0.95, 0.9], -0.2);
  }
  place(florian, 1, -56, Math.PI / 2, [1, 1, 1], 0.05);
  townName(m, terrain, 14, -48);

  amphitheatre(m, terrain);
  papalCross(m, terrain);
  archBridge(m, t);
  footbridge(m, t);
}

/** Amfiteatr pod Grojcem: a white membrane drawn up to two tall peaks over stage and seats. */
function amphitheatre(m: Masonry, terrain: RealTerrain): void {
  const [cx, cz, a] = LANDMARK_SITES.Amfiteatr;
  const c = Math.cos(a);
  const s = Math.sin(a);
  const ground = terrain.heightAt(cx, cz);
  const at = (u: number, v: number): [number, number] => [cx + u * c - v * s, cz + u * s + v * c];
  m.goto(cx, cz);
  const A = 35;
  const B = 25;
  const N = 52;
  const Q = [0.045, 0.09, 0.15, 0.23, 0.33, 0.45, 0.6, 0.78, 1];
  // Two cones side by side, each drawn up from its half of the oval; they meet in a valley.
  for (const [side, top] of [
    [-1, 21],
    [1, 23.5],
  ]) {
    const pu = side * 12.5;
    const rim = (k: number): [number, number, number] => {
      const th = (k / N) * Math.PI * 2;
      const [du, dv] = [Math.cos(th), Math.sin(th)];
      // Out to the oval, or to the middle line between the peaks.
      const qa = (du / A) ** 2 + (dv / B) ** 2;
      const qb = (2 * pu * du) / A ** 2;
      const qc = (pu / A) ** 2 - 1;
      let r = (-qb + Math.sqrt(qb * qb - 4 * qa * qc)) / (2 * qa);
      const middle = -pu / du;
      if (middle > 0 && middle < r) r = middle;
      const [u, v] = [pu + du * r, dv * r];
      // The edge: a stiff rim, lower on the hillside, and the valley over the middle.
      const e = 4.6 - 1.4 * (v / B) + (r === middle ? 4.4 * (1 - (v / B) ** 2 * 1.02) : 0);
      return [u, v, e];
    };
    const point = (q: number, k: number): [number, number, number] => {
      const [u, v, e] = rim(k);
      const [x, z] = at(pu + (u - pu) * q, v * q);
      return [x, ground + e + (top - e) * (1 - q) ** 2.5, z];
    };
    for (let i = 0; i < Q.length - 1; i++)
      for (let k = 0; k < N; k++) {
        const p = [point(Q[i], k), point(Q[i + 1], k), point(Q[i + 1], k + 1), point(Q[i], k + 1)];
        // (Seams run up to the peaks: every other strip a shade darker.)
        m.face(
          p.reverse(),
          p.map((c) => [c[0] / 14, c[2] / 14]),
          'plaster',
          k % 2 ? 0xf3f1ec : 0xe6e4de,
          1.05,
        );
      }
    for (let k = 0; k < N; k++) {
      const [a0, b0] = [rim(k), rim(k + 1)];
      if (Math.abs(a0[0]) < 0.01 && Math.abs(b0[0]) < 0.01) continue;
      const [p, q] = [point(1, k), point(1, k + 1)];
      beam(m, p, q, [0.5, 0.5], 'sheet', 0x8f989d);
      if (k % 4 === 0)
        m.box(p[0], ground - 1.5, p[2], [0.3, p[1] - ground + 1.5, 0.3], a, 'sheet', 0x59626a);
    }
    // The steel lantern on the tip.
    const [x, z] = at(pu, 0);
    for (let k = 0; k < 8; k++) {
      const th = (k / 8) * Math.PI * 2;
      beam(
        m,
        [x + Math.cos(th) * 1.25, ground + top - 1.9, z + Math.sin(th) * 1.25],
        [x, ground + top + 2.6, z],
        [0.12, 0.12],
        'sheet',
        0x5a6d7c,
      );
    }
    m.box(x, ground, z, [0.55, top - 1, 0.55], a, 'sheet', 0xd9dcde);
  }
  // Rows of seats in a fan, facing the stage at the +u end.
  for (let row = 0; row < 11; row++) {
    const r = 12 + row * 2.1;
    for (let k = -5; k <= 5; k++) {
      const th = Math.PI + k * 0.13;
      const [x, z] = at(13 + Math.cos(th) * r, Math.sin(th) * r);
      m.box(
        x,
        ground - 0.4,
        z,
        [1.5, 0.8 + row * 0.34, r * 0.118],
        a + th,
        'concrete',
        row % 2 ? 0x54789a : 0xb9b6ae,
      );
    }
  }
  // The stage with its dark back wall, under the lower cone.
  const [sx, sz] = at(20, 0);
  m.box(sx, ground - 0.4, sz, [9, 1.6, 18], a, 'wood', 0x7a6a58);
  const [bx, bz] = at(25, 0);
  m.box(bx, ground - 0.4, bz, [0.6, 5, 18], a, 'sheet', 0x4a5258);
}

/** The steel cross on Mały Grojec, from the papal visit of 1995. */
function papalCross(m: Masonry, terrain: RealTerrain): void {
  const [x, z] = [-351, 1261];
  const y = terrain.heightAt(x, z);
  m.goto(x, z);
  const a = -0.35;
  m.box(x, y - 0.5, z, [3.4, 1.1, 3.4], a, 'stone', 0xb0aba0);
  m.box(x, y, z, [0.75, 17, 0.75], a, 'sheet', 0xdfe3e5);
  m.box(x, y + 11.6, z, [7.4, 0.75, 0.75], a, 'sheet', 0xdfe3e5);
}

/** A straight beam (width × height) between two points. */
export function beam(
  m: Masonry,
  a: number[],
  b: number[],
  [w, h]: [number, number],
  layer: LayerName,
  hex: number,
): void {
  const d = b.map((v, i) => v - a[i]);
  const l = Math.hypot(...d) || 1;
  const flat = Math.hypot(d[0], d[2]);
  // Sideways (level), and "up" at right angles to the beam.
  const s = flat > 1e-4 ? [-d[2] / flat, 0, d[0] / flat] : [1, 0, 0];
  const u = [
    (s[1] * d[2] - s[2] * d[1]) / -l,
    (s[2] * d[0] - s[0] * d[2]) / -l,
    (s[0] * d[1] - s[1] * d[0]) / -l,
  ];
  const at = (p: number[], i: number, j: number) =>
    p.map((v, k) => v + s[k] * i * (w / 2) + u[k] * j * (h / 2));
  const ring = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ];
  for (let k = 0; k < 4; k++) {
    const [p, q] = [ring[k], ring[(k + 1) % 4]];
    m.face(
      [at(a, p[0], p[1]), at(a, q[0], q[1]), at(b, q[0], q[1]), at(b, p[0], p[1])],
      [
        [0, 0],
        [0.1, 0],
        [0.1, l / 4],
        [0, l / 4],
      ],
      layer,
      hex,
    );
  }
}

/**
 * Most Sporyski: a road bridge hung from two broad white steel arches that stand on either
 * side of the carriageway, tied together overhead.
 */
function archBridge(m: Masonry, t: Track): void {
  const { from, to } = BRIDGES.sporyski;
  const mid = ((from + to) / 2) * t.length;
  tiedArches(m, t, mid - 34, mid + 34, {
    rise: 12.4,
    out: 1,
    lean: 0.6,
    size: [0.95, 1.25],
    hex: 0xe9ecec,
    rods: 11,
    rod: 0.12,
    braces: [0.3, 0.42, 0.5, 0.58, 0.7],
  });
  // Stone abutments and the piers where the arches land.
  for (const s of [mid - 35, mid + 35]) {
    const p = t.pointAt(s, 0);
    m.goto(p.x, p.z);
    m.box(p.x, p.y - 11, p.z, [2 * t.wallOffset + 4, 10.3, 2.6], -p.yaw, 'stone', 0xb7b2a6);
  }
}

/** The footbridge to the amphitheatre (2023): a slender Langer arch, 68 m from bank to bank. */
function footbridge(m: Masonry, t: Track): void {
  const { from, to } = BRIDGES.footbridge;
  const mid = ((from + to) / 2) * t.length;
  tiedArches(m, t, mid - 68.25 / 2, mid + 68.25 / 2, {
    rise: 10.5,
    out: 0.65,
    lean: 1.7,
    size: [0.55, 0.62],
    hex: 0xeceff0,
    rods: 13,
    rod: 0.08,
    braces: [0.3, 0.42, 0.58, 0.7],
  });
}

interface Arches {
  rise: number;
  /** How far outside the barriers they stand, and how much they lean in at the top (m). */
  out: number;
  lean: number;
  size: [number, number];
  hex: number;
  rods: number;
  rod: number;
  /** Where the cross-ties are, as fractions of the span. */
  braces: number[];
}

/** Two parabolic arches beside the road from s0 to s1, with ties, hangers and braces. */
function tiedArches(m: Masonry, t: Track, s0: number, s1: number, o: Arches): void {
  const up = (k: number) => 1 - (2 * k - 1) ** 2;
  const w = t.wallOffset + o.out;
  const on = (k: number, d: number, h: number) => {
    const p = t.pointAt(s0 + k * (s1 - s0), d);
    return [p.x, p.y + h, p.z];
  };
  const crown = (k: number, sd: number) => on(k, sd * (w - o.lean * up(k)), 0.1 + o.rise * up(k));
  const n = 28;
  for (const sd of [-1, 1]) {
    for (let i = 0; i < n; i++) {
      const a = crown(i / n, sd);
      m.goto(a[0], a[2]);
      beam(m, a, crown((i + 1) / n, sd), o.size, 'plaster', o.hex);
      beam(
        m,
        on(i / n, sd * w, -0.35),
        on((i + 1) / n, sd * w, -0.35),
        [0.5, 0.9],
        'plaster',
        o.hex,
      );
    }
    for (let i = 1; i < o.rods; i++) {
      const k = i / o.rods;
      beam(m, on(k, sd * w, 0), crown(k, sd), [o.rod, o.rod], 'sheet', 0xc3c8ca);
    }
  }
  for (const k of o.braces)
    beam(m, crown(k, 1), crown(k, -1), [o.size[0] * 0.7, o.size[1] * 0.6], 'plaster', o.hex);
}

/** The big white letters ŻYWIEC on the Rynek, facing the start. */
function townName(m: Masonry, terrain: RealTerrain, x: number, z: number): void {
  // Strokes on a 2 × 3 grid (x across, y up).
  const letters: [number, number, number, number][][] = [
    [
      [0, 3, 2, 3],
      [2, 3, 0, 0],
      [0, 0, 2, 0],
      [0.8, 3.75, 1.2, 3.75],
    ],
    [
      [0, 3, 1, 1.5],
      [2, 3, 1, 1.5],
      [1, 1.5, 1, 0],
    ],
    [
      [0, 3, 0.5, 0],
      [0.5, 0, 1, 2.2],
      [1, 2.2, 1.5, 0],
      [1.5, 0, 2, 3],
    ],
    [[1, 0, 1, 3]],
    [
      [0.2, 0, 0.2, 3],
      [0.2, 3, 1.9, 3],
      [0.2, 1.5, 1.6, 1.5],
      [0.2, 0, 1.9, 0],
    ],
    [
      [2, 2.6, 1.4, 3],
      [1.4, 3, 0.5, 2.9],
      [0.5, 2.9, 0.1, 2],
      [0.1, 2, 0.1, 1],
      [0.1, 1, 0.5, 0.1],
      [0.5, 0.1, 1.4, 0],
      [1.4, 0, 2, 0.4],
    ],
  ];
  m.goto(x, z);
  const y = terrain.heightAt(x, z);
  m.box(x, y - 0.3, z, [1.1, 0.75, 11.4], 0, 'plaster', 0xf4f4f1);
  letters.forEach((strokes, i) => {
    // Read from the west: left is north.
    const z0 = z - 5.2 + i * 1.8;
    for (const [x0, y0, x1, y1] of strokes)
      for (const d of [0])
        beam(
          m,
          [x + d, y + 0.68 + y0 * 0.62, z0 + x0 * 0.6],
          [x + d, y + 0.68 + y1 * 0.62, z0 + x1 * 0.6 + (x0 === x1 ? 0.001 : 0)],
          [0.42, 0.34],
          'plaster',
          0xffffff,
        );
  });
}
