import * as THREE from 'three';
import { mulberry32 } from '../util/rng';

/** A ring of mountain silhouettes at radius r round the panorama's centre. */
export interface Layer {
  r: number;
  /** Colour at the crest and at the foot (hazier, as the mist pools in the valleys). */
  top: number;
  foot: number;
  /** Ridge height (m) as a function of the direction θ = atan2(z - cz, x - cx). */
  height: (theta: number) => number;
}

/** A bump of the given height and angular half-width centred on θ0 (smooth, broad). */
export function peak(theta: number, theta0: number, h: number, width: number): number {
  let d = theta - theta0;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return h * Math.exp(-((d / width) ** 2));
}

/** Rolling ridges: a few sines of the angle with random phases, plus a little jagged noise. */
export function ridges(
  seed: number,
  base: number,
  amp: number,
  jag: number,
): (theta: number) => number {
  const rnd = mulberry32(seed);
  const waves = [3, 5, 8, 13, 21].map((f) => ({ f, ph: rnd() * Math.PI * 2, a: rnd() }));
  return (theta) => {
    let h = base;
    for (const w of waves) h += Math.sin(theta * w.f + w.ph) * amp * w.a * (6 / (w.f + 3));
    h += Math.sin(theta * 57 + seed) * jag + Math.sin(theta * 91 + seed * 2) * jag * 0.5;
    return h;
  };
}

/** A slim transmitter mast in red and white bands, standing on `top`. */
export function mast(
  push: Push,
  idx: number[],
  top: { x: number; y: number; z: number },
  height: number,
  width: number,
): void {
  const segs = 7;
  for (let sgm = 0; sgm < segs; sgm++) {
    const y0 = top.y - 4 + (sgm * height) / segs;
    const y1 = y0 + height / segs;
    const w = width * (1 - sgm / (segs + 2));
    const hex = sgm % 2 ? 0xe9e4dc : 0xc5523d;
    // A square shaft: four sides.
    const corners = [
      [-w, -w],
      [w, -w],
      [w, w],
      [-w, w],
    ];
    for (let f = 0; f < 4; f++) {
      const [ax, az] = corners[f];
      const [bx, bz] = corners[(f + 1) % 4];
      const v0 = push(top.x + ax, y0, top.z + az, hex);
      const v1 = push(top.x + bx, y0, top.z + bz, hex);
      const v2 = push(top.x + bx, y1, top.z + bz, hex);
      const v3 = push(top.x + ax, y1, top.z + az, hex);
      idx.push(v0, v1, v2, v0, v2, v3);
    }
  }
}

const SEGMENTS = 360;
const FOOT_Y = -60;

export type Push = (
  x: number,
  y: number,
  z: number,
  hex: number,
  t?: number,
  toward?: number,
) => number;

export interface PanoramaOptions {
  /** The mist bands' colour (null: no mist). */
  mist: number | null;
  /** Direction (θ) of the sun: faces turned to it are a little lighter, tinted `sunTint`. */
  sunTheta: number;
  sunTint: number;
  /** Crest colour override by direction and layer (e.g. pale rubble fields), or null. */
  crest?: (theta: number, layer: number, height: number) => number | null;
  /** More geometry in the same mesh (masts, towers). */
  extra?: (push: Push, idx: number[]) => void;
}

/**
 * Closed rings of mountain silhouettes beyond the ground, round `centre` (one mesh, in their
 * own haze colours: no scene fog), and soft mist bands at their feet (one transparent mesh).
 */
export function buildPanorama(
  centre: { cx: number; cz: number },
  layers: Layer[],
  opts: PanoramaOptions,
): THREE.Group {
  const PANORAMA = centre;
  const LAYERS = layers;
  const group = new THREE.Group();
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const c = new THREE.Color();
  const push: Push = (x, y, z, hex, t = 0, toward = 0) => {
    c.setHex(hex);
    if (toward) c.lerp(new THREE.Color(toward), t);
    pos.push(x, y, z);
    col.push(c.r, c.g, c.b);
    return pos.length / 3 - 1;
  };
  for (const [li, layer] of LAYERS.entries()) {
    for (let i = 0; i < SEGMENTS; i++) {
      const a0 = (i / SEGMENTS) * Math.PI * 2;
      const a1 = ((i + 1) / SEGMENTS) * Math.PI * 2;
      const h0 = layer.height(a0);
      const h1 = layer.height(a1);
      const p = (a: number, y: number) =>
        [PANORAMA.cx + Math.cos(a) * layer.r, y, PANORAMA.cz + Math.sin(a) * layer.r] as const;
      // Facets: crest colour, a little lighter on faces turned to the sun.
      const lit = 0.08 * Math.max(0, Math.cos(a0 - opts.sunTheta)) * (h1 > h0 ? 1 : 0.4);
      const v0 = push(...p(a0, FOOT_Y), layer.foot);
      const v1 = push(...p(a1, FOOT_Y), layer.foot);
      const top1 = opts.crest?.(a1, li, h1) ?? layer.top;
      const top0 = opts.crest?.(a0, li, h0) ?? layer.top;
      const v2 = push(...p(a1, h1), top1, lit, opts.sunTint);
      const v3 = push(...p(a0, h0), top0, lit, opts.sunTint);
      // Faces point at the centre (seen from inside the ring).
      idx.push(v0, v2, v1, v0, v3, v2);
    }
  }
  opts.extra?.(push, idx);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  const ring = new THREE.Mesh(
    geo,
    new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide }),
  );
  ring.name = 'mountains';
  group.add(ring);

  if (opts.mist === null) return group;
  // Mist: soft bands lying in front of each ring's foot, fading upwards.
  const mp: number[] = [];
  const mc: number[] = [];
  const mi: number[] = [];
  const mist = new THREE.Color(opts.mist);
  for (const [li, layer] of LAYERS.entries()) {
    const r = layer.r - 40;
    const lo = FOOT_Y + 20;
    const hi = 25 + li * 18;
    for (let i = 0; i < SEGMENTS; i += 2) {
      const a0 = (i / SEGMENTS) * Math.PI * 2;
      const a1 = ((i + 2) / SEGMENTS) * Math.PI * 2;
      // Thicker and thinner patches round the ring.
      const thick = 0.45 + 0.35 * Math.sin(a0 * 7 + li * 2) ** 2;
      const base = mp.length / 3;
      for (const [a, y, alpha] of [
        [a0, lo, thick],
        [a1, lo, thick],
        [a1, hi, 0],
        [a0, hi, 0],
      ]) {
        mp.push(PANORAMA.cx + Math.cos(a) * r, y, PANORAMA.cz + Math.sin(a) * r);
        mc.push(mist.r, mist.g, mist.b, alpha);
      }
      mi.push(base, base + 2, base + 1, base, base + 3, base + 2);
    }
  }
  const mgeo = new THREE.BufferGeometry();
  mgeo.setAttribute('position', new THREE.Float32BufferAttribute(mp, 3));
  mgeo.setAttribute('color', new THREE.Float32BufferAttribute(mc, 4));
  mgeo.setIndex(mi);
  const bands = new THREE.Mesh(
    mgeo,
    new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      fog: false,
      side: THREE.DoubleSide,
    }),
  );
  bands.name = 'mist';
  group.add(bands);
  return group;
}
