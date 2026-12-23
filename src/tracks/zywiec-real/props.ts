import * as THREE from 'three';
import type { Track } from '../track';
import { mulberry32 } from '../../util/rng';
import { loadRails, PLACES } from './data';
import { beam } from './landmarks';
import type { Masonry } from './masonry';
import type { RoadExtras } from './road';
import type { RealTerrain } from './terrain';
import { paint } from './textures';

/** Street furniture: lamps, poles and wires, signs, level crossings, the railway, bus stops. */
export function buildProps(
  m: Masonry,
  t: Track,
  terrain: RealTerrain,
  extras: RoadExtras,
): { meshes: THREE.Mesh[]; textures: THREE.Texture[]; update(time: number): void } {
  const meshes: THREE.Mesh[] = [];
  const textures: THREE.Texture[] = [];
  const rnd = mulberry32(1945);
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
    m.goto(p.x, p.z, true);
    m.box(p.x, p.y - 0.6, p.z, [0.17, 9.2, 0.17], -p.yaw, 'sheet', steel);
    beam(m, [p.x, p.y + 8.5, p.z], [e.x, e.y + 8.9, e.z], [0.09, 0.09], 'sheet', steel);
    m.box(e.x, e.y + 8.84, e.z, [0.95, 0.12, 0.34], -p.yaw, 'plaster', 0xe9ecec);
  };
  const each = (from: number, to: number, step: number, fn: (s: number, i: number) => void) => {
    for (let s = from * len + step / 2, i = 0; s < to * len; s += step, i++) fn(s, i);
  };
  const o = t.wallOffset + 0.5;
  square(m, terrain);
  each(0, PLACES.komorowskich, 20, (s, i) => lantern(s, i % 2 ? o : -o));
  each(PLACES.rynekFrom, 1, 20, (s, i) => lantern(s, i % 2 ? o : -o));
  each(PLACES.kosciuszki, PLACES.rynekFrom, 22, (s, i) => lantern(s, i % 2 ? o : -o));
  each(PLACES.witosaPark, PLACES.castleGarden, 27, (s, i) => lantern(s + 4.5, i % 2 ? o : -o));
  each(PLACES.komorowskich, PLACES.bridgeFrom, 34, (s, i) => tall(s, i % 2 ? 1 : -1));

  // Sporysz and Grojec: concrete poles carrying the low-voltage lines (and lamps).
  let last: { x: number; y: number; z: number; yaw: number } | null = null;
  each(PLACES.bridgeTo + 0.004, PLACES.climbTo + 0.03, 33, (s) => {
    const p = t.pointAt(s, -(t.wallOffset + 1.1));
    m.goto(p.x, p.z, true);
    m.box(p.x, p.y - 1, p.z, [0.3, 9.4, 0.24], -p.yaw, 'concrete', 0xc6c2b8);
    const top = { x: p.x, y: p.y + 8.2, z: p.z, yaw: p.yaw };
    m.box(p.x, top.y - 0.3, p.z, [1.5, 0.1, 0.1], -p.yaw, 'sheet', 0x6c6f70);
    if (last)
      for (const w of [-0.6, 0, 0.6]) {
        // Wires sag: four straight pieces each.
        const [a, b] = [last, top].map((q) => [
          q.x + Math.cos(q.yaw) * w,
          q.y - (w ? 0.16 : -0.1),
          q.z - Math.sin(q.yaw) * w,
        ]);
        for (let k = 0; k < 4; k++) {
          const at = (f: number) =>
            a.map((v, i) => v + (b[i] - v) * f - (i === 1 ? 4 * f * (1 - f) * 0.7 : 0));
          beam(m, at(k / 4), at((k + 1) / 4), [0.025, 0.025], 'sheet', 0x33373a);
        }
      }
    last = top;
  });

  railway(m, terrain);
  for (const [f, name] of [
    [PLACES.railSporysz, 'Sporysz'],
    [PLACES.railPark, 'Park'],
  ] as const)
    levelCrossing(m, t, f * len, name === 'Sporysz');
  const signs = buildSigns(m, t);
  meshes.push(...signs.meshes);
  textures.push(...signs.textures);
  for (const [f, sd] of [
    [0.0835, -1],
    [0.168, 1],
    [0.2685, -1],
    [0.3355, 1],
    [0.404, -1],
  ])
    busStop(m, t, f * len, sd);
  // The island of the Rybarski roundabout: a low planted mound.
  {
    const [x, z] = [479, 976];
    const y = terrain.heightAt(x, z);
    m.goto(x, z);
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * Math.PI * 2;
      m.box(
        x + Math.cos(a) * 7,
        y - 0.4,
        z + Math.sin(a) * 7,
        [0.5, 0.85, 3.2],
        a,
        'concrete',
        0xd2cfc6,
      );
    }
    for (let k = 0; k < 60; k++) {
      const a = rnd() * Math.PI * 2;
      const r = Math.sqrt(rnd()) * 6.2;
      const tone = [0xb8323c, 0xe2b93b, 0x4e7a35, 0x3f6a2f, 0xd9d3e4][Math.floor(rnd() * 5)];
      m.box(
        x + Math.cos(a) * r,
        y - 0.2,
        z + Math.sin(a) * r,
        [0.9, 0.7 + (6 - r) * 0.12, 0.9],
        rnd() * 3,
        'bitumen',
        tone,
        2,
      );
    }
  }
  const train = buildTrain(terrain);
  meshes.push(train.mesh);
  return { meshes, textures, update: train.update };
}

/** The Rynek's furniture: parasols, benches, bright flower tubs and five-armed lamps. */
function square(m: Masonry, terrain: RealTerrain): void {
  const y = (x: number, z: number) => terrain.heightAt(x, z);
  m.goto(5, -55, true);
  // Café parasols over tables, along the north edge.
  for (const [x, z] of [
    [2, -73],
    [-2, -71],
    [6, -72],
    [-6, -32],
    [-2, -31],
    [2, -30],
    [6, -30],
    [10, -31],
  ]) {
    const g = y(x, z);
    m.box(x, g, z, [0.08, 2.5, 0.08], 0, 'wood', 0x8a6a4a);
    m.box(x, g, z, [1, 0.74, 1], 0.4, 'wood', 0x6b4a34);
    const [r, top] = [1.75, g + 2.95];
    for (let k = 0; k < 8; k++) {
      const [a, b] = [k, k + 1].map((q) => (q / 8) * Math.PI * 2);
      const p = [
        [x, top, z],
        [x + Math.cos(b) * r, g + 2.3, z + Math.sin(b) * r],
        [x + Math.cos(a) * r, g + 2.3, z + Math.sin(a) * r],
      ];
      const uv = [
        [0.1, 0.2],
        [0, 0],
        [0.2, 0],
      ];
      m.face(p, uv, 'plaster', 0xf6f1e4);
      m.face([p[0], p[2], p[1]], uv, 'plaster', 0xb9b3a4);
    }
  }
  for (const [x, z, a] of [
    [-9, -58, 1.57],
    [-10, -50, 1.57],
    [5, -67, 0.2],
    [10, -60, 1.57],
    [4, -38, 0.1],
  ]) {
    const g = y(x, z);
    m.box(x, g + 0.4, z, [2, 0.08, 0.5], a, 'wood', 0x9a7450);
    m.box(
      x + Math.sin(a) * -0.25,
      g + 0.55,
      z + Math.cos(a) * 0.25,
      [2, 0.45, 0.06],
      a,
      'wood',
      0x9a7450,
    );
    for (const s of [-0.8, 0.8])
      m.box(x + Math.cos(a) * s, g, z + Math.sin(a) * s, [0.08, 0.42, 0.5], a, 'sheet', 0x25292b);
  }
  [0xd8342f, 0xf0c22c, 0x3f9b46, 0xe8762b, 0xd8342f, 0xf0c22c].forEach((hex, i) => {
    const [x, z] = [-3 + (i % 3) * 1.7, i < 3 ? -47.5 : -65];
    const g = y(x, z);
    m.box(x, g, z, [0.95, 1, 0.95], 0.4 * i, 'plaster', hex);
    m.box(x, g + 1, z, [1.1, 0.5, 1.1], i, 'bitumen', 0x5d8a3c, 1);
  });
  // Cast-iron lamps with four lanterns on arms and one on top.
  for (const [x, z] of [
    [-8, -64],
    [9, -66],
    [14, -41],
    [-10, -40],
  ]) {
    const g = y(x, z);
    const iron = 0x1f2426;
    m.box(x, g, z, [0.5, 0.7, 0.5], 0, 'sheet', iron);
    m.box(x, g + 0.7, z, [0.16, 4.6, 0.16], 0, 'sheet', iron);
    for (const [dx, dz, h] of [
      [0.9, 0, 4],
      [-0.9, 0, 4],
      [0, 0.9, 4],
      [0, -0.9, 4],
      [0, 0, 5.2],
    ]) {
      if (dx || dz) beam(m, [x, g + 4.6, z], [x + dx, g + h, z + dz], [0.07, 0.07], 'sheet', iron);
      m.box(x + dx, g + h, z + dz, [0.32, 0.5, 0.32], 0, 'plaster', 0xf7f1dc);
      m.box(x + dx, g + h + 0.5, z + dz, [0.44, 0.14, 0.44], 0, 'sheet', iron);
    }
  }
}

/** Line 97: two rails on sleepers along the surveyed track. */
function railway(m: Masonry, terrain: RealTerrain): void {
  for (const line of loadRails()) {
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

function busStop(m: Masonry, t: Track, s: number, sd: number): void {
  const d = sd * (t.wallOffset + 2);
  const p = t.pointAt(s, d);
  const a = -p.yaw + Math.PI / 2; // the long side runs along the road
  m.goto(p.x, p.z, true);
  const back = t.pointAt(s, d + sd * 0.8);
  m.box(back.x, back.y, back.z, [4, 2.4, 0.06], a, 'sheet', 0xa9bcc4);
  m.box(p.x, p.y + 2.4, p.z, [4.4, 0.12, 2], a, 'sheet', 0x4d5a61);
  for (const k of [-1.9, 1.9]) {
    const q = t.pointAt(s + k, d - sd * 0.7);
    m.box(q.x, q.y, q.z, [0.08, 2.4, 0.08], a, 'sheet', 0x4d5a61);
  }
  const b = t.pointAt(s, d + sd * 0.4);
  m.box(b.x, b.y + 0.42, b.z, [2.6, 0.07, 0.42], a, 'wood', 0xb08a62);
}

// --- signs -------------------------------------------------------------------------------------

interface Sign {
  /** Lap fraction, side (+1 = left), size in metres. */
  at: number;
  side: number;
  w: number;
  h: number;
  y: number;
  bg: string;
  fg: string;
  text: string[];
  round?: boolean;
}

/** Real Polish signs: district and river names, direction boards, street names, monuments. */
const SIGNS: Sign[] = [
  {
    at: 0.048,
    side: -1,
    w: 2.2,
    h: 0.5,
    y: 2.6,
    bg: '#1d4f91',
    fg: '#fff',
    text: ['ul. KOMOROWSKICH'],
  },
  {
    at: 0.03,
    side: 1,
    w: 1.9,
    h: 0.75,
    y: 2.5,
    bg: '#6b4a2f',
    fg: '#fff',
    text: ['Konkatedra', 'Rynek'],
  },
  {
    at: 0.214,
    side: -1,
    w: 3.4,
    h: 2,
    y: 2.5,
    bg: '#1f7a45',
    fg: '#fff',
    text: ['KORBIELÓW 24 ↑', 'JELEŚNIA 11 ↑', '← CENTRUM'],
  },
  {
    at: 0.262,
    side: -1,
    w: 2.2,
    h: 0.5,
    y: 2.6,
    bg: '#1d4f91',
    fg: '#fff',
    text: ['ul. KOPERNIKA'],
  },
  {
    at: 0.324,
    side: -1,
    w: 3.2,
    h: 1.5,
    y: 2.5,
    bg: '#1f7a45',
    fg: '#fff',
    text: ['SPORYSZ →', 'PRZYŁĘKÓW 5 →'],
  },
  { at: 0.3435, side: -1, w: 2.1, h: 0.6, y: 2.3, bg: '#1d4f91', fg: '#fff', text: ['Koszarawa'] },
  {
    at: 0.374,
    side: -1,
    w: 2.6,
    h: 0.8,
    y: 2.4,
    bg: '#2e7d4f',
    fg: '#fff',
    text: ['ŻYWIEC', 'Sporysz'],
  },
  { at: 0.39, side: 1, w: 2.2, h: 0.5, y: 2.6, bg: '#1d4f91', fg: '#fff', text: ['ul. SPORYSKA'] },
  { at: 0.51, side: -1, w: 2, h: 0.5, y: 2.6, bg: '#1d4f91', fg: '#fff', text: ['ul. GROJEC'] },
  {
    at: 0.66,
    side: 1,
    w: 2.4,
    h: 0.9,
    y: 2.3,
    bg: '#6b4a2f',
    fg: '#fff',
    text: ['Amfiteatr', 'Pod Grojcem ↑'],
  },
  {
    at: 0.62,
    side: 1,
    w: 1.8,
    h: 0.8,
    y: 2.1,
    bg: '#e9dfc4',
    fg: '#26543a',
    text: ['Mały Grojec', '422 m  →'],
  },
  {
    at: 0.775,
    side: 1,
    w: 2.4,
    h: 0.9,
    y: 2.3,
    bg: '#6b4a2f',
    fg: '#fff',
    text: ['Park Zamkowy', 'Domek Chiński'],
  },
  {
    at: 0.812,
    side: -1,
    w: 2.2,
    h: 0.5,
    y: 2.6,
    bg: '#1d4f91',
    fg: '#fff',
    text: ['ALEJA LIPOWA'],
  },
  {
    at: 0.944,
    side: 1,
    w: 2.2,
    h: 0.8,
    y: 2.3,
    bg: '#6b4a2f',
    fg: '#fff',
    text: ['Stary Zamek', 'Muzeum Miejskie'],
  },
];

function buildSigns(m: Masonry, t: Track): { meshes: THREE.Mesh[]; textures: THREE.Texture[] } {
  const rows = SIGNS.length;
  const RH = 128;
  const W = 512;
  const map = paint(
    W,
    RH * rows,
    (c) =>
      SIGNS.forEach((s, i) => {
        const y = i * RH;
        c.fillStyle = s.fg;
        c.fillRect(0, y, W, RH);
        c.fillStyle = s.bg;
        c.beginPath();
        c.roundRect(6, y + 5, W - 12, RH - 10, 14);
        c.fill();
        c.fillStyle = s.fg;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        // Letters keep their shape whatever the board's proportions.
        const squash = (W / RH) * (s.h / s.w);
        const line = (RH - 16) / s.text.length;
        s.text.forEach((text, k) => {
          let size = line * 0.82;
          do c.font = `700 ${(size -= 1)}px system-ui, sans-serif`;
          while (c.measureText(text).width * squash > W - 44);
          c.save();
          c.translate(W / 2, y + 8 + line * (k + 0.54));
          c.scale(squash, 1);
          c.fillText(text, 0, 0);
          c.restore();
        });
      }),
    { repeat: false, fallback: 0x1d4f91 },
  );
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  SIGNS.forEach((s, i) => {
    const p = t.pointAt(s.at * t.length, s.side * (t.wallOffset + 0.6 + s.w / 2));
    // Facing the drivers: its right is their right.
    const rx = -Math.cos(p.yaw);
    const rz = Math.sin(p.yaw);
    const v = pos.length / 3;
    for (const [a, b] of [
      [-1, 0],
      [1, 0],
      [1, 1],
      [-1, 1],
    ]) {
      pos.push(p.x + (rx * a * s.w) / 2, p.y + s.y + b * s.h, p.z + (rz * a * s.w) / 2);
      uv.push((a + 1) / 2, 1 - (i + 1 - b) / rows);
    }
    idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
    m.goto(p.x, p.z, true);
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
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide }));
  mesh.name = 'signs';
  mesh.castShadow = true;
  return { meshes: [mesh], textures: [map] };
}

// --- the train ---------------------------------------------------------------------------------

/**
 * A regional electric train on line 97. It runs between the two level crossings, along the
 * Koszarawa, calling at the Żywiec Amfiteatr halt, and never reaches the race road.
 */
function buildTrain(terrain: RealTerrain): {
  mesh: THREE.InstancedMesh;
  update(time: number): void;
} {
  // The longest rail line in the map is the main track.
  const lines = loadRails().map((l) => ({ l, n: l.length / 2 }));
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
  const from = nearest(-60, 770) + 40;
  const to = nearest(860, 1236) - 60;
  const halt = nearest(312, 978);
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
