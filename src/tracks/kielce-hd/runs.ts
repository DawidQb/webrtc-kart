import * as THREE from 'three';
import { mulberry32 } from '../../util/rng';

/**
 * What rain leaves on plaster. No two runs of water are alike, and no formula for stripes looks
 * like them; so here drops do run down a rough wall, one after the other: they swerve round every
 * bump, like to follow where it is wet already, dry up sooner or later, and leave the dirt they
 * took from the sill.
 */

/** Of one picture: its width and height in pixels, and how large it is on the wall (m). */
const W = 160;
const H = 320;
export const RUN = { wide: 1, high: 2 };
/** How far outside the end of the sill a picture of what runs from there begins (m). */
export const BESIDE = 0.35;
/** How much larger the pictures of leaks at the eaves are than those of sills. */
export const LEAK = 2.1;
/** So many different ones there are of everything. */
export const RUNS = 16;

type Field = Float32Array;

/** Bumps of about `cell` pixels, from -1 to 1. */
function bumps(rnd: () => number, cell: number): (x: number, y: number) => number {
  const n = Math.ceil(W / cell) + 2;
  const v = Float32Array.from({ length: n * (Math.ceil(H / cell) + 2) }, () => rnd() * 2 - 1);
  return (x, y) => {
    const u = Math.max(0, x / cell);
    const w = y / cell;
    const i = Math.min(n - 2, Math.floor(u));
    const j = Math.floor(w);
    const f = Math.min(1, u - i);
    const g = w - j;
    const k = j * n + i;
    return (v[k] * (1 - f) + v[k + 1] * f) * (1 - g) + (v[k + n] * (1 - f) + v[k + n + 1] * f) * g;
  };
}

/** Where water starts: at which pixel, how many drops, how far they get (px), how dirty. */
interface Spring {
  x: number;
  y: number;
  wide: number;
  drops: number;
  far: number;
  dirt: number;
}

function flow(rnd: () => number, springs: Spring[], round = false): Field {
  const out = new Float32Array(W * H);
  const wet = new Float32Array(W * H);
  const [fine, mid, broad] = [2.5, 9, 45].map((c) => bumps(rnd, c));
  const at = (x: number, y: number) => {
    const i = round ? ((x % W) + W) % W : x;
    return i < 0 || i >= W ? -1 : y * W + i;
  };
  for (const s of springs)
    for (let n = 0; n < s.drops; n++) {
      let x = s.x + (rnd() + rnd() - 1) * s.wide;
      let v = 0;
      // (Most dry up soon, and a few get far.)
      const all = s.far * (0.1 - Math.log(1 - rnd() * 0.97) * 0.45);
      const thick = 0.7 + 2 * rnd() ** 2;
      let left = all;
      for (let y = Math.floor(s.y + rnd() * 3); y < H - 1 && left > 0; y++) {
        const i = Math.floor(x);
        const l = at(i - 2, y + 1);
        const r = at(i + 2, y + 1);
        const pull = (r < 0 ? 0 : Math.min(6, wet[r])) - (l < 0 ? 0 : Math.min(6, wet[l]));
        const bump = fine(x, y);
        const lead = 0.05 * bump + 0.035 * mid(x, y) + 0.012 * broad(x, y);
        v = v * 0.7 + lead + pull * 0.0015 + (rnd() - 0.5) * 0.09;
        x += Math.max(-0.7, Math.min(0.7, v));
        // It leaves more where the wall is rough, and the rest where it stops.
        const lay =
          (s.dirt * (0.8 + 0.6 * bump + (left < 3 ? 0.6 : 0)) * (0.3 + 0.7 * (left / all))) / thick;
        for (let k = Math.ceil(x - thick); k <= x + thick; k++) {
          const j = at(k, y);
          if (j < 0) continue;
          const f = 1 - Math.abs(k - x) / thick;
          out[j] += lay * f;
          wet[j] += f;
        }
        left -= 1 + 0.5 * bump;
      }
    }
  return out;
}

/** The same, out of focus: `rx` and `ry` pixels to all sides. */
function blur(a: Field, rx: number, ry: number, round = false): Field {
  // Lines of `n` pixels, `step` apart, `m` of them, `next` apart.
  const pass = (from: Field, r: number, n: number, step: number, m: number, next: number) => {
    const to = new Float32Array(from.length);
    const line = new Float32Array(n + 2 * r + 2);
    const ring = round && step === 1;
    for (let j = 0; j < m; j++) {
      const at = j * next;
      for (let i = 0; i < n; i++) line[i + r] = from[at + i * step];
      if (ring)
        for (let i = 0; i <= r; i++) {
          line[i] = line[n + i];
          line[n + r + i] = line[r + i];
        }
      let sum = 0;
      for (let i = 0; i < 2 * r + 1; i++) sum += line[i];
      for (let i = 0; i < n; i++) {
        to[at + i * step] = sum / (2 * r + 1);
        sum += line[i + 2 * r + 1] - line[i];
      }
    }
    return to;
  };
  let b = a;
  for (let k = 0; k < 2; k++) b = pass(pass(b, rx, W, 1, H, W), ry, H, W, W, 1);
  return b;
}

/** Sharp runs with the grey round them, as a picture from 0 to 1. */
function picture(a: Field, sharp: number, haze: number, [rx, ry]: [number, number], round = false) {
  const soft = blur(a, rx, ry, round);
  return a.map((v, i) => 1 - Math.exp(-sharp * v - haze * soft[i]));
}

const between = (rnd: () => number, a: number, b: number) => a + (b - a) * rnd();

/**
 * A band of runs side by side, `wide` pixels to both sides: each a little longer or shorter than
 * its neighbour, those in the middle the longest.
 */
function band(rnd: () => number, x: number, wide: number, far: number, dirt: number): Spring[] {
  return Array.from({ length: Math.round(3 + wide * between(rnd, 0.7, 1.4)) }, () => {
    const off = rnd() + rnd() - 1;
    return {
      x: x + off * wide,
      y: 0,
      wide: between(rnd, 0.5, 2.4),
      drops: Math.round(between(rnd, 4, 16)),
      far: far * (1 - 0.6 * Math.abs(off)) * between(rnd, 0.25, 1),
      dirt: dirt * between(rnd, 0.5, 1.5),
    };
  });
}

/** From the end of a sill: a band of runs right below it, and a few astray. */
function sillEnd(rnd: () => number): Field {
  const end = (BESIDE / RUN.wide) * W;
  const springs = band(
    rnd,
    end + between(rnd, -1, 8),
    between(rnd, 4, 13) + 20 * rnd() ** 3,
    between(rnd, 80, 460),
    between(rnd, 0.07, 0.2),
  );
  if (rnd() < 0.5)
    springs.push(
      ...band(rnd, end + between(rnd, 14, 60), between(rnd, 2, 14), between(rnd, 30, 260), 0.12),
    );
  for (let k = Math.floor(between(rnd, 0, 5)); k > 0; k--)
    springs.push({
      x: end + between(rnd, -3, 1) + 80 * rnd() ** 1.4,
      y: 0,
      wide: between(rnd, 0.5, 2),
      drops: Math.round(between(rnd, 3, 14)),
      far: between(rnd, 25, 190) * rnd(),
      dirt: between(rnd, 0.06, 0.16),
    });
  return picture(flow(rnd, springs), 1, 3, [7, 15]);
}

/** Along the middle of a sill, over and over: single drops, far from each other. */
function sillMiddle(rnd: () => number): Field {
  const springs = Array.from({ length: Math.floor(between(rnd, 2, 7)) }, (): Spring => ({
    x: rnd() * W,
    y: 0,
    wide: between(rnd, 0.5, 4),
    drops: Math.round(between(rnd, 3, 16)),
    far: between(rnd, 20, 120) * rnd(),
    dirt: between(rnd, 0.08, 0.2),
  }));
  return picture(flow(rnd, springs, true), 1, 1.2, [4, 9], true);
}

/** Where a gutter leaks or the eaves let water through: a wide stain that ends in fingers. */
function leak(rnd: () => number): Field {
  const mid = W * between(rnd, 0.42, 0.58);
  const springs = band(
    rnd,
    mid,
    between(rnd, 10, 48),
    between(rnd, 70, 230),
    between(rnd, 0.05, 0.12),
  );
  if (rnd() < 0.6)
    springs.push(...band(rnd, mid + between(rnd, -30, 30), 6, between(rnd, 60, 260), 0.06));
  return picture(flow(rnd, springs), 1, 2.4, [8, 16]);
}

/** All of them: in red what runs from a sill's end, in green leaks, in blue a sill's middle. */
export function drawRuns(seed = 41): Uint8Array<ArrayBuffer> {
  const rnd = mulberry32(seed);
  const data = new Uint8Array(W * H * 4 * RUNS);
  for (let k = 0; k < RUNS; k++) {
    [sillEnd(rnd), leak(rnd), sillMiddle(rnd)].forEach((a, c) => {
      for (let y = 0; y < H; y++) {
        // (Nothing at the edges, where the picture ends and the wall goes on.)
        const end = Math.min(1, (H - 1 - y) / 40);
        for (let x = 0; x < W; x++) {
          const side = c === 2 ? 1 : Math.min(1, x / 12, (W - 1 - x) / 12);
          const i = y * W + x;
          data[(k * W * H + i) * 4 + c] = Math.round(255 * a[i] * side * end);
        }
      }
    });
  }
  return data;
}

export function runsTexture(): THREE.DataArrayTexture {
  const t = new THREE.DataArrayTexture(drawRuns(), W, H, RUNS);
  t.format = THREE.RGBAFormat;
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}
