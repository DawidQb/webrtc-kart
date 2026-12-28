import type { Masonry } from './masonry';
import { revolve } from './place';

/** A café chair 0.85 m from (x, z) in the direction `a`, turned towards it. */
function chair(m: Masonry, x: number, g: number, z: number, a: number): void {
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const at = (u: number, v: number): [number, number] => [x + u * c - v * s, z + u * s + v * c];
  const cane = 0xa98557;
  const [sx, sz] = at(0.85, 0);
  m.box(sx, g + 0.43, sz, [0.42, 0.05, 0.42], a, 'wood', cane);
  const [bx, bz] = at(1.05, 0);
  m.box(bx, g + 0.58, bz, [0.04, 0.32, 0.4], a, 'wood', cane);
  for (const v of [-0.18, 0.18]) {
    const [fx, fz] = at(0.67, v);
    m.box(fx, g, fz, [0.035, 0.44, 0.035], a, 'sheet', 0x2b2f31);
    const [hx, hz] = at(1.05, v);
    m.box(hx, g, hz, [0.035, 0.88, 0.035], a, 'sheet', 0x2b2f31);
  }
}

const PETALS = [0xf2c21f, 0xd8412f, 0xf4f0e6, 0x7a52b8, 0xf08a2c, 0xe36a9c];

/** A bed of flowers w × d at height `y`: low mounds of leaves with blossom all over them. */
export function flowers(
  m: Masonry,
  [x, y, z]: [number, number, number],
  [w, d]: [number, number],
  a: number,
  tones: number[] = PETALS,
): void {
  m.busy.push([x, z, Math.hypot(w, d) / 2]);
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const step = 0.34;
  const [nu, nv] = [w, d].map((l) => Math.max(1, Math.round(l / step)));
  for (let i = 0; i < nu; i++)
    for (let j = 0; j < nv; j++) {
      const k = i * 7 + j * 3;
      const u = ((i + 0.5) / nu - 0.5) * w + 0.04 * Math.sin(k * 2.3);
      const v = ((j + 0.5) / nv - 0.5) * d + 0.04 * Math.cos(k * 1.7);
      const [px, pz] = [x + u * c - v * s, z + u * s + v * c];
      const tall = 0.2 + 0.06 * Math.sin(k * 1.9);
      revolve(
        m,
        [px, pz],
        y,
        [
          [0.2, -0.02],
          [0.23, tall * 0.45],
          [0.15, tall * 0.85],
          [0.02, tall],
        ],
        6,
        'bitumen',
        k % 2 ? 0x4f7d33 : 0x5f8c3c,
      );
      const hex = tones[(i + 2 * j) % tones.length];
      for (let q = 0; q < 5; q++) {
        const t = q * 1.257 + k;
        const r = q ? 0.13 : 0;
        const up = y + tall * (q ? 0.9 : 1.08);
        blossom(m, px + Math.cos(t) * r, up, pz + Math.sin(t) * r, 0.075, hex);
      }
    }
}

/** One blossom: a low six-sided cone, seen from all round. */
function blossom(m: Masonry, x: number, y: number, z: number, r: number, hex: number): void {
  revolve(
    m,
    [x, z],
    y,
    [
      [r, 0],
      [0.015, 0.045],
    ],
    5,
    'plaster',
    hex,
  );
}

/** A café table under a parasol. */
export function parasol(m: Masonry, x: number, g: number, z: number, hex = 0xf6f1e4): void {
  m.busy.push([x, z, 1.25]);
  if (m.cafe) return m.cafe(x, g, z, hex);
  m.box(x, g, z, [0.08, 2.5, 0.08], 0, 'wood', 0x8a6a4a);
  // A round table on one leg, and four chairs round it.
  revolve(
    m,
    [x, z],
    g,
    [
      [0.04, 0.68],
      [0.46, 0.7],
      [0.46, 0.74],
      [0.02, 0.745],
    ],
    12,
    'wood',
    0x8f6a48,
  );
  revolve(
    m,
    [x, z],
    g,
    [
      [0.3, 0],
      [0.26, 0.06],
      [0.05, 0.1],
    ],
    8,
    'sheet',
    0x2b2f31,
  );
  for (let k = 0; k < 4; k++) chair(m, x, g, z, 0.5 + x + (k * Math.PI) / 2);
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
    m.face(p, uv, 'plaster', hex);
    m.face([p[0], p[2], p[1]], uv, 'plaster', 0xb9b3a4);
  }
}

/** A wooden bench on iron legs, along `a`. */
export function bench(m: Masonry, x: number, g: number, z: number, a: number): void {
  for (const u of [-0.7, 0, 0.7]) m.busy.push([x + Math.cos(a) * u, z + Math.sin(a) * u, 0.5]);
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
