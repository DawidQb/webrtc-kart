import * as THREE from 'three';
import { ball as sphere, limb as rod, pick, tube as pipe } from '../paintings/things';
import type { Living } from './water';

/**
 * What grows on the reef and stands in the sea, each in a frame of its own: on the ground at the
 * origin. `y`: how high that ground is, for what sways.
 */

type Rnd = () => number;
type P3 = [number, number, number];
const TAU = Math.PI * 2;

/** Colours of living corals. */
export const CORALS = [
  0xff7487, 0xf7934a, 0xf4cb52, 0xc983dc, 0x8d78e2, 0x4fc7b3, 0xf6b0c8, 0xa3cb5a, 0xec5a58,
  0x72b4ea,
] as const;

/** The plain shapes, as round as the kit asks for. */
export const ball = (k: Living, r: number, hex: number, at: P3, s: P3 = [1, 1, 1], seg = 8): void =>
  sphere(k, r, hex, at, s, k.faces(seg));
export const bar = (k: Living, a: P3, b: P3, r0: number, r1: number, hex: number, seg = 6): void =>
  rod(k, a, b, r0, r1, hex, k.faces(seg));
export const tube = (
  k: Living,
  pts: P3[],
  r: number,
  hex: number,
  n = pts.length * 3,
  seg = 5,
): void => pipe(k, pts, r, hex, Math.round(n * Math.min(1.25, k.round)), k.faces(seg));

const darker = (hex: number, f: number) => new THREE.Color(hex).multiplyScalar(f).getHex();

/** A round bar from `a` to `b`, open at its ends (there are thousands of them). */
export function limb(
  k: Living,
  a: P3,
  b: P3,
  r0: number,
  r1: number,
  hex: number,
  sides = 5,
): void {
  const seg = k.faces(sides);
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const l = Math.hypot(...d) || 1;
  const [dx, dy, dz] = [d[0] / l, d[1] / l, d[2] / l];
  // Two directions square to it.
  const flat = Math.hypot(dx, dz);
  const u: P3 = flat > 1e-3 ? [dz / flat, 0, -dx / flat] : [1, 0, 0];
  const v: P3 = [dy * u[2] - dz * u[1], dz * u[0] - dx * u[2], dx * u[1] - dy * u[0]];
  const pos = new Float32Array(seg * 18);
  const nor = new Float32Array(seg * 18);
  let o = 0;
  const put = (i: number, end: boolean) => {
    const q = (i / seg) * TAU;
    const [c, s] = [Math.cos(q), Math.sin(q)];
    const [p, r] = end ? [b, r1] : [a, r0];
    for (let j = 0; j < 3; j++) {
      const n = u[j] * c + v[j] * s;
      nor[o] = n;
      pos[o++] = p[j] + n * r;
    }
  };
  for (let i = 0; i < seg; i++) {
    put(i, false);
    put(i + 1, false);
    put(i, true);
    put(i, true);
    put(i + 1, false);
    put(i + 1, true);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  k.add(g, hex);
}

/** Balls of 8, 20 and 80 faces, a metre in radius. (There are thousands of buds: made once.) */
const BALLS = [
  new THREE.OctahedronGeometry(1, 0),
  new THREE.IcosahedronGeometry(1, 0),
  new THREE.IcosahedronGeometry(1, 1),
].map((g) => g.getAttribute('position').array as Float32Array);

/**
 * A small round thing, of as few faces as will do; `fine`: a few more. From close by it has a
 * rounder one around it, unless it is `plain`.
 */
export function bud(
  k: Living,
  r: number,
  hex: number,
  at: P3,
  s: P3 = [1, 1, 1],
  fine = false,
  plain = false,
): void {
  const put = (unit: Float32Array) => {
    const pos = new Float32Array(unit.length);
    for (let i = 0; i < unit.length; i++) pos[i] = at[i % 3] + unit[i] * s[i % 3] * r;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    // Round, not faceted.
    g.setAttribute('normal', new THREE.BufferAttribute(unit.slice(), 3));
    k.add(g, hex);
  };
  const near = k.round > 1.4;
  put(BALLS[fine || near ? 1 : 0]);
  if (near && r > 0.135 && !plain) k.detail(() => put(BALLS[2]));
}

/** A lump of a ball: its surface pushed in and out. */
export function boulder(
  k: Living,
  r: number,
  hex: number,
  at: P3,
  rnd: Rnd,
  flat = 0.75,
  sides = 9,
) {
  const seg = k.faces(sides);
  const g = new THREE.SphereGeometry(r, seg, Math.max(5, seg - 2));
  const p = g.getAttribute('position');
  const [a, b, c] = [rnd() * 9, rnd() * 9, rnd() * 9];
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i) / r, p.getY(i) / r, p.getZ(i) / r];
    const f =
      1 + 0.16 * Math.sin(x * 3.1 + a) * Math.cos(z * 2.7 + b) + 0.1 * Math.sin(y * 5 + z * 4 + c);
    p.setXYZ(i, x * r * f, y * r * f * flat, z * r * f);
  }
  g.computeVertexNormals();
  k.add(g.translate(...at), hex);
}

/** Staghorn coral: a thicket of antlers with pale tips. */
export function staghorn(k: Living, h: number, hex: number, rnd: Rnd): void {
  const n = 5 + Math.floor(rnd() * 3);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + rnd() * 0.6;
    const out = 0.35 + rnd() * 0.4;
    const top = h * (0.6 + rnd() * 0.4);
    const mid: P3 = [Math.cos(a) * out * h * 0.5, top * 0.55, Math.sin(a) * out * h * 0.5];
    limb(k, [0, 0, 0], mid, h * 0.075, h * 0.055, hex, 4);
    for (let j = 0; j < 3; j++) {
      const b = a + (j - 1) * 0.8;
      const tip: P3 = [
        mid[0] + Math.cos(b) * h * 0.26,
        top * (0.85 + 0.2 * rnd()),
        mid[2] + Math.sin(b) * h * 0.26,
      ];
      limb(k, mid, tip, h * 0.05, h * 0.022, hex, 3);
      k.detail(() => k.glowing(-0.7, () => bud(k, h * 0.036, 0xfff3dc, tip)));
    }
  }
}

/** Table coral: a wide plate on a foot. */
export function table(k: Living, r: number, hex: number, rnd: Rnd): void {
  const h = r * (0.45 + rnd() * 0.25);
  k.cyl(r * 0.28, r * 0.16, h, 7, darker(hex, 0.6));
  const g = new THREE.CylinderGeometry(r, r * 0.6, r * 0.13, k.faces(16), 1);
  const p = g.getAttribute('position');
  const a = rnd() * 9;
  for (let i = 0; i < p.count; i++) {
    const q = Math.atan2(p.getZ(i), p.getX(i));
    const f = 1 + 0.12 * Math.sin(q * 3 + a) + 0.07 * Math.sin(q * 7 + a * 2);
    p.setXYZ(i, p.getX(i) * f, p.getY(i) + 0.05 * r * Math.sin(q * 2 + a), p.getZ(i) * f);
  }
  g.computeVertexNormals();
  k.glowing(-0.45, () => k.add(g.translate(0, h, 0), hex));
  k.detail(() => {
    for (let i = 0; i < 12; i++) {
      const [q, d] = [rnd() * TAU, Math.sqrt(rnd()) * r * 0.85];
      const [x, z] = [Math.cos(q) * d, Math.sin(q) * d];
      limb(k, [x, h, z], [x, h + 0.11 * r, z], 0.05 * r, 0.02 * r, darker(hex, 1.25), 4);
    }
  });
}

/** Brain coral: a dome with winding ridges. */
export function brain(k: Living, r: number, hex: number, rnd: Rnd): void {
  k.glowing(-0.35, () => boulder(k, r, hex, [0, r * 0.35, 0], rnd, 0.82, 10));
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU;
    const pts: P3[] = Array.from({ length: 5 }, (_, j): P3 => {
      const up = 0.25 + (j / 4) * 1.15;
      const q = a + Math.sin(j * 2.1 + i) * 0.24;
      return [
        Math.cos(q) * Math.cos(up) * r * 1.1,
        r * 0.35 + Math.sin(up) * r * 0.9,
        Math.sin(q) * Math.cos(up) * r * 1.1,
      ];
    });
    k.detail(() => tube(k, pts, r * 0.07, darker(hex, 0.62), 6, 3));
  }
}

/** Tube sponges: a cluster of chimneys. */
export function sponge(k: Living, h: number, hex: number, rnd: Rnd): void {
  const n = 4 + Math.floor(rnd() * 4);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + rnd();
    const d = i ? h * 0.24 : 0;
    const top = h * (0.5 + rnd() * 0.5);
    const r = h * (0.09 + rnd() * 0.04);
    k.lathe(
      [
        [r * 0.75, 0],
        [r * 1.15, top * 0.9],
        [r * 0.95, top],
        [r * 0.62, top * 0.7],
      ],
      7,
      hex,
      Math.cos(a) * d,
      0,
      Math.sin(a) * d,
    );
    k.detail(() =>
      k.add(
        new THREE.CircleGeometry(r * 0.7, k.faces(6))
          .rotateX(-Math.PI / 2)
          .translate(Math.cos(a) * d, top * 0.72, Math.sin(a) * d),
        darker(hex, 0.2),
      ),
    );
  }
}

/** A sea fan: a flat net of branches, across the current. */
export function fan(k: Living, h: number, hex: number, y: number, rnd: Rnd): void {
  k.swaying(y, y + h, h * 0.07, () =>
    k.glowing(-0.4, () => {
      const grow = (x: number, u: number, a: number, len: number, r: number, left: number) => {
        const [x1, u1] = [x + Math.sin(a) * len, u + Math.cos(a) * len];
        const [z, z1] = [(rnd() - 0.5) * 0.05, (rnd() - 0.5) * 0.05];
        const twig = () => limb(k, [x, u, z], [x1, u1, z1], r, r * 0.75, hex, 3);
        if (!left) return k.detail(twig);
        twig();
        const open = 0.38 + rnd() * 0.16;
        for (const s of left > 3 ? [-1.25, 0, 1.25] : [-1, 1])
          grow(x1, u1, a + s * open, len * (0.7 + rnd() * 0.14), r * 0.72, left - 1);
      };
      grow(0, 0, 0, h * 0.24, h * 0.03, 4);
    }),
  );
}

/** Soft coral: a stem with bunches of buds. */
export function soft(k: Living, h: number, hex: number, y: number, rnd: Rnd): void {
  k.swaying(y, y + h, h * 0.09, () => {
    limb(k, [0, 0, 0], [0, h * 0.75, 0], h * 0.12, h * 0.07, 0xf7e3dc, 5);
    k.glowing(-0.6, () => {
      for (let i = 0; i < 9; i++) {
        const a = i * 2.4;
        const u = 0.35 + (i / 9) * 0.62;
        const d = h * 0.3 * (1.15 - u * 0.75);
        const to: P3 = [Math.cos(a) * d, h * u, Math.sin(a) * d];
        k.detail(() => limb(k, [0, h * (u - 0.14), 0], to, h * 0.035, h * 0.025, 0xf3d0cc, 3));
        bud(k, h * (0.1 + rnd() * 0.05), hex, to, [1, 0.9, 1], true);
      }
    });
  });
}

/** Sea whips: long thin rods. */
export function whips(k: Living, h: number, hex: number, y: number, rnd: Rnd): void {
  k.swaying(y, y + h, h * 0.1, () => {
    for (let i = 0; i < 9; i++) {
      const a = rnd() * TAU;
      const d = 0.2 + rnd() * h * 0.1;
      const top = h * (0.55 + rnd() * 0.45);
      const [x, z] = [Math.cos(a) * d, Math.sin(a) * d];
      tube(
        k,
        [
          [x, 0, z],
          [x * 1.4, top * 0.5, z * 1.4],
          [x * 1.9, top, z * 1.7],
        ],
        0.045,
        hex,
        5,
        3,
      );
    }
  });
}

export const ANEMONE_TIPS = [0xff9ad0, 0xb7f36b, 0x9ad8ff, 0xffe27a, 0xd9a0ff, 0x7dffd0] as const;

/**
 * An anemone, `r` wide: a foot, and a wreath of tentacles with bright tips. Home to clownfish.
 */
export function anemone(k: Living, r: number, y: number, rnd: Rnd, tip: number): void {
  const flesh = new THREE.Color(tip)
    .lerp(new THREE.Color(pick([0xc98a5a, 0xb87a8a, 0xa89a5a], rnd)), 0.5)
    .getHex();
  k.cyl(r * 0.92, r * 0.62, r * 0.42, 14, pick([0xb14a7a, 0x9a4fb0, 0xc4593c, 0x5f6fc0], rnd));
  ball(k, r * 0.9, darker(flesh, 0.8), [0, r * 0.4, 0], [1, 0.22, 1], 9);
  const high = r * 0.95;
  k.swaying(y + r * 0.45, y + r * 0.45 + high, r * 0.2, () => {
    const rings: [number, number][] = [
      [0.9, 16],
      [0.64, 11],
      [0.4, 9],
      [0.16, 5],
    ];
    for (const [d, n] of rings)
      for (let i = 0; i < n; i++) {
        const a = ((i + d * 7) / n) * TAU + (rnd() - 0.5) * 0.25;
        const lean = d * 0.55;
        const h = high * (0.62 + rnd() * 0.42);
        const [c, s] = [Math.cos(a), Math.sin(a)];
        const from: P3 = [c * r * d, r * 0.42, s * r * d];
        const mid: P3 = [c * r * (d + lean * 0.55), r * 0.42 + h * 0.6, s * r * (d + lean * 0.55)];
        const to: P3 = [c * r * (d + lean * 0.75), r * 0.42 + h, s * r * (d + lean * 0.75)];
        const arm = () => {
          limb(k, from, mid, r * 0.1, r * 0.088, flesh, 4);
          limb(k, mid, to, r * 0.088, r * 0.062, flesh, 4);
          k.glowing(-1, () => bud(k, r * 0.1, tip, to, [1, 1, 1], true, d < 0.8));
        };
        // From afar one does not miss half of them.
        if (i % (d > 0.8 ? 2 : 3) === 0) arm();
        else k.detail(arm);
      }
  });
}

/** A giant clam, open, with a mantle in blue and green; and in the big one a pearl. */
export function clam(k: Living, r: number, rnd: Rnd, pearl = false): void {
  const half = (up: number) => {
    const n = 40;
    const pos: number[] = [];
    const rim: P3[] = [];
    for (let i = 0; i <= n; i++) {
      const a = -Math.PI / 2 + (i / n) * Math.PI;
      const wave = 1 + 0.1 * Math.cos(a * 14);
      // Round, from the hinge (at -z) to the lip.
      rim.push([
        Math.sin(a) * r * wave,
        up * r * (0.32 + 0.12 * Math.cos(a * 14)),
        Math.cos(a) * r * wave,
      ]);
    }
    const hinge: P3 = [0, up * 0.02 * r, -r * 0.55];
    const back: P3 = [0, up * r * 0.62, -r * 0.05];
    for (let i = 0; i < n; i++) {
      pos.push(...hinge, ...back, ...rim[i], ...hinge, ...back, ...rim[i + 1]);
      pos.push(...rim[i], ...back, ...rim[i + 1]);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    return { g, rim };
  };
  const turn = (g: THREE.BufferGeometry, a: number) =>
    g
      .translate(0, 0, r * 0.55)
      .rotateX(a)
      .translate(0, r * 0.35, -r * 0.55);
  const [low, top] = [half(-1), half(1)];
  k.add(turn(low.g, -0.15), 0xd9cdb8);
  k.add(turn(top.g, -0.95), 0xe6dcc8);
  const colour = pick([0x1f7fe0, 0x14b8a0, 0x7a4fe0], rnd);
  for (const [rim, a] of [
    [low.rim, -0.15],
    [top.rim, -0.95],
  ] as const) {
    const curve = new THREE.CatmullRomCurve3(
      rim.map((p) => new THREE.Vector3(p[0] * 0.94, p[1], p[2] * 0.94)),
    );
    k.glowing(-0.8, () => k.add(turn(new THREE.TubeGeometry(curve, 44, r * 0.085, 5), a), colour));
  }
  k.add(
    turn(
      new THREE.SphereGeometry(r * 0.72, 12, 6).scale(1, 0.2, 0.9).translate(0, 0, r * 0.1),
      -0.15,
    ),
    darker(colour, 0.55),
  );
  if (pearl)
    k.glowing(0.4, () => ball(k, r * 0.2, 0xfdf6f0, [0, r * 0.58, r * 0.25], [1, 1, 1], 12));
}

export function starfish(k: Living, r: number, hex: number, rnd: Rnd): void {
  const spin = rnd() * TAU;
  for (let i = 0; i < 5; i++) {
    const a = spin + (i / 5) * TAU;
    limb(
      k,
      [0, r * 0.12, 0],
      [Math.cos(a) * r, r * 0.05, Math.sin(a) * r],
      r * 0.2,
      r * 0.06,
      hex,
      5,
    );
  }
  bud(k, r * 0.24, darker(hex, 1.15), [0, r * 0.12, 0], [1, 0.6, 1], true);
}

export function urchin(k: Living, r: number, rnd: Rnd): void {
  bud(k, r * 0.4, 0x241a33, [0, r * 0.35, 0], [1, 0.8, 1], true);
  for (let i = 0; i < 24; i++) {
    const [a, u] = [i * 2.4, rnd()];
    const c = Math.sqrt(1 - u * u);
    limb(
      k,
      [0, r * 0.35, 0],
      [Math.cos(a) * c * r, r * 0.35 + u * r, Math.sin(a) * c * r],
      0.035 * r,
      0.008 * r,
      0x352550,
      3,
    );
  }
}

/** A stalk of giant kelp with its blades and floats. */
export function kelp(k: Living, h: number, y: number, rnd: Rnd): void {
  const hex = pick([0x7d8a2e, 0x8f8a30, 0x66782a, 0x9a8f3a], rnd);
  k.swaying(y, y + h, h * 0.085, () => {
    const lean = (rnd() - 0.5) * h * 0.12;
    const n = Math.round(h / 1.25);
    const at = (u: number): P3 => [lean * u * u, h * u, Math.sin(u * 5) * 0.25];
    for (let i = 0; i < 6; i++)
      limb(k, at(i / 6), at((i + 1) / 6), 0.09, 0.08, darker(hex, 0.7), 4);
    for (let i = 1; i < n; i++) {
      const p = at(i / n);
      const a = i * 2.2 + rnd();
      const long = (1.9 + rnd() * 0.9) * (1.15 - 0.35 * (i / n));
      const g = new THREE.PlaneGeometry(0.62, long, 1, 3);
      const q = g.getAttribute('position');
      for (let j = 0; j < q.count; j++) {
        const u = q.getY(j) / long + 0.5;
        const w = Math.sin(Math.PI * Math.min(1, u * 0.9 + 0.12));
        q.setXYZ(j, q.getX(j) * w, u * long * 0.55, u * long * 0.82 + 0.1 * Math.sin(u * 9));
      }
      g.computeVertexNormals();
      k.add(g.rotateY(a).translate(...p), i % 3 ? hex : darker(hex, 1.25));
      bud(
        k,
        0.13,
        0xc9b04a,
        [p[0] + Math.sin(a) * 0.15, p[1], p[2] + Math.cos(a) * 0.15],
        [1, 1.4, 1],
      );
    }
  });
}

/** Giant tube worms: white pipes with red plumes. */
export function worms(k: Living, h: number, y: number, rnd: Rnd): void {
  k.swaying(y, y + h, h * 0.05, () => {
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4;
      const d = 0.16 * Math.sqrt(i) * h * 0.55;
      const top = h * (0.55 + rnd() * 0.45);
      const [x, z] = [Math.cos(a) * d, Math.sin(a) * d];
      const [tx, tz] = [x * 1.5, z * 1.5];
      limb(k, [x, 0, z], [tx, top, tz], 0.13, 0.15, 0xe6e2d6, 5);
      k.glowing(0.28, () => bud(k, 0.22, 0xd8232f, [tx, top + 0.22, tz], [0.8, 1.7, 0.8], true));
    }
  });
}

/** A black smoker: a chimney of ore, its mouth glowing. */
export function smoker(k: Living, h: number, rnd: Rnd): void {
  let [x, z] = [0, 0];
  let r = h * 0.2;
  const n = 5;
  for (let i = 0; i < n; i++) {
    const next: P3 = [x + (rnd() - 0.5) * 0.5, ((i + 1) / n) * h, z + (rnd() - 0.5) * 0.5];
    limb(k, [x, (i / n) * h, z], next, r, r * 0.8, i % 2 ? 0x3a3530 : 0x4a4036, 7);
    boulder(k, r * 1.05, 0x5a4a36, [x, (i / n) * h, z], rnd, 0.6, 6);
    [x, z, r] = [next[0], next[2], r * 0.8];
  }
  k.glowing(0.9, () => k.cyl(r * 0.85, r * 0.85, 0.1, 7, 0xff7a2a, x, h, z));
}

/** A bare rock with something growing on it. */
export function rock(k: Living, r: number, hex: number, y: number, rnd: Rnd, alive = true): void {
  boulder(k, r, hex, [0, r * 0.25, 0], rnd, 0.8, 8);
  if (!alive) return;
  for (let i = 0; i < 3; i++) {
    const a = rnd() * TAU;
    const [x, z] = [Math.cos(a) * r * 0.55, Math.sin(a) * r * 0.55];
    const up = r * 0.72;
    k.at(x, up, z, a, () => {
      const c = pick(CORALS, rnd);
      const f = rnd();
      if (f < 0.35) soft(k, r * 0.7, c, y + up, rnd);
      else if (f < 0.6) sponge(k, r * 0.6, c, rnd);
      else if (f < 0.8) staghorn(k, r * 0.6, c, rnd);
      else brain(k, r * 0.3, c, rnd);
    });
  }
}

/** Something of the reef, about `size` high. */
export function anyCoral(k: Living, size: number, y: number, rnd: Rnd): void {
  const c = pick(CORALS, rnd);
  const f = rnd();
  if (f < 0.2) staghorn(k, size * 1.2, c, rnd);
  else if (f < 0.36) table(k, size * 1.1, c, rnd);
  else if (f < 0.5) brain(k, size * 0.7, c, rnd);
  else if (f < 0.63) sponge(k, size * 1.3, c, rnd);
  else if (f < 0.76) fan(k, size * 1.5, c, y, rnd);
  else if (f < 0.9) soft(k, size * 1.2, c, y, rnd);
  else whips(k, size * 1.7, c, y, rnd);
}
