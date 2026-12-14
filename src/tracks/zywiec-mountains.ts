import * as THREE from 'three';
import { mulberry32 } from '../util/rng';

/**
 * The Beskid panorama round the Żywiec Basin: closed rings of mountain silhouettes beyond the
 * ground, each further one bluer and lighter in the haze, with low mist bands. They are drawn
 * in their own haze colours (no scene fog), so the layers read at any distance.
 *
 * Directions: angle θ = atan2(z - cz, x - cx), with north = -z and east = +x (the lake and the
 * dam are north of the town). Babia Góra stands to the south-east, Skrzyczne (with its
 * transmitter mast) to the west-south-west, the rounded Żar across the lake to the north-east.
 */

/** Centre of the panorama (the middle of the lap). */
export const PANORAMA = { cx: 40, cz: -90 };

export interface Layer {
  r: number;
  /** Colour at the crest and at the foot (hazier, as the mist pools in the valleys). */
  top: number;
  foot: number;
  /** Ridge height (m) as a function of the direction θ. */
  height: (theta: number) => number;
}

const BABIA = Math.PI / 4; // south-east
const SKRZYCZNE = Math.PI - 0.35; // west-south-west
const ZAR = -Math.PI / 3; // north-east, across the lake

/** A bump of the given height and angular half-width centred on θ0 (smooth, broad). */
function peak(theta: number, theta0: number, h: number, width: number): number {
  let d = theta - theta0;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return h * Math.exp(-((d / width) ** 2));
}

/** Rolling ridges: a few sines of the angle with random phases, plus a little jagged noise. */
function ridges(seed: number, base: number, amp: number, jag: number): (theta: number) => number {
  const rnd = mulberry32(seed);
  const waves = [3, 5, 8, 13, 21].map((f) => ({ f, ph: rnd() * Math.PI * 2, a: rnd() }));
  return (theta) => {
    let h = base;
    for (const w of waves) h += Math.sin(theta * w.f + w.ph) * amp * w.a * (6 / (w.f + 3));
    h += Math.sin(theta * 57 + seed) * jag + Math.sin(theta * 91 + seed * 2) * jag * 0.5;
    return h;
  };
}

export const LAYERS: Layer[] = (() => {
  const near = ridges(11, 95, 40, 4);
  const mid = ridges(23, 150, 55, 5);
  const far = ridges(37, 210, 60, 4);
  const farthest = ridges(41, 250, 50, 3);
  return [
    {
      r: 1060,
      top: 0x4e5c56,
      foot: 0x9a8f78,
      height: (th) => near(th) + peak(th, ZAR, 70, 0.22),
    },
    {
      r: 1260,
      top: 0x5d6b80,
      foot: 0xa99f93,
      height: (th) => mid(th) + peak(th, SKRZYCZNE, 140, 0.16),
    },
    {
      r: 1470,
      top: 0x7a879e,
      foot: 0xbdb3a6,
      // Babia Góra: the broad, highest massif.
      height: (th) => far(th) + peak(th, BABIA, 230, 0.2) + peak(th, BABIA + 0.12, 60, 0.07),
    },
    {
      r: 1690,
      top: 0x9ea7ba,
      foot: 0xcfc4b6,
      height: (th) => farthest(th),
    },
  ];
})();

/** Where Skrzyczne's summit (and its mast) is. */
export function skrzyczneSummit(): { x: number; y: number; z: number } {
  const layer = LAYERS[1];
  // The highest point near the peak's direction.
  let best = SKRZYCZNE;
  for (let d = -0.1; d <= 0.1; d += 0.002) {
    if (layer.height(SKRZYCZNE + d) > layer.height(best)) best = SKRZYCZNE + d;
  }
  return {
    x: PANORAMA.cx + Math.cos(best) * layer.r,
    y: layer.height(best),
    z: PANORAMA.cz + Math.sin(best) * layer.r,
  };
}

export const BABIA_THETA = BABIA;
export const SKRZYCZNE_THETA = SKRZYCZNE;
export const ZAR_THETA = ZAR;

const SEGMENTS = 360;
const FOOT_Y = -60;

/** The mountain rings (one mesh) and the mist bands (one transparent mesh). */
export function buildMountains(): THREE.Group {
  const group = new THREE.Group();
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const c = new THREE.Color();
  const push = (x: number, y: number, z: number, hex: number, t = 0, toward = 0) => {
    c.setHex(hex);
    if (toward) c.lerp(new THREE.Color(toward), t);
    pos.push(x, y, z);
    col.push(c.r, c.g, c.b);
    return pos.length / 3 - 1;
  };
  for (const layer of LAYERS) {
    for (let i = 0; i < SEGMENTS; i++) {
      const a0 = (i / SEGMENTS) * Math.PI * 2;
      const a1 = ((i + 1) / SEGMENTS) * Math.PI * 2;
      const h0 = layer.height(a0);
      const h1 = layer.height(a1);
      const p = (a: number, y: number) =>
        [PANORAMA.cx + Math.cos(a) * layer.r, y, PANORAMA.cz + Math.sin(a) * layer.r] as const;
      // Facets: crest colour, a little lighter on faces turned to the low western sun.
      const lit = 0.08 * Math.max(0, Math.cos(a0 - Math.PI)) * (h1 > h0 ? 1 : 0.4);
      const v0 = push(...p(a0, FOOT_Y), layer.foot);
      const v1 = push(...p(a1, FOOT_Y), layer.foot);
      const v2 = push(...p(a1, h1), layer.top, lit, 0xffe2b8);
      const v3 = push(...p(a0, h0), layer.top, lit, 0xffe2b8);
      // Faces point at the centre (seen from inside the ring).
      idx.push(v0, v2, v1, v0, v3, v2);
    }
  }
  // Skrzyczne's transmitter mast: a slim lattice tower in red and white.
  const top = skrzyczneSummit();
  const mast = 70;
  const segs = 7;
  for (let sgm = 0; sgm < segs; sgm++) {
    const y0 = top.y - 4 + (sgm * mast) / segs;
    const y1 = y0 + mast / segs;
    const w = 3.2 * (1 - sgm / (segs + 2));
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

  // Mist: soft bands lying in front of each ring's foot, fading upwards.
  const mp: number[] = [];
  const mc: number[] = [];
  const mi: number[] = [];
  const mist = new THREE.Color(0xf6dcb4);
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
