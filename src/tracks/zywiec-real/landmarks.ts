import * as THREE from 'three';
import { Kit } from '../kit';
import type { Track } from '../track';
import {
  bellTower,
  chineseHouse,
  coCathedral,
  florianFountain,
  oldCastle,
  townHall,
} from '../zywiec-landmarks';
import { LANDMARK_SITES } from './data';
import type { LayerName, Masonry } from './masonry';
import { BRIDGES, type RealTerrain } from './terrain';

/** Which surface a landmark's colour is made of. */
function surfaceOf(hex: number): LayerName {
  const c = new THREE.Color(hex);
  const { h, s, l } = c.getHSL({ h: 0, s: 0, l: 0 }, THREE.SRGBColorSpace);
  if (hex === 0x364352) return 'concrete'; // window panes: dark and even
  if ((h < 0.05 || h > 0.97) && s > 0.35 && l < 0.5) return 'tiles';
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

  // The town hall closes the east side of the Rynek; its yard wing stands behind the front.
  {
    const [x, z, a] = site('Urząd Miejski w Żywcu');
    const out = [Math.cos(a), Math.sin(a)]; // towards the square
    place(townHall, x + out[0] * 6, z + out[1] * 6, Math.PI / 2 + (Math.PI - a), [1, 1.02, 1]);
    const y = terrain.heightAt(x, z);
    m.box(x - out[0] * 7.6, y - 0.5, z - out[1] * 7.6, [12, 10.4, 24], a, 'public', 0xeab0b2, 10);
    m.box(x - out[0] * 7.6, y + 9.9, z - out[1] * 7.6, [12.6, 0.3, 24.6], a, 'bitumen', 0x8a4a3c);
  }
  {
    const [x, z, a] = site('Konkatedra Narodzenia Najświętszej Maryi Panny');
    place(coCathedral, x + 3, z, Math.PI - a, [1.12, 1.06, 1.25]);
  }
  {
    const [x, z] = site('Dzwonnica');
    // It stands right on the street, which is a little wider here than in Żywiec: step back.
    const s = t.project(x, 0, z);
    const half = 3.9 * 1.25;
    const p = t.pointAt(s.s, Math.sign(s.d) * Math.max(Math.abs(s.d), t.wallOffset + half + 0.4));
    place(bellTower, p.x, p.z, p.yaw, [1.25, 1.12, 1.25]);
  }
  {
    const [x, z, a] = site('Stary Zamek w Żywcu');
    // Two steps back from the drive, which is wider here than the real path.
    const p = t.project(x, 0, z);
    const q = t.pointAt(p.s, p.d + Math.sign(p.d) * 2.2);
    place(oldCastle, q.x, q.z, -a, [1.55, 1.05, 1.4], 0.3);
  }
  {
    const [x, z] = site('Domek Chiński');
    place(chineseHouse, x, z, 0.3, [0.85, 0.9, 0.85], -0.25);
    // Its island.
    const y = terrain.heightAt(x, z);
    m.box(x, y - 2, z, [13, 2.35, 13], 0.3, 'stone', 0xb9b2a5);
  }
  place(florianFountain, 1, -57, 0, [1.1, 1.1, 1.1], 0.05);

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
  const A = 32;
  const B = 24;
  const peaks: [number, number][] = [
    [-13, 0],
    [13, 0],
  ];
  // The edge dips between its anchors, the cloth sweeps up to the two mast heads.
  const N = 64;
  const R = 14;
  const point = (r: number, k: number): [number, number, number] => {
    const th = (k / N) * Math.PI * 2;
    const scallop = 1 - 0.07 * r * (0.5 + 0.5 * Math.cos(th * 10));
    const u = Math.cos(th) * A * r * scallop;
    const v = Math.sin(th) * B * r * scallop;
    let h = 6.2 + (1 - r) * 3 - 1.4 * r * Math.cos(th * 10) * r;
    for (const [pu, pv] of peaks) h += 16.5 * Math.exp(-Math.hypot((u - pu) * 1.05, v - pv) / 5.6);
    const [x, z] = at(u, v);
    return [x, ground + h, z];
  };
  for (let i = 0; i < R; i++)
    for (let k = 0; k < N; k++) {
      const p = [
        point(i / R, k),
        point((i + 1) / R, k),
        point((i + 1) / R, k + 1),
        point(i / R, k + 1),
      ];
      const face = i ? p : p.slice(1);
      // (Seen from above, u → v turns clockwise: reverse to face up.)
      m.face(
        [...face].reverse(),
        face.map((q) => [q[0] / 9, q[2] / 9]),
        'concrete',
        0xffffff,
        1.08,
      );
    }
  // Masts, edge struts and their stays.
  for (const [u, v] of peaks) {
    const [x, z] = at(u, v);
    m.box(x, ground, z, [0.5, 25.5, 0.5], a, 'sheet', 0xd9dcde);
  }
  for (let k = 0; k < 10; k++) {
    const th = ((k + 0.5) / 10) * Math.PI * 2;
    const [x, z] = at(Math.cos(th) * A, Math.sin(th) * B);
    m.box(x, terrain.heightAt(x, z) - 0.5, z, [0.34, 9.4, 0.34], a, 'sheet', 0xc9cdd0);
  }
  // Rows of seats in a fan, facing the stage at the +u end.
  for (let row = 0; row < 11; row++) {
    const r = 12 + row * 2.1;
    for (let k = -5; k <= 5; k++) {
      const th = Math.PI + k * 0.13;
      const [x, z] = at(17 + Math.cos(th) * r, Math.sin(th) * r);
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
  const [sx, sz] = at(23, 0);
  m.box(sx, ground - 0.4, sz, [10, 1.6, 20], a, 'wood', 0x6b6560);
  const [bx, bz] = at(28.5, 0);
  m.box(bx, ground - 0.4, bz, [1, 8, 22], a, 'sheet', 0x3b4248);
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

/** Boxes strung along the lap: `f` gives each stretch's offset, height and size. */
function along(
  m: Masonry,
  t: Track,
  s0: number,
  s1: number,
  step: number,
  part: (k: number) => {
    d: number;
    h: number;
    next: number;
    size: [number, number];
    hex: number;
    layer: LayerName;
  },
): void {
  const n = Math.round((s1 - s0) / step);
  for (let i = 0; i < n; i++) {
    const k0 = i / n;
    const q = part(k0 + 0.5 / n);
    const a = t.pointAt(s0 + (i / n) * (s1 - s0), q.d);
    const b = t.pointAt(s0 + ((i + 1) / n) * (s1 - s0), q.d);
    const h0 = part(k0).h;
    const h1 = part((i + 1) / n).h;
    m.goto(a.x, a.z);
    beam(m, [a.x, a.y + h0, a.z], [b.x, b.y + h1, b.z], q.size, q.layer, q.hex);
  }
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

/** Most Sporyski (1935): concrete arches under the deck, strengthened with steel ones. */
function archBridge(m: Masonry, t: Track): void {
  const s0 = BRIDGES.sporyski.from * t.length;
  const s1 = BRIDGES.sporyski.to * t.length;
  const spans = 3;
  for (let i = 0; i < spans; i++) {
    const a = s0 + ((s1 - s0) * i) / spans;
    const b = s0 + ((s1 - s0) * (i + 1)) / spans;
    const rise = (k: number) => -1.2 - 3.6 * (2 * k - 1) ** 2;
    for (const d of [-6.4, -2.2, 2.2, 6.4])
      along(m, t, a, b, 1.7, (k) => ({
        d,
        h: rise(k),
        next: 0,
        size: [0.9, 0.7],
        hex: 0xb9b5aa,
        layer: 'concrete',
      }));
    for (const d of [-7.4, 7.4])
      along(m, t, a, b, 1.7, (k) => ({
        d,
        h: rise(k) + 0.1,
        next: 0,
        size: [0.35, 0.5],
        hex: 0x5f7f95,
        layer: 'sheet',
      }));
    // Spandrel columns from the arches up to the deck.
    for (let k = 1; k < 9; k++)
      for (const d of [-6.4, 6.4]) {
        const p = t.pointAt(a + ((b - a) * k) / 9, d);
        const h = rise(k / 9);
        m.goto(p.x, p.z);
        m.box(p.x, p.y + h, p.z, [0.5, -h - 0.7, 0.5], -p.yaw, 'concrete', 0xb9b5aa);
      }
    if (i) {
      const p = t.pointAt(a, 0);
      m.goto(p.x, p.z);
      m.box(p.x, p.y - 11, p.z, [16.4, 10.2, 1.7], -p.yaw, 'stone', 0xa8a49a);
    }
  }
}

/** The footbridge to the amphitheatre (2023): a Langer arch, the deck hung on steel rods. */
function footbridge(m: Masonry, t: Track): void {
  const mid = ((BRIDGES.footbridge.from + BRIDGES.footbridge.to) / 2) * t.length;
  const half = 68.25 / 2;
  const s0 = mid - half;
  const s1 = mid + half;
  const rise = 10.5;
  const h = (k: number) => 0.2 + rise * (1 - (2 * k - 1) ** 2);
  const w = t.wallOffset + 0.65;
  // The two arches lean towards each other at the top.
  const off = (k: number) => w - 1.7 * (1 - (2 * k - 1) ** 2);
  const n = 26;
  for (const sd of [-1, 1]) {
    for (let i = 0; i < n; i++) {
      const [k0, k1] = [i / n, (i + 1) / n];
      const a = t.pointAt(s0 + k0 * (s1 - s0), sd * off(k0));
      const b = t.pointAt(s0 + k1 * (s1 - s0), sd * off(k1));
      m.goto(a.x, a.z);
      beam(m, [a.x, a.y + h(k0), a.z], [b.x, b.y + h(k1), b.z], [0.55, 0.62], 'sheet', 0xeceff0);
      const [c, d] = [
        t.pointAt(s0 + k0 * (s1 - s0), sd * w),
        t.pointAt(s0 + k1 * (s1 - s0), sd * w),
      ];
      beam(m, [c.x, c.y - 0.1, c.z], [d.x, d.y - 0.1, d.z], [0.4, 0.55], 'sheet', 0xdde1e3);
    }
    for (let i = 1; i < 13; i++) {
      const k = i / 13;
      const a = t.pointAt(s0 + k * (s1 - s0), sd * w);
      const b = t.pointAt(s0 + k * (s1 - s0), sd * off(k));
      beam(m, [a.x, a.y, a.z], [b.x, b.y + h(k), b.z], [0.08, 0.08], 'sheet', 0xc3c8ca);
    }
  }
  // Wind braces between the arches.
  for (const k of [0.3, 0.42, 0.58, 0.7]) {
    const a = t.pointAt(s0 + k * (s1 - s0), off(k));
    const b = t.pointAt(s0 + k * (s1 - s0), -off(k));
    beam(m, [a.x, a.y + h(k), a.z], [b.x, b.y + h(k), b.z], [0.3, 0.3], 'sheet', 0xeceff0);
  }
}
