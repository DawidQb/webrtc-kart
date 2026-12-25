import * as THREE from 'three';
import type { Kit, Outline } from '../kit';

/**
 * Everything that stands in the pictures and in the museum, each in a frame of its own: on the
 * ground at the origin, looking towards -z. The painters' shaders do the rest (brush.ts), so the
 * same lady can walk in Seurat's park and, at midnight, in somebody else's picture.
 */

type P3 = readonly [number, number, number];
const TAU = Math.PI * 2;

export const pick = <T>(list: readonly T[], rnd: () => number): T =>
  list[Math.floor(rnd() * list.length)];

export function ball(k: Kit, r: number, hex: number, at: P3, s: P3 = [1, 1, 1], seg = 8): void {
  k.add(new THREE.SphereGeometry(r, seg, Math.max(4, seg - 2)).scale(...s).translate(...at), hex);
}

/** A round bar from `a` to `b`. */
export function limb(k: Kit, a: P3, b: P3, r0: number, r1: number, hex: number, seg = 6): void {
  const [p, q] = [new THREE.Vector3(...a), new THREE.Vector3(...b)];
  const d = q.clone().sub(p);
  const g = new THREE.CylinderGeometry(r1, r0, d.length(), seg);
  g.applyQuaternion(
    new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()),
  );
  k.add(g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), hex);
}

/** A bent bar through points. */
export function tube(k: Kit, pts: P3[], r: number, hex: number, n = pts.length * 3, seg = 5) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
  k.add(new THREE.TubeGeometry(curve, n, r, seg), hex);
}

const ring = (r: number, n: number, sx = 1, sy = 1, x = 0, y = 0): Outline =>
  Array.from({ length: n }, (_, i): [number, number] => [
    x + Math.cos((i / n) * TAU) * r * sx,
    y + Math.sin((i / n) * TAU) * r * sy,
  ]);

// ---------------------------------------------------------------- The Starry Night

/** A cypress like a dark flame. */
export function cypress(k: Kit, h: number, rnd: () => number): void {
  const greens = [0x1c3326, 0x27452c, 0x3a5a30, 0x152820];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU;
    const [x, z] = i ? [Math.cos(a) * h * 0.06, Math.sin(a) * h * 0.06] : [0, 0];
    const top = h * (i ? 0.5 + rnd() * 0.38 : 1);
    const r = h * (i ? 0.075 : 0.11);
    const g = new THREE.LatheGeometry(
      [
        [0.35, 0],
        [0.95, 0.12],
        [1, 0.3],
        [0.62, 0.52],
        [0.7, 0.62],
        [0.36, 0.8],
        [0.3, 0.86],
        [0, 1],
      ].map(([u, v]) => new THREE.Vector2(u * r, v * top)),
      7,
    );
    // It leans and curls like a flame.
    const pos = g.getAttribute('position');
    for (let j = 0; j < pos.count; j++) {
      const y = pos.getY(j) / h;
      pos.setX(j, pos.getX(j) + Math.sin(y * 7 + i) * h * 0.022 * y);
      pos.setZ(j, pos.getZ(j) + Math.cos(y * 6 + i * 2) * h * 0.02 * y);
    }
    k.add(g.rotateY(rnd() * 6).translate(x, 0, z), greens[i % 4]);
  }
}

const LAMP = 0xffdc5a;

export function cottage(k: Kit, rnd: () => number): void {
  const w = 4 + rnd() * 2.5;
  const d = 4 + rnd() * 2;
  const h = 2.6 + rnd() * 1.4;
  const wall = pick([0x6f8fb8, 0x86a3bd, 0x55749e, 0x9db0b4], rnd);
  k.box(w, h + 1, d, wall, 0, -1);
  k.gableRoof(w + 0.6, d + 0.7, 2 + rnd() * 1.2, pick([0x37475f, 0x7a4a34, 0x2b3a58], rnd), 0, h);
  k.box(0.6, 1.6, 0.6, 0x4a5568, w * 0.28, h + 1.1);
  for (const x of [-w * 0.27, w * 0.2])
    if (rnd() < 0.8) k.box(0.9, 1, 0.12, LAMP, x, 1.1, -d / 2 - 0.03);
}

/** Saint-Rémy's church, with a steeple as thin as a needle. */
export function church(k: Kit): void {
  k.box(6, 6, 12, 0x7f9bbd, 0, -1, 5);
  k.gableRoof(12.6, 6.8, 3.4, 0x33435f, 0, 5, 5, Math.PI / 2);
  k.box(3.4, 11, 3.4, 0x8ba6c4, 0, -1, -2.4);
  k.pyramid(4, 4, 13, 0x2f4266, 0, 10, -2.4);
  for (const y of [3, 7]) k.box(0.8, 1.4, 0.1, LAMP, 0, y, -4.14);
  for (const z of [2, 5, 8]) for (const e of [-1, 1]) k.box(0.1, 1.7, 0.8, LAMP, e * 3.03, 1.6, z);
}

export function olive(k: Kit, rnd: () => number): void {
  tube(
    k,
    [
      [0, -0.4, 0],
      [0.3, 0.9, 0.1],
      [-0.1, 1.9, 0],
    ],
    0.28,
    0x4a3a30,
    5,
  );
  for (let i = 0; i < 4; i++)
    ball(
      k,
      1.1 + rnd() * 0.5,
      pick([0x5f8a5c, 0x7aa07a, 0x3f6f58], rnd),
      [rnd() * 2 - 1, 2.6 + rnd() * 0.8, rnd() * 2 - 1],
      [1, 0.75, 1],
      7,
    );
}

/** The café terrace at night: a yellow awning, a lantern, small tables. */
export function cafe(k: Kit, rnd: () => number): void {
  k.box(13, 9, 5, 0x6f8fb8, 0, -1, 3.2);
  k.gableRoof(13.6, 5.8, 2.6, 0x37475f, 0, 8, 3.2);
  for (const x of [-4.4, -1.5, 1.5, 4.4])
    k.box(1.2, 1.9, 0.14, x > 0 ? LAMP : 0x35589a, x, 4.9, 0.66);
  k.box(11, 3.6, 0.2, 0xf0b63a, 0, 0, 0.62);
  k.slab(
    [
      [-0.6, 3.9],
      [3.6, 2.9],
      [3.6, 3.15],
      [-0.6, 4.3],
    ],
    11.6,
    0xf4c43c,
    0,
    0,
    0,
    Math.PI / 2,
  );
  for (const x of [-5.5, 5.5]) limb(k, [x, 0, -3.3], [x, 3, -3.3], 0.07, 0.07, 0x3a5a4a, 5);
  k.box(0.5, 0.7, 0.5, 0xfff2a6, 0, 3.4, -0.4);
  for (let i = 0; i < 6; i++) {
    const [x, z] = [-4.6 + (i % 3) * 4.4 + rnd(), i < 3 ? -1 : -2.7];
    k.cyl(0.55, 0.55, 0.06, 10, 0xf4ead0, x, 0.85, z);
    k.cyl(0.05, 0.05, 0.85, 5, 0x3a4a5a, x, 0, z);
    for (const e of [-1, 1]) k.box(0.42, 0.5, 0.42, 0xc06a34, x + e * 0.95, 0, z);
  }
}

// ---------------------------------------------------------------- The Great Wave

const FOAM = 0xf6efdc;

/** An oshiokuri boat, its rowers bent low. `lift`: it goes with the swell (drawn by the shader). */
export function barge(k: Kit, rnd: () => number): void {
  const n = 9;
  const half = 6.5;
  const p = (i: number, e: number, up: number): number[] => {
    const u = (i / n) * 2 - 1;
    const w = 1.25 * Math.sqrt(Math.max(0, 1 - u ** 4 * 0.98)) * (up ? 1 : 0.55);
    return [e * w, (up ? 0.95 : -0.35) + 1.7 * Math.abs(u) ** 3.2, u * half];
  };
  const pos: number[] = [];
  const quad = (a: number[], b: number[], c: number[], d: number[]) =>
    pos.push(...a, ...b, ...c, ...a, ...c, ...d);
  for (let i = 0; i < n; i++) {
    for (const e of [-1, 1]) quad(p(i, e, 0), p(i + 1, e, 0), p(i + 1, e, 1), p(i, e, 1));
    quad(p(i, -1, 0), p(i + 1, -1, 0), p(i + 1, 1, 0), p(i, 1, 0));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  k.add(g, 0xd9b36a);
  for (let i = 0; i < 4; i++)
    for (const e of [-1, 1]) {
      const z = -3 + i * 1.8;
      ball(k, 0.46, 0x2a4a7a, [e * 0.5, 0.95, z], [0.9, 0.8, 1.2], 6);
      ball(k, 0.24, 0xe8c79a, [e * 0.5, 1.3, z - 0.5], [1, 1, 1], 6);
      limb(k, [e * 0.7, 1.1, z], [e * 3.4, -0.1, z + 1.2 + rnd() * 0.3], 0.05, 0.05, 0xb98a4a, 4);
    }
}

/** The profile of a wave about to break: across (the crest hangs over +x), up. */
const HOOK: readonly (readonly [number, number])[] = [
  [-1.05, 0],
  [-0.78, 0.22],
  [-0.56, 0.5],
  [-0.32, 0.8],
  [-0.05, 0.97],
  [0.24, 1],
  [0.5, 0.92],
  [0.68, 0.76],
  [0.74, 0.62],
  [0.6, 0.72],
  [0.4, 0.77],
  [0.18, 0.72],
  [0.02, 0.56],
  [-0.06, 0.36],
  [-0.02, 0.16],
  [0.12, 0],
];

/** A bar that gets thinner towards its end. */
function taper(k: Kit, pts: P3[], r0: number, r1: number, hex: number, n: number, seg = 5): void {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
  const g = new THREE.TubeGeometry(curve, n, 1, seg);
  const pos = g.getAttribute('position');
  const c = new THREE.Vector3();
  for (let i = 0; i <= n; i++) {
    curve.getPointAt(i / n, c);
    const r = r0 + (r1 - r0) * (i / n) ** 0.8;
    for (let j = 0; j <= seg; j++) {
      const q = i * (seg + 1) + j;
      pos.setXYZ(
        q,
        c.x + (pos.getX(q) - c.x) * r,
        c.y + (pos.getY(q) - c.y) * r,
        c.z + (pos.getZ(q) - c.z) * r,
      );
    }
  }
  k.add(g, hex);
}

/**
 * A great wave, `h` high and `long` metres along z, breaking towards +x with claws of foam. Its
 * stripes run with the water, up the back and down the hollow, as Hokusai cut them.
 */
export function greatWave(k: Kit, h: number, long: number, rnd: () => number, claws = 1): void {
  const big = h > 7;
  const rows = big ? 40 : 18;
  const wide = h * 0.95;
  const hook = new THREE.SplineCurve(HOOK.map(([x, y]) => new THREE.Vector2(x, y)));
  const profile = hook.getPoints(rows);
  /** Row in which the crest's foam begins (at the back) and ends (under the lip). */
  const [back, lip] = [4.4 / (HOOK.length - 1), 8.1 / (HOOK.length - 1)].map((f) => f * rows);
  const at = (u: number, j: number): number[] => {
    // Highest in the middle, falling away to nothing at both ends.
    const f = Math.max(0, Math.cos((u * Math.PI) / 2)) ** 0.75;
    const a = profile[Math.floor(j)];
    const b = profile[Math.min(rows, Math.floor(j) + 1)];
    const [x, y] = [a.x + (b.x - a.x) * (j % 1), a.y + (b.y - a.y) * (j % 1)];
    const curl = Math.min(1, f * 1.2);
    return [
      x * (0.45 + 0.55 * curl) * wide - (1 - f) * wide * 0.35,
      Math.max(-0.6, y * h * f - 0.6),
      u * (long / 2) + Math.sin((j / rows) * 9) * h * 0.05,
    ];
  };
  // Stripes, uneven, that lean into the break and get narrow towards the lip.
  const n = Math.round(long / (big ? 0.62 : 1.1));
  const edge: number[] = [0];
  for (let i = 0; i < n; i++) edge.push(edge[i] + 0.4 + rnd() * (i % 2 ? 0.7 : 1.3));
  const bend = (i: number, j: number) => {
    const u = (edge[i] / edge[n]) * 2 - 1;
    return (
      u + (1 - u * u) * (0.1 * Math.sin((j / rows) * 5 + 0.6) + 0.02 * Math.sin(u * 23 + j * 0.3))
    );
  };
  const strip = (i: number, j0: number, j1: number, hex: number) => {
    const g = new THREE.BufferGeometry();
    const [pos, normal, idx]: [number[], number[], number[]] = [[], [], []];
    const [p, q, v] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    for (let j = j0; j <= j1; j++)
      for (const e of [i, i + 1]) {
        const u = bend(e, j);
        pos.push(...at(u, j));
        p.set(...(at(u + 0.01, j) as [number, number, number]));
        p.sub(v.set(...(at(u - 0.01, j) as [number, number, number])));
        q.set(...(at(u, Math.min(rows, j + 1)) as [number, number, number]));
        q.sub(v.set(...(at(u, Math.max(0, j - 1)) as [number, number, number])));
        v.crossVectors(q, p).normalize();
        normal.push(v.x, v.y, v.z);
      }
    for (let a = 0; a < (j1 - j0) * 2; a += 2) idx.push(a, a + 1, a + 3, a, a + 3, a + 2);
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
    g.setIndex(idx);
    k.add(g, hex);
  };
  const deep = [0x1e3d6e, 0x23477c, 0x19335f];
  const light = [0x5c86a8, 0x9fbcc4, 0x3f6a96, 0xf0ead6];
  for (let i = 0; i < n; i++) {
    // The foam reaches down the back in tongues.
    const j0 = Math.round(back + (rnd() - 0.5) * rows * 0.16);
    const j1 = Math.round(lip + (rnd() - 0.3) * rows * 0.05);
    strip(i, 0, j0, i % 4 === 3 ? light[2] : deep[i % 3]);
    strip(i, j0, j1, FOAM);
    strip(i, j1, rows, i % 2 ? light[Math.floor(rnd() * 3.35)] : deep[i % 3]);
  }
  // Its rim breaks up into claws, each with fingers, all hooked the same way.
  k.detail(() => {
    const m = Math.round((long / h) * 9 * claws);
    for (let i = 0; i < m; i++) {
      const u = -0.8 + (1.6 * (i + rnd() * 0.7)) / m;
      const j = lip - rnd() * rows * 0.13;
      const [x, y, z] = at(u, j);
      if (y < h * 0.45) continue;
      const s = h * (0.05 + rnd() * 0.045) * (big ? 1 : 1.3);
      const lean = (rnd() - 0.5) * 0.9;
      const p = (a: number, b: number, c: number): P3 => [
        x + a * s,
        y + b * s,
        z + (c + a * lean) * s,
      ];
      taper(
        k,
        [p(-0.7, 0.1, 0), p(0.5, 0.35, 0), p(1.5, -0.1, 0), p(1.9, -0.9, 0), p(1.5, -1.6, 0)],
        s * 0.42,
        0.02,
        FOAM,
        7,
      );
      for (const e of [-1, 1]) {
        const f = 0.45 + rnd() * 0.3;
        taper(
          k,
          [p(0.1, 0.15, 0), p(0.9, 0.1, e * f), p(1.3, -0.5, e * f * 1.5), p(1, -1.1, e * f * 1.5)],
          s * 0.26,
          0.015,
          FOAM,
          6,
          4,
        );
      }
    }
    // Spray.
    for (let i = 0; i < m * 1.5; i++) {
      const [x, y, z] = at(rnd() * 1.2 - 0.6, lip);
      if (y > h * 0.55)
        ball(
          k,
          h * (0.005 + rnd() * 0.009),
          FOAM,
          [x + (0.05 + rnd() * 0.3) * h, y - (rnd() - 0.45) * h * 0.4, z + rnd()],
          [1, 1, 1],
          5,
        );
    }
  });
}

// ---------------------------------------------------------------- La Grande Jatte

const SKIN = 0xe9c09a;

/** A lady in a bustle, with a parasol. */
export function lady(k: Kit, rnd: () => number, dress?: number): void {
  const c = dress ?? pick([0x5b3f7a, 0x2f3f6a, 0xb0503a, 0x7a3550, 0xd8924a, 0x3c5a4a], rnd);
  k.lathe(
    [
      [0.62, 0],
      [0.56, 0.4],
      [0.34, 0.95],
      [0.2, 1.1],
      [0.27, 1.38],
      [0.2, 1.52],
      [0.07, 1.56],
    ],
    9,
    c,
  );
  // The bustle.
  ball(k, 0.42, c, [0, 0.92, 0.36], [0.85, 0.7, 0.9], 7);
  ball(k, 0.15, SKIN, [0, 1.7, -0.02], [1, 1.15, 1], 7);
  k.cyl(0.2, 0.24, 0.07, 9, 0x2f2a3a, 0, 1.8);
  k.cyl(0.11, 0.14, 0.16, 7, 0xc8502f, 0, 1.86);
  limb(k, [0.24, 1.38, 0], [0.34, 1.15, -0.32], 0.06, 0.05, c, 5);
  if (rnd() < 0.8) {
    limb(k, [0.34, 1.1, -0.32], [0.3, 2.35, -0.15], 0.02, 0.02, 0x6a4a2a, 4);
    const shade = pick([0xe8703a, 0xf3e3b0, 0x9a5a9a, 0x5a86c0, 0xd94f5a], rnd);
    k.add(new THREE.ConeGeometry(0.8, 0.4, 9).translate(0.3, 2.3, -0.15), shade);
  }
}

export function gent(k: Kit, rnd: () => number, coat = 0x2c2c3e): void {
  for (const e of [-1, 1]) limb(k, [e * 0.12, 0, 0], [e * 0.1, 0.85, 0], 0.09, 0.11, 0x54505e, 5);
  k.lathe(
    [
      [0.27, 0.72],
      [0.22, 1.05],
      [0.27, 1.38],
      [0.18, 1.5],
      [0.07, 1.54],
    ],
    8,
    coat,
  );
  ball(k, 0.15, SKIN, [0, 1.68, 0], [1, 1.15, 1], 7);
  k.cyl(0.22, 0.22, 0.03, 9, 0x1c1a24, 0, 1.8);
  k.cyl(0.15, 0.14, 0.27, 8, 0x1c1a24, 0, 1.82);
  for (const e of [-1, 1])
    limb(k, [e * 0.27, 1.38, 0], [e * 0.33, 0.85, -0.08], 0.065, 0.05, coat, 5);
  if (rnd() < 0.6) limb(k, [0.34, 0.85, -0.1], [0.42, 0, -0.3], 0.02, 0.02, 0x7a5030, 4);
}

/** Somebody sitting in the grass. */
export function sitter(k: Kit, rnd: () => number): void {
  const c = pick([0xf2e9d8, 0xb04a5a, 0x3d6aa8, 0xd9a03c], rnd);
  k.lathe(
    [
      [0.3, 0],
      [0.26, 0.35],
      [0.24, 0.62],
      [0.07, 0.7],
    ],
    8,
    c,
  );
  ball(k, 0.15, SKIN, [0, 0.86, 0], [1, 1.1, 1], 7);
  k.cyl(0.26, 0.28, 0.05, 9, 0xe3c878, 0, 0.95);
  k.cyl(0.12, 0.14, 0.12, 7, 0xe3c878, 0, 1);
  limb(k, [0.1, 0.12, -0.2], [0.18, 0.12, -1], 0.1, 0.07, pick([0x4a4a66, 0x8a3a4a], rnd), 5);
}

/** The tree crowns of the Grande Jatte. */
export function parkTree(k: Kit, rnd: () => number, h = 9): void {
  tube(
    k,
    [
      [0, -0.5, 0],
      [0.15, h * 0.3, 0],
      [-0.1, h * 0.7, 0.1],
    ],
    0.3,
    0x6a4a4a,
    5,
  );
  for (let i = 0; i < 7; i++) {
    const a = rnd() * TAU;
    const r = i ? h * 0.2 : 0;
    ball(
      k,
      h * (0.17 + rnd() * 0.08),
      pick([0x3f7f3c, 0x5c9a44, 0x86b04a, 0x2f6a4a], rnd),
      [Math.cos(a) * r, h * (0.72 + rnd() * 0.28), Math.sin(a) * r],
      [1, 0.8, 1],
      8,
    );
  }
}

export function dog(k: Kit, hex = 0x2a2024): void {
  ball(k, 0.3, hex, [0, 0.45, 0], [0.7, 0.75, 1.5], 7);
  ball(k, 0.17, hex, [0, 0.68, -0.52], [0.9, 0.9, 1.3], 6);
  for (const [x, z] of [
    [-0.13, -0.3],
    [0.13, -0.3],
    [-0.13, 0.3],
    [0.13, 0.3],
  ])
    limb(k, [x, 0, z], [x, 0.4, z], 0.05, 0.06, hex, 4);
  tube(
    k,
    [
      [0, 0.55, 0.4],
      [0, 0.8, 0.62],
      [0, 0.98, 0.5],
    ],
    0.04,
    hex,
    5,
    4,
  );
}

/** The lady's monkey on its lead, tail up. */
export function monkey(k: Kit): void {
  ball(k, 0.22, 0x5a3c2c, [0, 0.3, 0.05], [0.8, 0.9, 1.3], 6);
  ball(k, 0.14, 0x6a4834, [0, 0.52, -0.25], [1, 1, 1], 6);
  tube(
    k,
    [
      [0, 0.35, 0.3],
      [0, 0.7, 0.6],
      [0, 1, 0.45],
      [0, 0.92, 0.25],
    ],
    0.035,
    0x5a3c2c,
    8,
    4,
  );
}

export function sailboat(k: Kit, sail = 0xfffaf0): void {
  k.slab(
    [
      [-1.8, 0.5],
      [-1.2, -0.1],
      [1.3, -0.1],
      [2, 0.6],
    ],
    1,
    0x8a4a34,
  );
  limb(k, [0.2, 0.3, 0], [0.2, 5.6, 0], 0.06, 0.04, 0x6a4a2a, 4);
  k.slab(
    [
      [0.3, 0.9],
      [2.4, 1],
      [0.3, 5.4],
    ],
    0.06,
    sail,
  );
  k.slab(
    [
      [0.1, 1],
      [0.1, 4.8],
      [-1.7, 0.9],
    ],
    0.06,
    sail,
  );
}

// ---------------------------------------------------------------- Grunwald

export const POLISH = { cloth: 0xb0232a, steel: 0xb8b4a8 } as const;
export const TEUTONIC = { cloth: 0xe9e2cf, steel: 0x9aa0a4 } as const;

/** A knight on horseback; `cross`: one of the Order. */
export function knight(
  k: Kit,
  rnd: () => number,
  { order = false, arm = 'lance' as 'lance' | 'sword' | 'none', horse = 0 } = {},
): void {
  const side = order ? TEUTONIC : POLISH;
  const coat = horse || pick([0x3a2418, 0x6a3f22, 0x8a8278, 0x201812, 0xa5764a], rnd);
  const cloth = order ? side.cloth : pick([0xb0232a, 0x2a4a80, 0xc8962c, 0x3f6a3a, 0x7a2a5a], rnd);
  // The horse rears a little, or not.
  const up = rnd() < 0.35 ? 0.42 : 0.06;
  const tilt = (y: number, z: number): [number, number] => {
    const [c, s] = [Math.cos(up), Math.sin(up)];
    return [1.45 + (y - 1.45) * c - (z - 0.8) * s, 0.8 + (z - 0.8) * c + (y - 1.45) * s];
  };
  const at = (x: number, y: number, z: number): P3 => {
    const [a, b] = tilt(y, z);
    return [x, a, b];
  };
  const [by, bz] = tilt(1.45, 0);
  k.add(
    new THREE.SphereGeometry(0.62, 8, 6).scale(0.72, 0.8, 1.75).rotateX(up).translate(0, by, bz),
    coat,
  );
  k.add(
    new THREE.CylinderGeometry(0.62, 0.86, 1.05, 8, 1, true)
      .scale(0.78, 1, 1.35)
      .rotateX(up)
      .translate(0, by - 0.2, bz),
    cloth,
  );
  limb(k, at(0, 1.7, -0.75), at(0, 2.45, -1.35), 0.32, 0.2, coat, 6);
  limb(k, at(0, 2.5, -1.25), at(0, 2.2, -1.95), 0.2, 0.12, coat, 6);
  for (const e of [-1, 1]) {
    const front = up > 0.2;
    limb(
      k,
      at(e * 0.26, 1.2, -0.75),
      front ? at(e * 0.26, 0.5, -1.35) : [e * 0.26, 0, -0.9],
      0.14,
      0.09,
      coat,
      5,
    );
    limb(k, at(e * 0.26, 1.2, 0.8), [e * 0.28, 0, 0.95], 0.16, 0.09, coat, 5);
  }
  tube(k, [at(0, 1.7, 1.05), at(0, 1.4, 1.5), at(0, 0.7, 1.55)], 0.1, 0x1a120c, 5, 4);
  // The rider.
  const [ry, rz] = tilt(2.1, 0.1);
  k.at(0, ry - 2.1, rz - 0.1, 0, () => {
    k.lathe(
      [
        [0.34, 1.95],
        [0.28, 2.3],
        [0.34, 2.7],
        [0.24, 2.9],
        [0.1, 2.94],
      ],
      8,
      cloth,
    );
    ball(k, 0.2, side.steel, [0, 3.14, 0], [1, 1.15, 1.05], 7);
    k.box(0.3, 0.05, 0.12, 0x1c1814, 0, 3.12, -0.17);
    const plume = order ? 0x22201e : pick([0xd8452f, 0xf0e6d0, 0x2a5a9a], rnd);
    tube(
      k,
      [
        [0, 3.34, 0],
        [0, 3.65, 0.16],
        [0, 3.5, 0.5],
      ],
      0.07,
      plume,
      5,
      4,
    );
    for (const e of [-1, 1])
      limb(k, [e * 0.3, 2.1, 0], [e * 0.52, 1.25, -0.25], 0.15, 0.1, side.steel, 5);
    // A shield on the left arm: a black cross on white, or the colours of a Polish banner.
    k.box(0.09, 0.85, 0.62, order ? 0xf2ecda : cloth, -0.55, 2.05, -0.12);
    if (order) {
      k.box(0.1, 0.8, 0.13, 0x16130f, -0.57, 2.07, -0.12);
      k.box(0.1, 0.14, 0.58, 0x16130f, -0.57, 2.45, -0.12);
      k.slab(
        [
          [-0.5, 1.4],
          [0.5, 1.4],
          [0.26, 2.8],
          [-0.26, 2.8],
        ],
        0.06,
        side.cloth,
        0,
        0,
        0.3,
      );
      k.box(0.12, 0.8, 0.03, 0x16130f, 0, 1.75, 0.35);
      k.box(0.46, 0.12, 0.03, 0x16130f, 0, 2.2, 0.35);
    }
    if (arm === 'lance') {
      limb(k, [0.34, 2.65, 0], [0.62, 2.35, -0.35], 0.1, 0.08, side.steel, 5);
      const lean = (rnd() - 0.5) * 0.9;
      limb(k, [0.62, 1.7, -0.3], [0.62 + lean, 6.1, -1.1 - rnd()], 0.05, 0.03, 0x4a3018, 4);
    } else if (arm === 'sword') {
      limb(k, [0.34, 2.65, 0], [0.75, 3.3, -0.2], 0.11, 0.08, side.steel, 5);
      limb(k, [0.75, 3.2, -0.2], [0.98, 4.7, -0.5], 0.05, 0.02, 0xd8dad8, 4);
      k.box(0.36, 0.06, 0.06, 0xc8a040, 0.78, 3.42, -0.23);
    }
  });
}

/** A soldier on foot, to fill the field: few faces, many colours. */
export function soldier(k: Kit, rnd: () => number, order: boolean): void {
  const cloth = order
    ? pick([0xe9e2cf, 0xd8d0ba, 0x3a3634], rnd)
    : pick([0xb0232a, 0x2a4a80, 0xc8962c, 0x7a5a3a], rnd);
  k.add(new THREE.CylinderGeometry(0.2, 0.36, 1.45, 5).translate(0, 0.8, 0), cloth);
  k.add(
    new THREE.SphereGeometry(0.2, 6, 4).scale(1, 1.2, 1).translate(0, 1.72, 0),
    order ? 0x9aa0a4 : 0xb8b4a8,
  );
  const lean = (rnd() - 0.5) * 1.4;
  limb(k, [0.36, 0.7, -0.1], [0.36 + lean, 3 + rnd() * 1.8, -0.8], 0.04, 0.03, 0x4a3018, 3);
  if (rnd() < 0.7)
    k.box(
      0.55,
      0.75,
      0.08,
      order ? 0xf2ecda : pick([0x8e1f20, 0xe0b43a, 0x2f4f86], rnd),
      -0.2,
      0.7,
      -0.36,
    );
}

/** A banner on its pole: 0 the White Eagle, 1 the Order's cross, 2 the Pahonia, 3 plain stripes. */
export function banner(k: Kit, kind: number, h = 8): void {
  limb(k, [0, 0, 0], [0, h, 0], 0.07, 0.05, 0x4a3018, 5);
  const [w, t] = [2.7, 2.3];
  const ground = [0xb3202a, 0xeee6d2, 0xa8202c, 0x2f4f86][kind % 4];
  const n = 5;
  for (let i = 0; i < n; i++) {
    // The cloth waves.
    const z = Math.sin(i * 1.5) * 0.22;
    const z2 = Math.sin((i + 1) * 1.5) * 0.22;
    const g = new THREE.BufferGeometry();
    const [x0, x1] = [(i / n) * w, ((i + 1) / n) * w];
    const y0 = h - 0.2;
    g.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(
        [x0, y0, z, x1, y0, z2, x1, y0 - t, z2, x0, y0, z, x1, y0 - t, z2, x0, y0 - t, z],
        3,
      ),
    );
    k.add(g, kind % 4 === 3 ? (i % 2 ? 0xe0b43a : ground) : ground);
  }
  const mid = h - 0.2 - t / 2;
  for (const e of [-1, 1])
    k.at(0, 0, 0, 0, () => {
      const z = e * 0.3;
      if (kind % 4 === 0) {
        // The eagle: body, wings, tail.
        ball(k, 0.32, 0xf4efe2, [w / 2, mid, z], [0.8, 1.3, 0.2], 6);
        ball(k, 0.16, 0xf4efe2, [w / 2 + 0.05, mid + 0.55, z], [1, 1, 0.3], 6);
        for (const s of [-1, 1])
          k.slab(
            [
              [w / 2 + s * 0.15, mid - 0.1],
              [w / 2 + s * 0.95, mid - 0.45],
              [w / 2 + s * 0.9, mid + 0.62],
              [w / 2 + s * 0.2, mid + 0.35],
            ],
            0.04,
            0xf4efe2,
            0,
            0,
            z,
          );
      } else if (kind % 4 === 1) {
        k.box(0.42, t * 0.94, 0.04, 0x16130f, w / 2, mid - t * 0.47, z);
        k.box(w * 0.9, 0.42, 0.04, 0x16130f, w / 2, mid - 0.21, z);
      } else if (kind % 4 === 2) {
        ball(k, 0.4, 0xf4efe2, [w / 2, mid - 0.15, z], [1.3, 0.6, 0.2], 6);
        limb(k, [w / 2 + 0.4, mid, z], [w / 2 + 0.72, mid + 0.4, z], 0.12, 0.09, 0xf4efe2, 4);
        limb(k, [w / 2, mid, z], [w / 2, mid + 0.6, z], 0.16, 0.12, 0xf4efe2, 4);
        limb(k, [w / 2 - 0.1, mid + 0.4, z], [w / 2 - 0.5, mid + 0.85, z], 0.05, 0.02, 0xf4efe2, 4);
      }
    });
}

/** A windmill's worth of broken lances, shields and helmets in the grass. */
export function wreck(k: Kit, rnd: () => number): void {
  for (let i = 0; i < 3; i++) {
    const a = rnd() * TAU;
    limb(
      k,
      [0, 0.1, 0],
      [Math.cos(a) * 2.2, 0.15 + rnd() * 0.6, Math.sin(a) * 2.2],
      0.05,
      0.04,
      0x5a3c20,
      4,
    );
  }
  k.box(0.6, 0.08, 0.8, rnd() < 0.5 ? 0xeee6d2 : 0xa8202c, 0.7, 0.08, 0.3, rnd() * 3);
  ball(k, 0.2, 0x9aa0a4, [-0.5, 0.15, 0.6]);
}

// ---------------------------------------------------------------- Klimt

const GOLD = 0xdcaa3a;

/** The Tree of Life: its branches end in spirals. `h`: how high; it reaches out to both sides. */
export function treeOfLife(k: Kit, h: number, rnd: () => number): void {
  tube(
    k,
    [
      [-h * 0.05, -0.5, 0],
      [0, h * 0.2, 0],
      [h * 0.02, h * 0.42, 0],
    ],
    h * 0.045,
    GOLD,
    8,
    7,
  );
  const spiral = (x: number, y: number, r: number, turn: number, start: number, thick: number) => {
    const pts: P3[] = [];
    for (let i = 0; i <= 26; i++) {
      const f = i / 26;
      const a = start + turn * f * TAU * 2.1;
      const q = r * (1 - f * 0.88);
      pts.push([x + Math.cos(a) * q, y + Math.sin(a) * q, (rnd() - 0.5) * 0.06]);
    }
    tube(k, pts, thick, GOLD, 52, 4);
    ball(k, r * 0.17, 0xf4e6c0, [x, y, 0], [1, 1, 0.5], 7);
    ball(k, r * 0.1, rnd() < 0.5 ? 0x2f6f7a : 0xb2402e, [x, y, -r * 0.06], [1, 1, 0.8], 6);
  };
  const branch = (a: number, len: number, r: number, turn: number, y0: number) => {
    const [cx, cy] = [Math.cos(a) * len, y0 + Math.sin(a) * len * 0.8];
    // It joins the spiral at the rim.
    const start = a + (turn > 0 ? -Math.PI / 2 : Math.PI / 2);
    const rim: P3 = [cx + Math.cos(start) * r, cy + Math.sin(start) * r, 0];
    tube(
      k,
      [
        [0, y0 - h * 0.04, 0],
        [rim[0] * 0.45, y0 + (rim[1] - y0) * 0.35, 0],
        [rim[0] * 0.8, y0 + (rim[1] - y0) * 0.75, 0],
        rim,
      ],
      h * 0.017,
      GOLD,
      12,
      5,
    );
    spiral(cx, cy, r, turn, start, h * 0.0125);
  };
  const y0 = h * 0.42;
  const arms: [number, number, number, number][] = [
    [0.12, 0.62, 0.13, 1],
    [0.55, 0.58, 0.15, -1],
    [0.98, 0.5, 0.13, 1],
    [1.42, 0.56, 0.12, -1],
    [1.86, 0.52, 0.14, 1],
    [2.28, 0.54, 0.13, -1],
    [2.68, 0.6, 0.15, 1],
    [3.05, 0.62, 0.12, -1],
    [0.34, 0.3, 0.09, 1],
    [1.18, 0.27, 0.08, -1],
    [2.05, 0.28, 0.08, 1],
    [2.84, 0.32, 0.09, -1],
  ];
  for (const [a, l, r, t] of arms) branch(a, l * h, r * h, t, y0);
  // The black bird.
  ball(k, h * 0.022, 0x16120f, [h * 0.2, h * 0.62, -0.1], [1.8, 1, 0.8], 6);
}

/** The Kiss: two people in one cloak of gold, on the edge of a meadow of flowers. */
export function kiss(k: Kit): void {
  ball(k, 3.2, 0x4f7a34, [0, -1.5, 0.4], [1.5, 0.75, 1], 9);
  // His cloak, with black and white oblongs; hers, with rounds of flowers.
  k.lathe(
    [
      [1.35, 0.6],
      [1.45, 1.6],
      [1.3, 2.9],
      [0.95, 4],
      [0.5, 4.6],
      [0.2, 4.75],
    ],
    12,
    GOLD,
    0.35,
  );
  for (let i = 0; i < 16; i++) {
    const a = -2.7 + (i % 4) * 0.36;
    const y = 1 + Math.floor(i / 4) * 0.72;
    const r = 1.44 - Math.max(0, y - 1.6) * 0.17;
    k.at(0.35 + Math.cos(a) * -r, y, Math.sin(a) * r, 0, () =>
      k.box(0.26, 0.5, 0.1, [0x16120f, 0xf2ead6, 0x9a9a94][i % 3]),
    );
  }
  k.lathe(
    [
      [0.75, 0.5],
      [0.85, 1.5],
      [0.7, 2.7],
      [0.4, 3.4],
      [0.1, 3.5],
    ],
    10,
    0xe6b84a,
    -0.65,
    0,
    -0.7,
  );
  for (let i = 0; i < 14; i++) {
    const y = 0.9 + (i % 7) * 0.36;
    const a = -1.2 - (i % 3) * 0.5;
    ball(
      k,
      0.17,
      [0xc8402e, 0x3f6fb0, 0x8a4f9a, 0x4f9a5a][i % 4],
      [-0.65 + Math.cos(a) * 0.85, y, -0.7 + Math.sin(a) * 0.85],
      [1, 1, 0.5],
      6,
    );
  }
  // Heads: his dark, wreathed; hers with flowers in red hair, eyes closed.
  ball(k, 0.42, 0x2a1c14, [0.18, 4.75, -0.55], [1, 1.1, 1]);
  ball(k, 0.34, 0xdba882, [0.02, 4.62, -0.8], [0.9, 1, 0.8]);
  ball(k, 0.4, 0xa8482a, [-0.5, 4.2, -0.75], [1.1, 1, 1]);
  ball(k, 0.31, 0xf0d2b4, [-0.42, 4.2, -1.02], [0.95, 1.1, 0.7]);
  for (const [x, y] of [
    [-0.8, 4.4],
    [-0.62, 4.58],
    [-0.36, 4.6],
    [0.3, 5.1],
  ])
    ball(k, 0.09, 0xf4efe2, [x, y, -0.95], [1, 1, 0.6], 5);
  limb(k, [0.6, 3.7, -0.9], [-0.35, 3.9, -1.2], 0.12, 0.09, 0xdba882, 5);
}

/** A birch of Klimt's woods. */
export function birch(k: Kit, rnd: () => number, h = 14): void {
  const r = 0.28 + rnd() * 0.14;
  k.cyl(r * 0.7, r, h, 7, 0xe9e4d6, 0, -0.4);
  k.detail(() => {
    for (let i = 0; i < 12; i++) {
      const y = rnd() * h * 0.92;
      const a = rnd() * TAU;
      k.box(
        r * 1.1,
        0.12 + rnd() * 0.2,
        0.05,
        0x2a2622,
        Math.cos(a) * r * 0.86,
        y,
        Math.sin(a) * r * 0.86,
        Math.PI / 2 - a,
      );
    }
  });
}

export function sunflower(k: Kit, rnd: () => number): void {
  const h = 1.6 + rnd() * 0.9;
  limb(k, [0, 0, 0], [0.05, h, 0], 0.05, 0.04, 0x5a7a34, 4);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU;
    k.add(
      new THREE.ConeGeometry(0.11, 0.36, 4)
        .rotateZ(-Math.PI / 2)
        .translate(0.38, 0, 0)
        .rotateZ(a)
        .translate(0.05, h, -0.06),
      0xf2b92e,
    );
  }
  ball(k, 0.26, 0x5a3a1c, [0.05, h, -0.08], [1, 1, 0.4], 8);
  for (const e of [-1, 1]) ball(k, 0.24, 0x5f8a3a, [e * 0.24, h * 0.5, 0], [1.3, 0.3, 0.7], 5);
}

// ---------------------------------------------------------------- The Scream

/** The one who screams, twice as high as a man; the mouth is drawn apart (it moves). */
export function screamer(k: Kit): void {
  const cloth = 0x241f33;
  const skin = 0xd8c08a;
  tube(
    k,
    [
      [0.5, 0, 0],
      [-0.1, 0.8, 0],
      [0.25, 1.7, 0],
      [0, 2.5, 0],
    ],
    0.46,
    cloth,
    12,
    8,
  );
  ball(k, 0.62, cloth, [0, 2.45, 0], [1.1, 0.6, 0.75]);
  // A head like a pear upside down.
  k.add(new THREE.SphereGeometry(0.5, 10, 8).scale(0.88, 1.15, 0.8).translate(0, 3.5, -0.05), skin);
  ball(k, 0.33, skin, [0, 3.02, -0.1], [0.85, 1.1, 0.85]);
  for (const e of [-1, 1]) {
    ball(k, 0.13, 0xf0e4bc, [e * 0.19, 3.6, -0.42], [1, 1.15, 0.5], 7);
    ball(k, 0.055, 0x181420, [e * 0.19, 3.6, -0.49], [1, 1, 0.6], 6);
    // Hands over the ears.
    limb(k, [e * 0.55, 2.35, -0.05], [e * 0.75, 2.75, -0.35], 0.2, 0.13, cloth, 6);
    limb(k, [e * 0.75, 2.75, -0.35], [e * 0.44, 3.25, -0.3], 0.11, 0.1, skin, 6);
    ball(k, 0.17, skin, [e * 0.44, 3.4, -0.26], [0.6, 1.5, 0.9], 6);
  }
  for (const e of [-1, 1]) k.box(0.05, 0.06, 0.05, 0x3a2a30, e * 0.04, 3.36, -0.47);
}

// ---------------------------------------------------------------- Leonardo's notebook

/** A gear lying in the x/y plane, `n` teeth. */
export function gear(k: Kit, r: number, n: number, depth = 0.8, hex = 0xb08a50): void {
  const o: Outline = [];
  for (let i = 0; i < n; i++)
    for (const [f, q] of [
      [0, 0.86],
      [0.22, 1],
      [0.5, 1],
      [0.72, 0.86],
    ]) {
      const a = ((i + f) / n) * TAU;
      o.push([Math.cos(a) * r * q, Math.sin(a) * r * q]);
    }
  const holes: Outline[] = [];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU;
    holes.push(ring(r * 0.2, 8, 1, 1, Math.cos(a) * r * 0.48, Math.sin(a) * r * 0.48).reverse());
  }
  k.slab(o, depth, hex, 0, 0, 0, 0, holes);
  k.add(
    new THREE.CylinderGeometry(r * 0.14, r * 0.14, depth * 1.8, 8).rotateX(Math.PI / 2),
    0x7a5a34,
  );
}

/** The body of his flying machine; the wings are apart, as they beat. */
export function flyer(k: Kit): void {
  tube(
    k,
    [
      [0, 0, -3],
      [0, -0.3, 0],
      [0, 0.1, 3.6],
    ],
    0.16,
    0x8a6238,
    8,
    5,
  );
  // The pilot, lying down and pedalling.
  ball(k, 0.36, 0x7a4a3a, [0, 0.3, -0.3], [0.8, 0.7, 2.1], 7);
  ball(k, 0.26, 0xd9b48a, [0, 0.45, -1.35], [1, 1, 1], 7);
  k.slab(
    [
      [0, 0],
      [-1.5, 1.6],
      [0, 1.2],
      [1.5, 1.6],
    ],
    0.05,
    0xe0c790,
    0,
    0,
    3.6,
  );
}

/** One wing (towards +x), ribbed like a bat's. */
export function wing(k: Kit): void {
  const tips: P3[] = [
    [7.4, 0.5, -1.3],
    [7, 0.2, 0.6],
    [5.4, 0, 2.3],
    [3, 0, 2.9],
    [0.6, 0, 2.2],
  ];
  const root: P3 = [0.2, 0.2, -0.6];
  limb(k, root, [3.6, 0.8, -1.8], 0.13, 0.1, 0x8a6238, 5);
  limb(k, [3.6, 0.8, -1.8], tips[0], 0.1, 0.05, 0x8a6238, 5);
  for (const t of tips.slice(1)) limb(k, [3.2, 0.7, -1.6], t, 0.05, 0.03, 0x8a6238, 4);
  const pos: number[] = [];
  const hub: P3 = [3.2, 0.68, -1.6];
  for (let i = 0; i < tips.length - 1; i++) {
    // The cloth is cut in between the ribs.
    const [a, b] = [tips[i], tips[i + 1]];
    const m = [0, 1, 2].map((j) => (a[j] + b[j]) / 2 + (hub[j] - (a[j] + b[j]) / 2) * 0.16);
    pos.push(...hub, ...a, ...m, ...hub, ...m, ...b);
  }
  pos.push(...hub, ...tips[4], ...root);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  k.add(g, 0xe6d2a2);
}

/** The aerial screw. */
export function screw(k: Kit): void {
  limb(k, [0, 0, 0], [0, 7.4, 0], 0.13, 0.1, 0x8a6238, 6);
  const pos: number[] = [];
  const n = 44;
  const p = (i: number, r: number): number[] => {
    const f = i / n;
    const a = f * TAU * 1.9;
    const q = r * (3.5 - f * 1.7);
    return [Math.cos(a) * q, 3 + f * 3.6, Math.sin(a) * q];
  };
  for (let i = 0; i < n; i++)
    pos.push(
      ...p(i, 0.04),
      ...p(i, 1),
      ...p(i + 1, 1),
      ...p(i, 0.04),
      ...p(i + 1, 1),
      ...p(i + 1, 0.04),
    );
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  k.add(g, 0xe6d2a2);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    limb(k, [Math.cos(a) * 3.2, 0.5, Math.sin(a) * 3.2], [0, 3.4, 0], 0.07, 0.05, 0x8a6238, 4);
  }
  k.cyl(3.3, 3.4, 0.4, 14, 0xb08a50, 0, 0.1);
}

/** His armoured car: a cone on a drum, bristling with guns. */
export function tank(k: Kit): void {
  k.cyl(3.9, 4.1, 1.2, 18, 0xa8844c, 0, 0.5);
  k.add(new THREE.ConeGeometry(4.3, 3.6, 18).translate(0, 3.4, 0), 0xcaa468);
  k.cyl(0.5, 0.5, 0.7, 8, 0x8a6238, 0, 4.8);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    limb(
      k,
      [Math.cos(a) * 3.4, 1.2, Math.sin(a) * 3.4],
      [Math.cos(a) * 5, 1.2, Math.sin(a) * 5],
      0.17,
      0.2,
      0x6a4a2a,
      6,
    );
  }
}

/**
 * Vitruvian Man, `h` high, astride the road: his circle and his square, two pairs of arms, and
 * legs wide enough apart to drive between them.
 */
export function vitruvian(k: Kit, h: number, gap: number): void {
  const skin = 0xd8b888;
  const ink = 0x7a4a24;
  const hip = h * 0.5;
  const w = h * 0.028;
  for (const e of [-1, 1]) {
    // Legs, slightly bent, feet turned out.
    limb(k, [e * h * 0.05, hip, 0], [e * gap * 0.62, h * 0.27, -0.2], w * 1.75, w * 1.2, skin, 8);
    limb(k, [e * gap * 0.62, h * 0.27, -0.2], [e * gap, 0.6, 0], w * 1.25, w * 0.75, skin, 8);
    ball(k, w * 1.1, skin, [e * (gap + w * 0.7), 0.5, 0], [1.9, 0.7, 1], 7);
    // Arms: level, and raised.
    for (const [x, y] of [
      [0.5, 0.82],
      [0.46, 0.985],
    ]) {
      limb(
        k,
        [e * h * 0.1, h * 0.815, 0],
        [e * h * x * 0.55, h * (0.8 + (y - 0.8) * 0.5), 0],
        w,
        w * 0.8,
        skin,
        7,
      );
      limb(
        k,
        [e * h * x * 0.55, h * (0.8 + (y - 0.8) * 0.5), 0],
        [e * h * x * 0.96, h * y, 0],
        w * 0.8,
        w * 0.45,
        skin,
        7,
      );
      ball(k, w * 0.9, skin, [e * h * x, h * (y + 0.004), 0], [1.5, 0.8, 0.5], 6);
    }
    ball(k, h * 0.05, skin, [e * h * 0.045, h * 0.76, -h * 0.02], [1.1, 0.85, 0.6], 7);
  }
  k.add(
    new THREE.CylinderGeometry(h * 0.115, h * 0.075, h * 0.33, 10)
      .scale(1, 1, 0.55)
      .translate(0, h * 0.665, 0),
    skin,
  );
  ball(k, h * 0.085, skin, [0, hip + h * 0.01, 0], [1.05, 0.7, 0.65], 8);
  k.cyl(h * 0.028, h * 0.034, h * 0.05, 8, skin, 0, h * 0.82);
  ball(k, h * 0.052, skin, [0, h * 0.925, 0], [0.85, 1.25, 0.9], 9);
  // Hair to the shoulders.
  for (const e of [-1, 1])
    ball(k, h * 0.035, 0x8a5a30, [e * h * 0.042, h * 0.915, h * 0.012], [0.8, 1.9, 1], 7);
  ball(k, h * 0.05, 0x8a5a30, [0, h * 0.965, h * 0.014], [1, 0.75, 1], 8);
  for (const e of [-1, 1])
    k.box(h * 0.014, h * 0.006, 0.1, 0x3a2414, e * h * 0.018, h * 0.93, -h * 0.047);
  k.box(h * 0.02, h * 0.004, 0.1, 0x3a2414, 0, h * 0.893, -h * 0.045);
  // The circle round his navel, and the square.
  const r = h * 0.605;
  // Its lowest part runs under the road.
  k.add(new THREE.TorusGeometry(r, 0.16, 4, 72).translate(0, r - 2.4, 0.4), ink);
  for (const [bw, bh, x, y] of [
    [h, 0.3, 0, h],
    [0.3, h, -h / 2, 0],
    [0.3, h, h / 2, 0],
  ])
    k.box(bw, bh, 0.3, ink, x, y, 0.4);
}

// ---------------------------------------------------------------- Mondrian

const PRIMARY = [0xd21f1a, 0x1b3f9c, 0xf4c80f] as const;

/** A block of his: white walls divided by black lines, some fields in colour. */
export function block(k: Kit, w: number, h: number, d: number, rnd: () => number): void {
  k.box(w, h, d, 0xf4f1e8);
  const line = 0.34;
  const face = (
    width: number,
    put: (u: number, y: number, fw: number, fh: number, c: number, out: number) => void,
  ) => {
    const split = (u0: number, u1: number, y0: number, y1: number, depth: number): void => {
      const [fw, fh] = [u1 - u0, y1 - y0];
      if (depth > 0 && Math.max(fw, fh) > 3) {
        const f = 0.3 + rnd() * 0.4;
        if (fw * (0.7 + rnd() * 0.6) > fh * 0.55) {
          const m = u0 + fw * f;
          split(u0, m, y0, y1, depth - 1);
          split(m, u1, y0, y1, depth - 1);
          put(m, (y0 + y1) / 2, line, fh, 0x121212, 0.06);
        } else {
          const m = y0 + fh * f;
          split(u0, u1, y0, m, depth - 1);
          split(u0, u1, m, y1, depth - 1);
          put((u0 + u1) / 2, m, fw, line, 0x121212, 0.06);
        }
      } else if (rnd() < 0.42) put((u0 + u1) / 2, (y0 + y1) / 2, fw, fh, pick(PRIMARY, rnd), 0.03);
    };
    split(-width / 2, width / 2, 0, h, 4);
    for (const e of [-1, 1]) put((e * (width - line)) / 2, h / 2, line, h, 0x121212, 0.07);
    put(0, h - line / 2, width, line, 0x121212, 0.07);
  };
  for (const e of [-1, 1]) {
    face(w, (u, y, fw, fh, c, out) => k.box(fw, fh, out, c, u, y - fh / 2, e * (d / 2 + out / 2)));
    face(d, (u, y, fw, fh, c, out) => k.box(out, fh, fw, c, e * (w / 2 + out / 2), y - fh / 2, u));
  }
  k.box(w * 0.9, 0.1, d * 0.9, pick(PRIMARY, rnd), 0, h);
}

// ---------------------------------------------------------------- The museum

const GILT = 0xd8a93c;

/** A gilded frame round an opening w × h (its lower edge on the ground), `t` wide. */
export function frame(k: Kit, w: number, h: number, t = 1.3, depth = 1): void {
  for (const [o, d, hex, i] of [
    [t, depth * 0.7, 0xb8862c, 0],
    [t * 0.62, depth, GILT, 0.12],
    [t * 0.22, depth * 1.25, 0xf3d27a, 0.5],
  ] as const) {
    const a = i * t;
    k.box(o, h + a + o, d, hex, w / 2 + a + o / 2);
    k.box(o, h + a + o, d, hex, -w / 2 - a - o / 2);
    k.box(w + 2 * a, o, d, hex, 0, h + a);
  }
  // Scrolls at the corners and in the middle.
  for (const [x, y] of [
    [-w / 2 - t / 2, h + t / 2],
    [w / 2 + t / 2, h + t / 2],
    [0, h + t * 0.7],
    [-w / 2 - t / 2, h * 0.5],
    [w / 2 + t / 2, h * 0.5],
  ])
    for (const e of [-1, 1]) {
      ball(k, t * 0.52, GILT, [x, y, e * depth * 0.4], [1.25, 1.1, 0.5], 9);
      ball(k, t * 0.26, 0xf3d27a, [x, y, e * depth * 0.62], [1, 1, 0.6], 7);
    }
}

/** Pictures that hang in the halls; `eyes`: where a portrait's pupils are (they follow you). */
export interface Hung {
  w: number;
  h: number;
  eyes?: { x: number; y: number; gap: number; r: number };
  paint(k: Kit): void;
}

const disc = (k: Kit, r: number, hex: number, x: number, y: number, z: number, sx = 1, sy = 1) =>
  k.slab(ring(r, 14, sx, sy), 0.03, hex, x, y, z);

/** Relief portraits after famous ones, all seen from the front (paint towards -z). */
export const PORTRAITS: Hung[] = [
  {
    // Leonardo: the Mona Lisa.
    w: 2.6,
    h: 3.6,
    eyes: { x: 0, y: 2.62, gap: 0.17, r: 0.045 },
    paint(k) {
      k.box(2.6, 3.6, 0.05, 0x6f7f5a);
      k.box(2.6, 1.5, 0.06, 0x8a7a48, 0, 0.6);
      disc(k, 0.62, 0x2a1c12, 0, 2.5, -0.05, 0.95, 1.25);
      k.slab(
        [
          [-1.1, 0],
          [1.1, 0],
          [0.85, 1.3],
          [0.4, 1.95],
          [-0.4, 1.95],
          [-0.85, 1.3],
        ],
        0.06,
        0x3a2f1c,
        0,
        0,
        -0.07,
      );
      disc(k, 0.36, 0xe2b77c, 0, 1.75, -0.1, 1, 0.8);
      disc(k, 0.4, 0xe8c088, 0, 2.55, -0.12, 0.82, 1.15);
      disc(k, 0.32, 0xe2b77c, -0.1, 0.62, -0.12, 1.7, 0.6);
      k.box(0.2, 0.03, 0.04, 0x9a4a34, 0, 2.3, -0.14);
    },
  },
  {
    // Vermeer: the girl with a pearl earring.
    w: 2.6,
    h: 3.1,
    eyes: { x: -0.1, y: 1.92, gap: 0.2, r: 0.06 },
    paint(k) {
      k.box(2.6, 3.1, 0.05, 0x14120f);
      k.slab(
        [
          [-0.9, 0],
          [1.1, 0],
          [0.7, 0.95],
          [-0.4, 1],
        ],
        0.06,
        0xa87a34,
        0,
        0,
        -0.05,
      );
      disc(k, 0.5, 0xf0ead8, 0.15, 1.02, -0.07, 1, 0.3);
      disc(k, 0.58, 0xecc49a, -0.08, 1.82, -0.08, 0.86, 1.1);
      disc(k, 0.62, 0x3f6fb0, 0.12, 2.32, -0.1, 1.05, 0.55);
      k.slab(
        [
          [0.35, 2.7],
          [0.75, 2.5],
          [1, 1.1],
          [0.66, 1.05],
        ],
        0.05,
        0xd8b04a,
        0,
        0,
        -0.07,
      );
      ball(k, 0.09, 0xf6f4ee, [0.46, 1.42, -0.14]);
      disc(k, 0.09, 0xc84a3a, -0.16, 1.42, -0.12, 1.4, 0.6);
    },
  },
  {
    // Leonardo, from Kraków: the lady with an ermine.
    w: 2.6,
    h: 3.4,
    eyes: { x: -0.12, y: 2.6, gap: 0.16, r: 0.045 },
    paint(k) {
      k.box(2.6, 3.4, 0.05, 0x120f0d);
      k.slab(
        [
          [-1.2, 0],
          [1.1, 0],
          [0.75, 1.6],
          [0.25, 2],
          [-0.45, 1.95],
          [-0.95, 1.4],
        ],
        0.06,
        0x9a2f28,
        0,
        0,
        -0.05,
      );
      k.slab(
        [
          [-1.2, 0],
          [-0.6, 0],
          [-0.5, 1.7],
          [-0.95, 1.4],
        ],
        0.06,
        0x2f4f8a,
        0,
        0,
        -0.07,
      );
      disc(k, 0.5, 0x5a3520, 0.02, 2.62, -0.06, 0.9, 1.1);
      disc(k, 0.4, 0xeec79a, -0.08, 2.55, -0.09, 0.85, 1.15);
      k.box(0.8, 0.04, 0.04, 0x16120f, -0.04, 2.9, -0.11);
      ball(k, 0.3, 0xf4f0e4, [-0.35, 1, -0.12], [2.1, 0.8, 0.4]);
      ball(k, 0.2, 0xf4f0e4, [-0.85, 1.35, -0.14], [1, 1, 0.5]);
      disc(k, 0.2, 0xeec79a, 0.1, 1.05, -0.2, 1.6, 0.6);
    },
  },
  {
    // Van Gogh, by himself, before a wall of whirls.
    w: 2.6,
    h: 3.3,
    eyes: { x: -0.06, y: 2.22, gap: 0.2, r: 0.05 },
    paint(k) {
      k.box(2.6, 3.3, 0.05, 0x6fa3b4);
      for (const [x, y, r] of [
        [-0.85, 2.7, 0.36],
        [0.9, 2.85, 0.32],
        [-0.95, 1.6, 0.3],
        [1, 1.7, 0.28],
        [0.1, 3.05, 0.2],
      ])
        for (let i = 0; i < 3; i++)
          disc(k, r * (1 - i * 0.3), i % 2 ? 0x8cc0c8 : 0x4a7f9c, x, y, -0.03 - i * 0.02);
      k.slab(
        [
          [-1.2, 0],
          [1.2, 0],
          [0.95, 1],
          [0.4, 1.35],
          [-0.4, 1.35],
          [-0.95, 1],
        ],
        0.06,
        0x4f7f94,
        0,
        0,
        -0.09,
      );
      disc(k, 0.56, 0xc8642c, 0, 1.85, -0.11, 0.92, 1.15);
      disc(k, 0.47, 0xe8b47c, 0, 2.18, -0.14, 0.88, 1.12);
      disc(k, 0.42, 0xb8562a, 0, 1.62, -0.16, 0.9, 0.75);
      disc(k, 0.5, 0xc8642c, 0, 2.66, -0.16, 0.95, 0.42);
      k.box(0.11, 0.4, 0.06, 0xd89a60, 0, 1.9, -0.18);
      k.box(0.28, 0.05, 0.05, 0x8a3a2a, 0, 1.68, -0.19);
      for (const e of [-1, 1]) k.box(0.26, 0.06, 0.05, 0xa84e24, e * 0.2 - 0.06, 2.33, -0.17);
    },
  },
  {
    // Boznańska: the girl with chrysanthemums, all grey but for her black eyes.
    w: 2.4,
    h: 3.4,
    eyes: { x: 0, y: 2.36, gap: 0.19, r: 0.085 },
    paint(k) {
      k.box(2.4, 3.4, 0.05, 0x9aa0a0);
      k.box(2.4, 1.4, 0.06, 0x858c90);
      k.slab(
        [
          [-0.95, 0],
          [0.95, 0],
          [0.62, 1.5],
          [0.3, 1.85],
          [-0.3, 1.85],
          [-0.62, 1.5],
        ],
        0.06,
        0x5f676e,
        0,
        0,
        -0.06,
      );
      disc(k, 0.55, 0xc89a5a, 0, 2.42, -0.07, 1, 1.12);
      disc(k, 0.42, 0xf0dcc8, 0, 2.34, -0.11, 0.88, 1.12);
      k.box(0.13, 0.04, 0.05, 0xc06a5a, 0, 2.06, -0.14);
      for (let i = 0; i < 9; i++)
        ball(
          k,
          0.15,
          i % 3 ? 0xf6f2e8 : 0xe8dca8,
          [Math.sin(i * 2.4) * 0.3, 0.95 + Math.cos(i * 2.4) * 0.26, -0.16],
          [1, 1, 0.5],
          7,
        );
    },
  },
  {
    // Malevich: Black Square.
    w: 2.8,
    h: 2.8,
    paint(k) {
      k.box(2.8, 2.8, 0.05, 0xf0ece0);
      k.box(2, 2, 0.05, 0x121110, 0, 0.4, -0.03);
    },
  },
  {
    // Van Gogh: Sunflowers.
    w: 2.6,
    h: 3.2,
    paint(k) {
      k.box(2.6, 3.2, 0.05, 0xf0d468);
      k.box(2.6, 0.9, 0.06, 0xd8a83a);
      k.slab(
        [
          [-0.5, 0.35],
          [0.5, 0.35],
          [0.62, 1.2],
          [-0.62, 1.2],
        ],
        0.08,
        0xe8b83c,
        0,
        0,
        -0.05,
      );
      const heads: [number, number, number][] = [
        [-0.7, 1.7, 0.33],
        [0, 1.6, 0.36],
        [0.72, 1.75, 0.32],
        [-0.4, 2.3, 0.34],
        [0.4, 2.35, 0.36],
        [0, 2.8, 0.28],
        [-0.95, 2.3, 0.24],
        [0.98, 2.4, 0.24],
      ];
      for (const [x, y, r] of heads) {
        disc(k, r, 0xe09a22, x, y, -0.08);
        disc(k, r * 0.5, 0x6a3f18, x, y, -0.11);
      }
    },
  },
  {
    // Arcimboldo: a face of fruit and vegetables.
    w: 2.6,
    h: 3.4,
    eyes: { x: 0, y: 2.05, gap: 0.24, r: 0.06 },
    paint(k) {
      k.box(2.6, 3.4, 0.05, 0x1c1712);
      const fruit: [number, number, number, number, number, number][] = [
        [0, 1.75, 0.5, 0xe8a060, 1, 1.2],
        [0.42, 1.55, 0.24, 0xd84a34, 1, 1],
        [-0.42, 1.55, 0.24, 0xd84a34, 1, 1],
        [0, 1.72, 0.16, 0xe0c04a, 0.8, 1.6],
        [0, 1.4, 0.13, 0xb02a34, 2, 0.6],
        [0, 1.02, 0.24, 0xd8b04a, 1.2, 1],
        [-0.5, 2.5, 0.28, 0x6a3a8a, 1, 1],
        [-0.1, 2.68, 0.3, 0x7aa03a, 1, 1],
        [0.36, 2.6, 0.3, 0xe07a2a, 1, 1],
        [0.62, 2.25, 0.2, 0xc83a2a, 1, 1],
        [-0.68, 2.15, 0.2, 0x5a8a34, 1, 1],
        [0, 2.98, 0.22, 0xf0d05a, 1, 1],
        [-0.7, 0.45, 0.42, 0x5a8a3a, 1.2, 1],
        [0, 0.4, 0.44, 0xd8782a, 1.1, 0.9],
        [0.7, 0.45, 0.42, 0x8a4a7a, 1.2, 1],
      ];
      for (const [x, y, r, c, sx, sy] of fruit) ball(k, r, c, [x, y, -0.05], [sx, sy, 0.3], 8);
      for (const e of [-1, 1]) disc(k, 0.12, 0xf4eedc, e * 0.24, 2.05, -0.2);
    },
  },
];

/** A picture on the wall, its lower edge at the frame's origin. */
export function hang(k: Kit, p: Hung): void {
  p.paint(k);
  const t = 0.34;
  for (const e of [-1, 1]) k.box(t, p.h + 2 * t, 0.3, GILT, e * (p.w / 2 + t / 2), -t, -0.05);
  for (const y of [-t, p.h]) k.box(p.w, t, 0.3, GILT, 0, y, -0.05);
  // A brass lamp, and its label.
  limb(k, [0, p.h + 0.5, 0], [0, p.h + 0.75, -0.6], 0.04, 0.04, 0xb8862c, 4);
  k.box(1.1, 0.14, 0.2, 0xffe9b0, 0, p.h + 0.66, -0.65);
  k.box(0.5, 0.28, 0.04, 0xf3e6c4, 0, -1);
}

export function bench(k: Kit): void {
  k.box(2.6, 0.16, 0.8, 0x8a2430, 0, 0.42);
  k.box(2.4, 0.12, 0.7, 0x4a2d1a, 0, 0.32);
  for (const [x, z] of [
    [-1.1, -0.25],
    [1.1, -0.25],
    [-1.1, 0.25],
    [1.1, 0.25],
  ])
    k.box(0.1, 0.34, 0.1, 0x4a2d1a, x, 0, z);
}

/** A guard who has nodded off on a chair, cap over the eyes. */
export function guard(k: Kit): void {
  k.box(0.6, 0.08, 0.6, 0x5a3520, 0, 0.5);
  k.box(0.6, 0.8, 0.08, 0x5a3520, 0, 0.55, 0.3);
  for (const [x, z] of [
    [-0.25, -0.25],
    [0.25, -0.25],
    [-0.25, 0.27],
    [0.25, 0.27],
  ])
    k.box(0.07, 0.5, 0.07, 0x5a3520, x, 0, z);
  const blue = 0x25304e;
  k.lathe(
    [
      [0.27, 0.55],
      [0.25, 0.9],
      [0.28, 1.2],
      [0.1, 1.36],
    ],
    8,
    blue,
    0,
    0,
    0.05,
  );
  for (const e of [-1, 1]) {
    limb(k, [e * 0.14, 0.66, 0], [e * 0.16, 0.62, -0.5], 0.11, 0.1, blue, 5);
    limb(k, [e * 0.16, 0.62, -0.5], [e * 0.2, 0.08, -0.62], 0.09, 0.07, blue, 5);
    limb(k, [e * 0.3, 1.2, 0.05], [e * 0.08, 0.86, -0.28], 0.08, 0.06, blue, 5);
    k.box(0.02, 0.02, 0.02, 0xd8a93c, e * 0.05, 1, -0.23);
  }
  ball(k, 0.17, SKIN, [0.06, 1.46, -0.1], [1, 1.1, 1], 8);
  k.cyl(0.21, 0.18, 0.1, 9, blue, 0.07, 1.54, -0.1);
  k.box(0.26, 0.03, 0.18, 0x14161f, 0.07, 1.52, -0.29);
}

/** The great clock over the frame at the end of the hall (its hands are apart). */
export function clockFace(k: Kit, r: number): void {
  k.slab(ring(r * 1.16, 28), 0.5, GILT, 0, 0, 0.1);
  k.slab(ring(r, 28), 0.6, 0xf6efdc);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    const g = new THREE.BoxGeometry(r * (i % 3 ? 0.05 : 0.09), r * 0.18, 0.08)
      .translate(0, r * 0.82, -0.32)
      .rotateZ(a);
    k.add(g, 0x1c1814);
  }
  for (const e of [-1, 1]) ball(k, r * 0.3, GILT, [e * r * 1.25, -r * 0.6, 0.1], [1, 1.5, 0.5], 8);
}

const MARBLE = 0xe9e4da;

export function plinth(k: Kit, h = 1.1, w = 1.3): void {
  k.box(w * 1.2, 0.18, w * 1.2, 0xc9c2b4);
  k.box(w, h - 0.3, w, 0xd8d2c4, 0, 0.18);
  k.box(w * 1.15, 0.14, w * 1.15, 0xc9c2b4, 0, h - 0.14);
}

/** Marble figures: 0 a discus thrower, 1 an armless Venus, 2 the winged Victory, 3 a bust, 4 the Thinker. */
export function statue(k: Kit, kind: number): void {
  const m = MARBLE;
  if (kind === 4) {
    ball(k, 0.6, 0xc9c2b4, [0, 0.35, 0.15], [1.05, 0.8, 0.95], 9);
    for (const e of [-1, 1]) {
      limb(k, [e * 0.22, 0.95, 0.1], [e * 0.3, 1.08, -0.55], 0.22, 0.16, m, 9);
      limb(k, [e * 0.3, 1.08, -0.55], [e * 0.26, 0.1, -0.4], 0.15, 0.09, m, 8);
      ball(k, 0.13, m, [e * 0.26, 0.08, -0.52], [0.8, 0.6, 1.5], 7);
      ball(k, 0.2, m, [e * 0.36, 1.92, -0.2], [1, 0.95, 1], 8);
    }
    limb(k, [0, 0.95, 0.15], [0, 1.45, 0.08], 0.3, 0.34, m, 10);
    limb(k, [0, 1.4, 0.08], [0, 1.95, -0.2], 0.35, 0.3, m, 10);
    // The right elbow on the left knee, the chin on the hand.
    limb(k, [0.4, 1.9, -0.25], [-0.2, 1.24, -0.68], 0.14, 0.11, m, 8);
    limb(k, [-0.2, 1.24, -0.68], [0, 1.98, -0.66], 0.11, 0.08, m, 8);
    ball(k, 0.12, m, [0, 2.02, -0.64], [1, 0.8, 1], 7);
    limb(k, [-0.42, 1.88, -0.2], [-0.42, 1.3, -0.35], 0.14, 0.11, m, 8);
    limb(k, [-0.42, 1.3, -0.35], [-0.05, 1.18, -0.6], 0.11, 0.08, m, 8);
    ball(k, 0.24, m, [0, 2.32, -0.46], [0.88, 1.1, 1.05], 10);
    ball(k, 0.25, 0xd8d2c4, [0, 2.42, -0.38], [0.95, 0.85, 1], 9);
    return;
  }
  if (kind === 3) {
    k.lathe(
      [
        [0.1, 0],
        [0.36, 0.1],
        [0.14, 0.3],
        [0.5, 0.62],
        [0.42, 0.95],
        [0.15, 1.1],
        [0.14, 1.2],
      ],
      9,
      m,
    );
    ball(k, 0.29, m, [0, 1.48, -0.02], [0.88, 1.2, 1], 12);
    ball(k, 0.3, 0xd8d2c4, [0, 1.6, 0.06], [1, 0.95, 1.02]);
    k.box(0.07, 0.17, 0.12, m, 0, 1.4, -0.3);
    return;
  }
  if (kind === 1) {
    k.lathe(
      [
        [0.5, 0],
        [0.44, 0.5],
        [0.38, 1.05],
        [0.42, 1.25],
      ],
      10,
      0xd8d2c4,
    );
    k.lathe(
      [
        [0.38, 1.2],
        [0.25, 1.55],
        [0.34, 1.95],
        [0.3, 2.15],
        [0.1, 2.25],
        [0.09, 2.38],
      ],
      10,
      m,
    );
    for (const e of [-1, 1]) limb(k, [e * 0.3, 2.08, 0], [e * 0.4, 1.78, 0], 0.11, 0.09, m, 6);
    ball(k, 0.2, m, [0, 2.55, 0], [0.9, 1.2, 1], 12);
    ball(k, 0.13, 0xd8d2c4, [0, 2.68, 0.16]);
    return;
  }
  if (kind === 2) {
    // She has just landed: the wind presses the cloth to her and blows it out behind.
    k.box(1.1, 0.35, 1.5, 0xc9c2b4, 0, 0, 0.05);
    limb(k, [-0.16, 0.3, -0.4], [-0.1, 1.15, -0.02], 0.13, 0.2, m, 10);
    limb(k, [0.18, 0.3, 0.3], [0.1, 1.15, 0.02], 0.13, 0.2, m, 10);
    limb(k, [0, 1.05, 0], [0, 1.75, -0.08], 0.27, 0.33, m, 14);
    ball(k, 0.34, m, [0, 1.85, -0.08], [1.1, 0.7, 0.85], 12);
    ball(k, 0.11, 0xd8d2c4, [0, 2.05, -0.06], [1, 0.5, 1], 8);
    for (let i = 0; i < 9; i++) {
      const u = i / 8 - 0.5;
      tube(
        k,
        [
          [u * 0.5, 1.2, 0.08 - Math.abs(u) * 0.1],
          [u * 0.75, 0.75, 0.25 + (i % 2) * 0.1],
          [u * 1.15, 0.38, 0.55 + (i % 3) * 0.14],
        ],
        0.085,
        i % 2 ? 0xd8d2c4 : m,
        7,
        7,
      );
    }
    for (const e of [-1, 1]) {
      const arm = (u: number): P3 => [
        e * (0.2 + 1.15 * u),
        1.95 + 0.85 * Math.sin(u * 1.5),
        0.15 + 0.55 * u,
      ];
      tube(k, [arm(0), arm(0.5), arm(1)], 0.12, m, 8, 8);
      for (let i = 0; i < 9; i++) {
        const u = i / 8;
        const [x, y, z] = arm(u);
        const long = 0.75 + 0.75 * u;
        const a = 1.45 - 1.15 * u;
        limb(
          k,
          [x, y, z],
          [x + e * Math.cos(a) * long, y - Math.sin(a) * long, z + 0.3],
          0.13,
          0.04,
          i % 2 ? 0xd8d2c4 : m,
          7,
        );
        limb(
          k,
          [x, y, z - 0.07],
          [x + e * Math.cos(a) * long * 0.5, y - Math.sin(a) * long * 0.5, z + 0.08],
          0.12,
          0.05,
          m,
          7,
        );
      }
    }
    return;
  }
  limb(k, [-0.15, 0, 0.1], [0.05, 1, 0], 0.13, 0.17, m, 7);
  limb(k, [0.55, 0.12, 0.35], [0.25, 0.62, -0.2], 0.09, 0.14, m, 7);
  limb(k, [0.25, 0.62, -0.2], [0.08, 1.05, 0], 0.14, 0.17, m, 7);
  limb(k, [0.05, 1, 0], [-0.3, 1.75, -0.15], 0.24, 0.32, m, 8);
  limb(k, [-0.1, 1.85, 0], [0.75, 2.45, 0.2], 0.12, 0.08, m, 6);
  limb(k, [-0.5, 1.7, -0.15], [0.1, 0.85, -0.4], 0.12, 0.07, m, 6);
  k.slab(ring(0.3, 14), 0.07, 0xd8d2c4, 0.9, 2.5, 0.2, 0.6);
  ball(k, 0.2, m, [-0.5, 2.05, -0.2], [0.9, 1.15, 1]);
}

/** A Greek vase with a black band. */
export function vase(k: Kit, h = 1.6): void {
  const p = (r: number, y: number): [number, number] => [r * h, y * h];
  k.lathe([p(0.16, 0), p(0.12, 0.08), p(0.3, 0.4)], 12, 0xc8622c);
  k.lathe([p(0.3, 0.4), p(0.32, 0.52), p(0.28, 0.66)], 12, 0x1c1512);
  k.lathe([p(0.28, 0.66), p(0.12, 0.78), p(0.11, 0.9), p(0.18, 1)], 12, 0xc8622c);
  for (const e of [-1, 1])
    tube(
      k,
      [
        [e * 0.12 * h, 0.94 * h, 0],
        [e * 0.3 * h, 0.9 * h, 0],
        [e * 0.28 * h, 0.66 * h, 0],
      ],
      0.03 * h,
      0x1c1512,
      7,
      5,
    );
}

/** An empty suit of armour. */
export function armour(k: Kit): void {
  const s = 0x9aa4ae;
  for (const e of [-1, 1]) {
    limb(k, [e * 0.18, 0, 0], [e * 0.16, 0.95, 0], 0.12, 0.15, s, 7);
    ball(k, 0.2, s, [e * 0.42, 1.62, 0], [1.1, 0.8, 1], 7);
    limb(k, [e * 0.44, 1.6, 0], [e * 0.48, 0.95, -0.12], 0.1, 0.09, s, 6);
  }
  k.lathe(
    [
      [0.36, 0.8],
      [0.24, 1.08],
      [0.36, 1.45],
      [0.28, 1.7],
      [0.1, 1.76],
    ],
    9,
    s,
  );
  ball(k, 0.2, s, [0, 1.95, 0], [1, 1.25, 1.1], 8);
  k.box(0.32, 0.04, 0.1, 0x14120f, 0, 1.95, -0.18);
  limb(k, [0.52, 0, -0.2], [0.52, 3.1, -0.2], 0.04, 0.03, 0x5a3520, 5);
  k.slab(
    [
      [-0.08, 0],
      [0.08, 0],
      [0.25, 0.3],
      [0, 0.75],
      [-0.25, 0.3],
    ],
    0.04,
    s,
    0.52,
    2.75,
    -0.2,
  );
}

/** Stańczyk, the jester, deep in thought in his chair (Matejko, 1862): the news is bad. */
export function stanczyk(k: Kit): void {
  const [red, dark, skin] = [0x9c1c24, 0x74141c, 0xd8a47c];
  // The chair.
  k.box(1.6, 0.5, 1.3, 0x3d2214, 0, 0.1, 0.1);
  k.box(1.5, 1.9, 0.2, 0x4a2a18, 0, 0.5, 0.75);
  k.box(1.7, 0.16, 0.3, 0x6a4024, 0, 2.4, 0.75);
  for (const e of [-1, 1]) {
    k.box(0.2, 0.55, 1.2, 0x4a2a18, e * 0.78, 0.55, 0.1);
    k.box(0.28, 0.1, 1.35, 0x6a4024, e * 0.78, 1.1, 0.05);
  }
  // He has sunk into it: back bent, legs stretched out, hands clasped in his lap.
  limb(k, [0, 0.72, 0.2], [0, 1.25, 0.24], 0.36, 0.38, red, 14);
  limb(k, [0, 1.2, 0.24], [0, 1.68, 0.12], 0.38, 0.26, red, 14);
  k.lathe(
    [
      [0.5, 1.5],
      [0.34, 1.72],
      [0.17, 1.82],
    ],
    12,
    dark,
    0,
    0,
    0.1,
  );
  for (const e of [-1, 1]) {
    limb(k, [e * 0.19, 0.76, 0.1], [e * 0.3, 0.86, -0.62], 0.2, 0.15, red, 12);
    ball(k, 0.155, red, [e * 0.3, 0.86, -0.62], [1, 1, 1], 9);
    limb(k, [e * 0.3, 0.86, -0.62], [e * 0.22, 0.12, -1.12], 0.145, 0.085, red, 12);
    limb(k, [e * 0.22, 0.09, -1.1], [e * 0.28, 0.07, -1.5], 0.09, 0.05, dark, 9);
    ball(k, 0.19, red, [e * 0.36, 1.58, 0.14], [1, 1, 1], 10);
    limb(k, [e * 0.38, 1.56, 0.14], [e * 0.52, 1.14, -0.1], 0.17, 0.13, red, 12);
    ball(k, 0.13, red, [e * 0.52, 1.14, -0.1], [1, 1, 1], 9);
    limb(k, [e * 0.52, 1.14, -0.1], [e * 0.07, 1, -0.46], 0.125, 0.08, red, 12);
    ball(k, 0.085, skin, [e * 0.05, 0.99, -0.5], [1.2, 0.8, 1], 8);
  }
  // The skirt of his tunic lies over his lap.
  k.lathe(
    [
      [0.62, 0.8],
      [0.58, 0.94],
      [0.4, 1.06],
      [0.36, 1.16],
    ],
    16,
    dark,
    0,
    0,
    -0.02,
  );
  // The face looks past everybody, at the floor.
  ball(k, 0.2, skin, [0, 1.98, -0.06], [0.92, 1.15, 1], 12);
  limb(k, [0, 2.02, -0.24], [0, 1.93, -0.31], 0.03, 0.045, 0xc88f68, 6);
  k.box(0.13, 0.025, 0.03, 0x7a3a2a, 0, 1.83, -0.24);
  for (const e of [-1, 1]) {
    k.box(0.09, 0.025, 0.03, 0x2a1a12, e * 0.075, 1.99, -0.25);
    k.box(0.11, 0.03, 0.03, 0x5a3422, e * 0.08, 2.07, -0.24);
  }
  // His hood, with its two ears and their bells.
  ball(k, 0.25, red, [0, 2.06, 0.03], [1, 1.05, 0.95], 12);
  for (const e of [-1, 1]) {
    tube(
      k,
      [
        [e * 0.12, 2.24, 0.02],
        [e * 0.42, 2.38, 0.02],
        [e * 0.52, 2.05, -0.02],
      ],
      0.075,
      e > 0 ? red : dark,
      10,
      8,
    );
    ball(k, 0.07, 0xf3d27a, [e * 0.53, 1.96, -0.02], [1, 1, 1], 7);
  }
  // Beside him a table under a carpet, with the letter on it.
  k.box(1.5, 1.15, 1.2, 0x2f4a3a, -1.9, 0, 0.3);
  k.box(1.6, 0.06, 1.3, 0x8a5a28, -1.9, 1.15, 0.3);
  k.box(0.55, 0.03, 0.4, 0xf0e6cc, -1.7, 1.21, 0.1, 0.4);
  k.box(0.4, 0.03, 0.3, 0xe0d4b4, -2.2, 1.21, 0.4, -0.5);
}

/** The banner over the start: velvet in a gilt frame, `wide` metres across, its fringe at 0. */
export function pelmet(k: Kit, wide: number): void {
  for (const y of [0.72, 2.02]) k.box(wide + 0.5, 0.2, 0.62, GILT, 0, y);
  for (const e of [-1, 1]) {
    k.box(0.75, 1.8, 0.75, GILT, e * (wide / 2 - 0.1), 0.6);
    ball(k, 0.28, 0xf6d27a, [e * (wide / 2 - 0.1), 2.6, 0], [1, 1, 1], 9);
  }
  k.box(wide, 1.3, 0.5, 0xa01c36, 0, 0.8);
  // Swags along the bottom.
  const n = 8;
  for (const z of [-0.3, 0.3])
    for (let i = 0; i < n; i++) {
      const w = wide / n;
      const x = -wide / 2 + (i + 0.5) * w;
      const arc = Array.from({ length: 9 }, (_, q): [number, number] => [
        (0.5 - q / 8) * w,
        0.75 - 0.6 * Math.sin((q / 8) * Math.PI),
      ]);
      k.slab([[w / 2, 0.8], ...arc, [-w / 2, 0.8]], 0.05, i % 2 ? 0xb4223e : 0x96192f, x, 0, z);
      tube(
        k,
        arc.map(([a, b]): P3 => [x + a, b, z]),
        0.05,
        GILT,
        8,
        5,
      );
    }
  // The sun of the museum's crest, with a chequered ring for the race.
  for (const z of [-0.3, 0.3]) {
    k.slab(ring(0.52, 20), 0.08, GILT, 0, 1.45, z);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      k.box(
        0.17,
        0.17,
        0.12,
        i % 2 ? 0x16120f : 0xf4f0e6,
        Math.cos(a) * 0.38,
        1.365 + Math.sin(a) * 0.38,
        z,
      );
    }
    for (const e of [-1, 1])
      for (let i = 0; i < 16; i++)
        k.box(
          0.3,
          0.3,
          0.06,
          (i + Math.floor(i / 2)) % 2 ? 0x16120f : 0xf4f0e6,
          e * (1.4 + Math.floor(i / 2) * 0.3),
          1.15 + (i % 2) * 0.3,
          z,
        );
  }
}

/** A portrait at work: on an easel, half of its frame still wood. */
export function stand(k: Kit, p: Hung): void {
  const [w, h] = [p.w, p.h];
  for (const e of [-1, 1])
    limb(k, [e * (w / 2 + 0.35), 0, -0.3], [e * 0.28, h + 1.9, 0.35], 0.09, 0.07, 0x7a4e2a, 5);
  limb(k, [0, 0, 1.7], [0, h + 1.5, 0.35], 0.08, 0.07, 0x7a4e2a, 5);
  k.box(w + 0.7, 0.13, 0.4, 0x8a5a30, 0, 0.95);
  k.at(0, 1.09, 0, 0, () => p.paint(k));
  for (const e of [-1, 1]) k.box(0.09, h, 0.12, 0xe8dcc0, e * (w / 2 + 0.045), 1.09);
  k.box(w + 0.18, 0.09, 0.12, 0xe8dcc0, 0, 1.09 + h);
}

/** A jar of brushes as high as a kart is long. */
export function brushes(k: Kit, rnd: () => number, f: number): void {
  k.scaled(f, () => {
    k.lathe(
      [
        [0.62, 0],
        [0.72, 0.5],
        [0.66, 1.3],
        [0.76, 1.42],
      ],
      14,
      pick([0x8fb0bc, 0xb8643c, 0xd8cdb0], rnd),
    );
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + rnd() * 0.5;
      const top: P3 = [Math.cos(a) * 0.95, 2.7 + rnd() * 0.8, Math.sin(a) * 0.95];
      const root: P3 = [Math.cos(a) * 0.2, 0.3, Math.sin(a) * 0.2];
      const on = (u: number): P3 =>
        [0, 1, 2].map((q) => root[q] + (top[q] - root[q]) * u) as unknown as P3;
      limb(k, root, top, 0.05, 0.07, pick([0xc89a5a, 0x9a2f28, 0x3a5a7a], rnd), 6);
      limb(k, top, on(1.1), 0.09, 0.1, 0xc8c8c4, 7);
      limb(
        k,
        on(1.1),
        on(1.24),
        0.11,
        0.02,
        pick([0xd8352a, 0x2458b0, 0xf0c21c, 0x3f8f4a, 0x2a1c14], rnd),
        7,
      );
    }
  });
}

/** Canvases that lean on each other against the wall, their backs to the room. */
export function stack(k: Kit, rnd: () => number): void {
  for (let i = 0; i < 4; i++) {
    const [w, h] = [2.2 + rnd() * 1.6, 2.4 + rnd() * 2];
    const tilt = 0.16 + i * 0.03;
    const [x, z] = [(rnd() - 0.5) * 1.6, 1 - i * 0.42];
    const lean = new THREE.Matrix4().makeRotationX(tilt).setPosition(x, 0, z);
    k.add(new THREE.BoxGeometry(w, h, 0.06).translate(0, h / 2, 0.05), 0xd9cdb0, lean);
    for (const [a, b, u, v] of [
      [w, 0.16, 0, 0.08],
      [w, 0.16, 0, h - 0.08],
      [0.16, h, -w / 2 + 0.08, h / 2],
      [0.16, h, w / 2 - 0.08, h / 2],
      [w, 0.12, 0, h / 2],
    ])
      k.add(new THREE.BoxGeometry(a, b, 0.12).translate(u, v, -0.02), 0x9a6a3c, lean);
  }
}

/** An open pot of paint that has run over. */
export function pot(k: Kit, hex: number): void {
  k.cyl(0.7, 0.7, 1.15, 14, 0xb8bcc0);
  k.cyl(0.72, 0.72, 0.5, 14, 0xe8e0cc, 0, 0.3);
  k.cyl(0.66, 0.66, 0.04, 14, hex, 0, 1.14);
  for (const [a, l] of [
    [-1.2, 0.8],
    [-1.8, 1.1],
    [-2.3, 0.6],
  ])
    limb(
      k,
      [Math.cos(a) * 0.7, 1.16, Math.sin(a) * 0.7],
      [Math.cos(a) * 0.74, 1.16 - l, Math.sin(a) * 0.74],
      0.07,
      0.1,
      hex,
      5,
    );
  k.cyl(1.25, 1.3, 0.05, 14, hex, 0.1, 0, -0.75);
}

/** A bulb on a cord from the ceiling. */
export function bulb(k: Kit, from: number, y: number): void {
  limb(k, [0, from, 0], [0, y + 0.4, 0], 0.03, 0.03, 0x1c1814, 4);
  k.add(new THREE.ConeGeometry(0.75, 0.5, 12, 1, true).translate(0, y + 0.35, 0), 0x3f6a58);
  ball(k, 0.24, 0xffffff, [0, y, 0], [1, 1.1, 1], 9);
}

/** Tubes of paint as big as a kart, some of it squeezed out. */
export function paintTube(k: Kit, hex: number, long = 3): void {
  const g = new THREE.CylinderGeometry(0.62, 0.62, long, 10);
  const pos = g.getAttribute('position');
  // The end is pressed flat.
  for (let i = 0; i < pos.count; i++) if (pos.getY(i) < 0) pos.setZ(i, pos.getZ(i) * 0.12);
  k.add(g.rotateZ(-Math.PI / 2).translate(0, 0.55, 0), 0xd4d6d8);
  k.add(
    new THREE.CylinderGeometry(0.64, 0.64, long * 0.3, 10)
      .rotateZ(-Math.PI / 2)
      .translate(long * 0.24, 0.55, 0),
    hex,
  );
  k.add(
    new THREE.CylinderGeometry(0.2, 0.3, 0.4, 8)
      .rotateZ(-Math.PI / 2)
      .translate(long / 2 + 0.2, 0.55, 0),
    0xb8bcc0,
  );
  for (let i = 0; i < 4; i++)
    ball(
      k,
      0.36 - i * 0.05,
      hex,
      [long / 2 + 0.7 + i * 0.4, 0.2, Math.sin(i * 1.9) * 0.25],
      [1.2, 0.7, 1],
      7,
    );
}

export function column(k: Kit, h: number): void {
  k.box(1.5, 0.4, 1.5, 0xc9b896);
  k.lathe(
    [
      [0.62, 0.4],
      [0.55, 0.7],
      [0.5, h - 1],
      [0.56, h - 0.8],
    ],
    14,
    0xe6dcc4,
  );
  k.box(1.5, 0.8, 1.5, GILT, 0, h - 0.8);
}
