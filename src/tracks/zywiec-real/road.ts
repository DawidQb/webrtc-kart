import * as THREE from 'three';
import type { Track } from '../track';
import { mulberry32 } from '../../util/rng';
import { PLACES } from './data';
import { blotches, canvas, grain, grey, paint } from './textures';
import { BRIDGES } from './terrain';

type Ctx = CanvasRenderingContext2D;

/** Everything that runs along the road, by material. */
export type RoadMaterial =
  | 'asphalt'
  | 'asphaltOld'
  | 'alley'
  | 'setts'
  | 'planks'
  | 'paving'
  | 'kerb'
  | 'paint'
  | 'ground'
  | 'concrete'
  | 'metal'
  | 'railing'
  | 'crowd'
  | 'iron'
  | 'panel'
  | 'pales'
  | 'balustrade'
  | 'hedge'
  | 'banner'
  | 'ballast';

type Barrier =
  | 'railing'
  | 'crowd'
  | 'guardrail'
  | 'gardens'
  | 'iron'
  | 'rail'
  | 'bridge'
  | 'foot'
  | 'hedge'
  | 'wall';

interface Section {
  name: string;
  from: number;
  to: number;
  surface: 'asphalt' | 'asphaltOld' | 'alley' | 'setts' | 'planks';
  /** What lies beside the road: town pavement, a grass verge or a bridge deck. */
  side: 'pavement' | 'verge' | 'deck';
  left: Barrier;
  right: Barrier;
  /** Painted lines: centre dashes, edge lines. */
  lines: boolean;
}

const P = PLACES;

/** The lap, section by section (fractions of the lap, in driving order). */
export const SECTIONS: Section[] = [
  {
    name: 'rynek',
    from: 0,
    to: P.komorowskich,
    surface: 'setts',
    side: 'pavement',
    left: 'crowd',
    right: 'crowd',
    lines: false,
  },
  {
    name: 'komorowskich',
    from: P.komorowskich,
    to: P.witosa,
    surface: 'asphalt',
    side: 'pavement',
    left: 'railing',
    right: 'railing',
    lines: true,
  },
  {
    name: 'rondo',
    from: P.witosa,
    to: P.kopernika,
    surface: 'asphalt',
    side: 'verge',
    left: 'guardrail',
    right: 'guardrail',
    lines: true,
  },
  {
    name: 'kopernika',
    from: P.kopernika,
    to: P.bridgeFrom,
    surface: 'asphalt',
    side: 'verge',
    left: 'gardens',
    right: 'guardrail',
    lines: true,
  },
  {
    name: 'sporyski',
    from: P.bridgeFrom,
    to: P.bridgeTo,
    surface: 'asphalt',
    side: 'deck',
    left: 'bridge',
    right: 'bridge',
    lines: true,
  },
  {
    name: 'sporysz',
    from: P.bridgeTo,
    to: P.climbFrom,
    surface: 'asphaltOld',
    side: 'verge',
    left: 'gardens',
    right: 'gardens',
    lines: false,
  },
  {
    name: 'grojec',
    from: P.climbFrom,
    to: P.amfiteatr - 0.02,
    surface: 'asphaltOld',
    side: 'verge',
    left: 'rail',
    right: 'guardrail',
    lines: false,
  },
  {
    name: 'amfiteatr',
    from: P.amfiteatr - 0.02,
    to: P.footFrom,
    surface: 'asphaltOld',
    side: 'verge',
    left: 'rail',
    right: 'iron',
    lines: false,
  },
  {
    name: 'kladka',
    from: P.footFrom,
    to: P.footTo,
    surface: 'planks',
    side: 'deck',
    left: 'foot',
    right: 'foot',
    lines: false,
  },
  {
    name: 'witosa',
    from: P.footTo,
    to: P.witosaPark,
    surface: 'asphaltOld',
    side: 'verge',
    left: 'rail',
    right: 'rail',
    lines: false,
  },
  {
    name: 'park',
    from: P.witosaPark,
    to: P.castleGarden,
    surface: 'alley',
    side: 'verge',
    left: 'iron',
    right: 'iron',
    lines: false,
  },
  {
    name: 'garden',
    from: P.castleGarden,
    to: P.gateFrom - 0.003,
    surface: 'alley',
    side: 'verge',
    left: 'hedge',
    right: 'hedge',
    lines: false,
  },
  {
    name: 'gate',
    from: P.gateFrom - 0.003,
    to: P.gateTo + 0.002,
    surface: 'setts',
    side: 'pavement',
    left: 'wall',
    right: 'wall',
    lines: false,
  },
  {
    name: 'kosciuszki',
    from: P.gateTo + 0.002,
    to: P.rynekFrom,
    surface: 'setts',
    side: 'pavement',
    left: 'crowd',
    right: 'railing',
    lines: false,
  },
  {
    name: 'rynek',
    from: P.rynekFrom,
    to: 1,
    surface: 'setts',
    side: 'pavement',
    left: 'crowd',
    right: 'crowd',
    lines: false,
  },
];

const CHUNK = 120;

/** Collects strips lofted along the lap, split into stretches the camera can cull. */
class Lofts {
  private readonly parts = new Map<
    string,
    { mat: RoadMaterial; pos: number[]; nor: number[]; uv: number[]; idx: number[] }
  >();
  constructor(readonly t: Track) {}

  point(i: number, d: number, h: number): [number, number, number] {
    const { t } = this;
    const k = ((i % t.n) + t.n) % t.n;
    return [t.px[k] + t.tz[k] * d, t.py[k] + h, t.pz[k] - t.tx[k] * d];
  }

  part(mat: RoadMaterial, i: number) {
    const key = `${mat}:${Math.floor(i / CHUNK)}`;
    let p = this.parts.get(key);
    if (!p) this.parts.set(key, (p = { mat, pos: [], nor: [], uv: [], idx: [] }));
    return p;
  }

  /**
   * A profile [(offset, height) …] pulled along samples from…to. Texture: v runs along the
   * road, u across the profile (both in metres / `metres`); `flip` runs u along the road
   * (fences, whose texture stands up).
   */
  loft(
    mat: RoadMaterial,
    from: number,
    to: number,
    profile: (i: number) => [number, number][],
    metres: [number, number],
    flip = false,
  ): void {
    const ds = this.t.length / this.t.n;
    for (let a = from; a < to;) {
      const b = Math.min(to, (Math.floor(a / CHUNK) + 1) * CHUNK);
      const p = this.part(mat, a);
      const base = p.pos.length / 3;
      let width = 0;
      for (let i = a; i <= b; i++) {
        const prof = profile(i);
        width = prof.length;
        let across = 0;
        for (let k = 0; k < prof.length; k++) {
          if (k) across += Math.hypot(prof[k][0] - prof[k - 1][0], prof[k][1] - prof[k - 1][1]);
          p.pos.push(...this.point(i, prof[k][0], prof[k][1]));
          const s = (i * ds) / metres[1];
          p.uv.push(...(flip ? [s, 1 - across / metres[0]] : [across / metres[0], s]));
          // The normal of the profile's edges round this point, in the road's frame.
          const q = prof[Math.max(0, k - 1)];
          const r = prof[Math.min(prof.length - 1, k + 1)];
          const l = Math.hypot(r[0] - q[0], r[1] - q[1]) || 1;
          const side = (r[1] - q[1]) / l;
          const up = (q[0] - r[0]) / l;
          const j = ((i % this.t.n) + this.t.n) % this.t.n;
          p.nor.push(this.t.tz[j] * side, up, -this.t.tx[j] * side);
        }
      }
      for (let i = 0; i < b - a; i++)
        for (let k = 0; k < width - 1; k++) {
          const v = base + i * width + k;
          p.idx.push(v, v + 1, v + width, v + 1, v + width + 1, v + width);
        }
      a = b;
    }
  }

  build(materials: Record<RoadMaterial, THREE.Material>): THREE.Mesh[] {
    const out: THREE.Mesh[] = [];
    for (const [key, p] of this.parts) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(p.pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(p.nor, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(p.uv, 2));
      g.setIndex(p.idx);
      const m = new THREE.Mesh(g, materials[p.mat]);
      m.name = `road ${key}`;
      m.receiveShadow = true;
      m.castShadow = [
        'railing',
        'crowd',
        'iron',
        'panel',
        'pales',
        'balustrade',
        'hedge',
        'banner',
        'metal',
        'concrete',
      ].includes(p.mat);
      out.push(m);
    }
    return out;
  }
}

/** Where posts stand (guardrails, wooden rails, …): position, turn. */
export interface RoadExtras {
  posts: { x: number; y: number; z: number; yaw: number; kind: 'steel' | 'wood' }[];
}

export function buildRoad(
  t: Track,
  materials: Record<RoadMaterial, THREE.Material>,
): { meshes: THREE.Mesh[]; extras: RoadExtras } {
  const L = new Lofts(t);
  const extras: RoadExtras = { posts: [] };
  const hw = t.halfWidth;
  const wall = t.wallOffset;
  const rnd = mulberry32(945);
  const at = (f: number) => Math.round(f * t.n);
  const rails = [P.railSporysz, P.railPark].map(at);
  const nearRails = (i: number) => rails.some((r) => Math.abs(i - r) < 7);

  for (const s of SECTIONS) {
    const a = at(s.from);
    const b = at(s.to);
    // The carriageway, with a slight camber that only the light can see.
    L.loft(
      s.surface,
      a,
      b,
      () => [
        [hw, 0],
        [0, 0.015],
        [-hw, 0],
      ],
      s.surface === 'setts' ? [3, 3] : [6, 6],
    );
    if (s.lines) {
      // P-1: 2 m dashes, 4 m gaps; edge lines.
      for (let i = a; i < b - 2; i += 6)
        L.loft(
          'paint',
          i,
          i + 2,
          () => [
            [0.07, 0.022],
            [-0.07, 0.022],
          ],
          [1, 1],
        );
      for (const sd of [1, -1])
        L.loft(
          'paint',
          a,
          b,
          () => [
            [sd * (hw - 0.3) + 0.06, 0.01],
            [sd * (hw - 0.3) - 0.06, 0.01],
          ],
          [1, 1],
        );
    }
    for (const sd of [1, -1]) {
      const barrier = sd > 0 ? s.left : s.right;
      // Profiles run from the driver's left to the right, so that faces look up (or in).
      const across = (p: [number, number][]) =>
        (sd > 0 ? [...p].reverse() : p).map(([d, h]) => [d * sd, h] as [number, number]);
      if (s.side === 'pavement') {
        const kerb = across([
          [hw, 0],
          [hw + 0.02, 0.05],
          [hw + 0.2, 0.05],
        ]);
        const flags = across([
          [hw + 0.2, 0.05],
          [wall + 3.2, 0.06],
          [wall + 3.4, -0.6],
        ]);
        L.loft('kerb', a, b, () => kerb, [1, 1]);
        L.loft('paving', a, b, () => flags, [2, 2]);
      } else if (s.side === 'verge') {
        const strip = across([
          [hw, 0],
          [hw + 0.45, -0.01],
        ]);
        const grass = across([
          [hw + 0.45, -0.01],
          [wall + 1.6, -0.03],
          [wall + 6, -0.75],
        ]);
        L.loft('ballast', a, b, () => strip, [2, 2]);
        L.loft('ground', a, b, () => grass, [1, 1]);
      } else {
        const deck = across([
          [hw, 0],
          [hw + 0.02, 0.08],
          [wall + 0.25, 0.08],
        ]);
        L.loft('concrete', a, b, () => deck, [3, 3]);
      }
      buildBarrier(L, extras, barrier, sd, a, b, rnd, nearRails);
    }
  }
  bridges(L, t, at);
  zebra(L, at(0.0445));
  zebra(L, at(0.118));
  zebra(L, at(0.192));
  zebra(L, at(0.243));
  zebra(L, at(0.332));
  zebra(L, at(0.376));
  return { meshes: L.build(materials), extras };
}

/** A Polish zebra crossing (P-10): 0.5 m bars along the road. */
function zebra(L: Lofts, i: number) {
  for (let d = -L.t.halfWidth + 0.6; d < L.t.halfWidth - 0.4; d += 1)
    L.loft(
      'paint',
      i,
      i + 4,
      () => [
        [d + 0.5, 0.024],
        [d, 0.024],
      ],
      [1, 1],
    );
}

function buildBarrier(
  L: Lofts,
  extras: RoadExtras,
  kind: Barrier,
  sd: number,
  from: number,
  to: number,
  rnd: () => number,
  gap: (i: number) => boolean,
): void {
  const wall = L.t.wallOffset;
  const stand = (d: number, h0: number, h1: number): [number, number][] =>
    sd > 0
      ? [
          [d, h1],
          [d, h0],
        ]
      : [
          [-d, h0],
          [-d, h1],
        ];
  // Fence textures stand upright: v = 1 at the top on both sides.
  const fence = (
    mat: RoadMaterial,
    a: number,
    b: number,
    h: number,
    len: number,
    d = wall,
    y = 0,
  ) => {
    const t2 = stand(d, y, y + h);
    if (sd > 0) L.loft(mat, a, b, () => t2, [h, len], true);
    else L.loft(mat, a, b, () => [t2[1], t2[0]], [h, len], true);
  };
  const post = (i: number, d: number, k: 'steel' | 'wood') => {
    const [x, y, z] = L.point(i, d * sd, 0);
    const j = ((i % L.t.n) + L.t.n) % L.t.n;
    extras.posts.push({ x, y, z, yaw: Math.atan2(L.t.tx[j], L.t.tz[j]), kind: k });
  };
  // Runs of samples without the level crossings.
  const runs: [number, number][] = [];
  let a = from;
  for (let i = from; i <= to; i++) {
    if (i === to || gap(i)) {
      if (i - a > 2) runs.push([a, i]);
      a = i + 1;
    }
  }
  for (const [r0, r1] of runs) {
    if (kind === 'railing') fence('railing', r0, r1, 1.1, 2);
    else if (kind === 'crowd') {
      fence('crowd', r0, r1, 1.1, 2.4);
      // Race banners on some of the fences.
      for (let i = r0 + 8; i < r1 - 16; i += 44)
        fence('banner', i, i + 12, 0.86, 12, wall - 0.05, 0.14);
    } else if (kind === 'iron') fence('iron', r0, r1, 1.15, 2);
    else if (kind === 'bridge') fence('balustrade', r0, r1, 1.15, 2, wall, 0.08);
    else if (kind === 'foot') fence('iron', r0, r1, 1.25, 2, wall, 0.08);
    else if (kind === 'hedge') hedge(L, r0, r1, sd, 1.15);
    else if (kind === 'wall') {
      const p: [number, number][] = [
        [wall, -0.5],
        [wall, 0.9],
        [wall + 0.5, 0.9],
      ];
      L.loft(
        'concrete',
        r0,
        r1,
        () => (sd > 0 ? [...p].reverse() : p.map(([d, h]) => [-d, h])),
        [3, 3],
      );
    } else if (kind === 'guardrail') {
      // The W-beam and its posts.
      const beam: [number, number][] = [
        [0.02, 0.75],
        [-0.06, 0.7],
        [-0.06, 0.65],
        [0.02, 0.6],
        [0.02, 0.57],
        [-0.06, 0.52],
        [-0.06, 0.47],
        [0.02, 0.42],
      ];
      const p = beam.map(([o, h]) => [sd * (wall + o), h] as [number, number]);
      L.loft('metal', r0, r1, () => (sd > 0 ? p : [...p].reverse()), [1, 1]);
      for (let i = r0 + 1; i < r1; i += 4) post(i, wall + 0.1, 'steel');
    } else if (kind === 'rail') {
      // A two-rail wooden fence.
      for (const h of [0.45, 0.85]) {
        const p: [number, number][] = [
          [wall + 0.06, h + 0.09],
          [wall - 0.02, h + 0.09],
          [wall - 0.02, h - 0.05],
        ];
        L.loft(
          'planks',
          r0,
          r1,
          () => (sd > 0 ? p : p.map(([d, y]) => [-d, y] as [number, number]).reverse()),
          [2, 2],
        );
      }
      for (let i = r0 + 1; i < r1; i += 3) post(i, wall + 0.08, 'wood');
    } else if (kind === 'gardens') {
      // House by house: steel panels, wooden pales on a clinker base, clipped thujas.
      for (let i = r0; i < r1;) {
        const e = Math.min(r1, i + 10 + Math.floor(rnd() * 16));
        const u = rnd();
        if (e - i > 2) {
          if (u < 0.36) fence('panel', i, e, 1.35, 2.5);
          else if (u < 0.68) fence('pales', i, e, 1.3, 2.5);
          else hedge(L, i, e, sd, 1.3 + rnd() * 0.5);
        }
        i = e;
      }
    }
  }
}

function hedge(L: Lofts, a: number, b: number, sd: number, h: number) {
  const w = L.t.wallOffset;
  const wob = (i: number, k: number) =>
    0.05 * Math.sin(i * 1.7 + k * 2.1) + 0.04 * Math.sin(i * 0.61 + k);
  const prof = (i: number) => {
    const p: [number, number][] = [
      [w + 0.02, -0.1],
      [w + wob(i, 0), h * 0.55],
      [w + 0.12 + wob(i, 1), h + wob(i, 2)],
      [w + 0.7, h + wob(i, 3)],
      [w + 0.85, -0.6],
    ];
    return sd > 0 ? p.reverse() : p.map(([d, y]) => [-d, y] as [number, number]);
  };
  L.loft('hedge', a, b, prof, [1.6, 1.6]);
}

/** Deck edges, undersides and abutments of the two bridges. */
function bridges(L: Lofts, t: Track, at: (f: number) => number) {
  for (const [name, b] of Object.entries(BRIDGES)) {
    const w = t.wallOffset + 0.3;
    const deep = name === 'sporyski' ? 0.95 : 0.6;
    const a = at(b.from) - 1;
    const e = at(b.to) + 1;
    L.loft(
      'concrete',
      a,
      e,
      () => [
        [-w, 0.08],
        [-w, -deep],
        [w, -deep],
        [w, 0.08],
      ],
      [3, 3],
    );
    // Abutments: solid under both ends, down below the banks.
    for (const [p, q] of [
      [a - 9, a + 2],
      [e - 2, e + 9],
    ]) {
      L.loft(
        'concrete',
        p,
        q,
        () => [
          [-w, -0.05],
          [-w, -9],
        ],
        [3, 3],
      );
      L.loft(
        'concrete',
        p,
        q,
        () => [
          [w, -9],
          [w, -0.05],
        ],
        [3, 3],
      );
      const face = p < a ? q : p;
      const g = L.part('concrete', face);
      const v = g.pos.length / 3;
      const c = [
        L.point(face, w, -0.1),
        L.point(face, -w, -0.1),
        L.point(face, -w, -9),
        L.point(face, w, -9),
      ];
      const j = ((face % t.n) + t.n) % t.n;
      c.forEach((k, n) => {
        g.pos.push(...k);
        const dir = p < a ? 1 : -1;
        g.nor.push(t.tx[j] * dir, 0, t.tz[j] * dir);
        g.uv.push(n === 0 || n === 3 ? 0 : 5, n < 2 ? 3 : 0);
      });
      g.idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
    }
  }
}

// --- textures --------------------------------------------------------------------------------

function asphalt(base: number, seed: number, cracks: number) {
  return (c: Ctx, w: number, h: number) => {
    c.fillStyle = grey(base);
    c.fillRect(0, 0, w, h);
    blotches(c, w, h, 60, [40, 170], (r) => grey(r() < 0.5 ? base - 40 : base + 45, 0.16), seed);
    const rnd = mulberry32(seed);
    // Repair patches and sealed cracks.
    for (let k = 0; k < cracks; k++) {
      c.fillStyle = grey(base - 16, 0.5);
      c.fillRect(rnd() * w * 0.8, rnd() * h * 0.8, 60 + rnd() * 160, 40 + rnd() * 120);
      c.strokeStyle = grey(base - 45, 0.6);
      c.lineWidth = 1.5 + rnd() * 2;
      c.beginPath();
      let x = rnd() * w;
      let y = rnd() * h;
      c.moveTo(x, y);
      for (let q = 0; q < 9; q++) c.lineTo((x += (rnd() - 0.5) * 110), (y += (rnd() - 0.3) * 80));
      c.stroke();
    }
    // Aggregate: light and dark chippings.
    for (let k = 0; k < 16000; k++) {
      c.fillStyle = grey(rnd() < 0.5 ? base + 50 : base - 40, 0.3 + rnd() * 0.3);
      c.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 1.6, 1 + rnd() * 1.6);
    }
    // Wheel tracks, a little darker and smoother.
    for (const x of [0.22, 0.78]) {
      const g = c.createLinearGradient((x - 0.1) * w, 0, (x + 0.1) * w, 0);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(0.5, 'rgba(0,0,0,0.1)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = g;
      c.fillRect(0, 0, w, h);
    }
    grain(c, w, h, 10, seed + 1);
  };
}

function stones(
  cols: number,
  rows: number,
  base: [number, number, number],
  joint: string,
  vary: number,
  seed: number,
  offset = 0.5,
) {
  return (c: Ctx, w: number, h: number) => {
    c.fillStyle = joint;
    c.fillRect(0, 0, w, h);
    const rnd = mulberry32(seed);
    const sw = w / cols;
    const sh = h / rows;
    for (let r = 0; r < rows; r++)
      for (let k = 0; k <= cols; k++) {
        const first = r * 1000 + (k % cols);
        const q = mulberry32(seed + first * 31);
        const v = 1 + (q() - 0.5) * vary;
        c.fillStyle = `rgb(${base.map((b) => Math.min(255, b * v * (0.97 + q() * 0.06)) | 0).join(',')})`;
        const x = (k - (r % 2) * offset) * sw;
        c.beginPath();
        c.roundRect(
          x + sw * 0.045,
          r * sh + sh * 0.045,
          sw * 0.91,
          sh * 0.91,
          Math.min(sw, sh) * 0.16,
        );
        c.fill();
        c.fillStyle = 'rgba(255,255,255,0.08)';
        c.fillRect(x + sw * 0.1, r * sh + sh * 0.1, sw * 0.8, sh * 0.12);
      }
    blotches(c, w, h, 30, [30, 120], () => grey(rnd() < 0.5 ? 30 : 235, 0.07), seed);
    grain(c, w, h, 9, seed + 3);
  };
}

/** A see-through texture: bars drawn on nothing. */
const clear = (draw: (c: Ctx, w: number, h: number) => void) => (c: Ctx, w: number, h: number) => {
  c.clearRect(0, 0, w, h);
  draw(c, w, h);
};

function bar(c: Ctx, x: number, y: number, w: number, h: number, colour: string) {
  c.fillStyle = colour;
  c.fillRect(x, y, w, h);
  c.fillStyle = 'rgba(255,255,255,0.35)';
  c.fillRect(x, y, w > h ? w : w * 0.35, w > h ? h * 0.35 : h);
  c.fillStyle = 'rgba(0,0,0,0.25)';
  if (w > h) c.fillRect(x, y + h * 0.75, w, h * 0.25);
  else c.fillRect(x + w * 0.75, y, w * 0.25, h);
}

export function leaves(
  c: Ctx,
  w: number,
  h: number,
  n: number,
  tones: string[],
  seed: number,
  size = 7,
) {
  const rnd = mulberry32(seed);
  for (let k = 0; k < n; k++) {
    c.fillStyle = tones[Math.floor((k / n) * tones.length * 0.999)];
    const x = rnd() * w;
    const y = rnd() * h;
    const r = size * (0.6 + rnd() * 0.8);
    for (const ox of [0, w, -w])
      for (const oy of [0, h, -h]) {
        if (x + ox < -r || x + ox > w + r || y + oy < -r || y + oy > h + r) continue;
        c.beginPath();
        c.ellipse(x + ox, y + oy, r, r * 0.5, rnd() * Math.PI, 0, Math.PI * 2);
        c.fill();
      }
  }
}

function banners(c: Ctx, w: number, h: number) {
  const items: [string, string, string][] = [
    ['#0f4c81', '#ffffff', 'ŻYWIEC'],
    ['#ffffff', '#b5232b', 'GRAND PRIX SPORYSZA'],
    ['#2c6e49', '#ffffff', 'BESKIDY'],
    ['#f2c230', '#222222', 'WEBRTC KART'],
  ];
  const bw = w / items.length;
  items.forEach(([bg, fg, text], i) => {
    c.fillStyle = bg;
    c.fillRect(i * bw + 3, 4, bw - 6, h - 8);
    c.fillStyle = fg;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    let size = 74;
    do c.font = `800 ${(size -= 4)}px system-ui, sans-serif`;
    while (c.measureText(text).width > bw - 30);
    c.fillText(text, (i + 0.5) * bw, h / 2 + 3);
  });
}

export function roadMaterials(ground: THREE.Material): {
  materials: Record<RoadMaterial, THREE.Material>;
  textures: THREE.Texture[];
} {
  const textures: THREE.Texture[] = [];
  const solid = (
    draw: (c: Ctx, w: number, h: number) => void,
    size: number,
    fallback: number,
    extra = {},
  ) => {
    const map = paint(size, size, draw, { fallback });
    textures.push(map);
    return new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide, ...extra });
  };
  const fence = (
    draw: (c: Ctx, w: number, h: number) => void,
    w = 256,
    h = 128,
    tint = 0xffffff,
  ) => {
    const map = paint(w, h, clear(draw), { fallback: 0x999999 });
    textures.push(map);
    return new THREE.MeshLambertMaterial({
      map,
      alphaTest: canvas(1, 1) ? 0.4 : 0,
      side: THREE.DoubleSide,
      color: tint,
    });
  };
  const bars =
    (step: number, w: number, colour: string, top = 6) =>
    (c: Ctx, W: number, H: number) => {
      for (let x = step / 2; x < W; x += step) bar(c, x, 10, w, H - 26, colour);
      bar(c, 0, top, W, 9, colour);
      bar(c, 0, H - 24, W, 8, colour);
      bar(c, 0, 2, 9, H - 2, colour);
    };
  return {
    textures,
    materials: {
      ground,
      asphalt: solid(asphalt(98, 31, 3), 1024, 0x5b5c5e),
      asphaltOld: solid(asphalt(122, 41, 9), 1024, 0x747474),
      alley: solid(
        (c, w, h) => {
          asphalt(158, 51, 0)(c, w, h);
          c.fillStyle = 'rgba(190,160,110,0.25)';
          c.fillRect(0, 0, w, h);
        },
        1024,
        0x9f9684,
      ),
      setts: solid(stones(24, 24, [150, 146, 141], '#6b665f', 0.34, 61), 1024, 0x8f8b85),
      paving: solid(stones(10, 20, [182, 177, 168], '#8d887e', 0.14, 71), 1024, 0xb0aba2),
      kerb: solid(stones(1, 1, [196, 194, 189], '#7d7a74', 0.05, 81, 0), 128, 0xc4c2bd),
      planks: solid(
        (c, w, h) => {
          const rnd = mulberry32(91);
          for (let k = 0; k < 24; k++) {
            const v = 0.85 + rnd() * 0.3;
            c.fillStyle = `rgb(${(146 * v) | 0},${(122 * v) | 0},${(96 * v) | 0})`;
            c.fillRect(0, (k * h) / 24, w, h / 24);
            c.fillStyle = 'rgba(0,0,0,0.5)';
            c.fillRect(0, (k * h) / 24, w, 3);
            for (let q = 0; q < 14; q++) {
              c.fillStyle = `rgba(50,35,20,${0.08 + rnd() * 0.12})`;
              c.fillRect(rnd() * w, (k * h) / 24 + rnd() * (h / 24), 60 + rnd() * 200, 1);
            }
          }
          grain(c, w, h, 9, 92);
        },
        512,
        0x927a60,
      ),
      paint: new THREE.MeshLambertMaterial({
        color: 0xe9e9e4,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -4,
        side: THREE.DoubleSide,
      }),
      concrete: solid(
        (c, w, h) => {
          c.fillStyle = grey(178);
          c.fillRect(0, 0, w, h);
          blotches(c, w, h, 60, [10, 90], (r) => grey(r() < 0.6 ? 90 : 240, 0.13), 101);
          c.fillStyle = 'rgba(0,0,0,0.2)';
          c.fillRect(0, 0, w, 3);
          c.fillRect(0, 0, 3, h);
          grain(c, w, h, 12, 102);
        },
        512,
        0xb2b2b0,
      ),
      ballast: solid(
        (c, w, h) => {
          c.fillStyle = '#7d766b';
          c.fillRect(0, 0, w, h);
          const rnd = mulberry32(111);
          for (let k = 0; k < 5000; k++) {
            c.fillStyle = grey(70 + rnd() * 120, 0.8);
            c.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 5, 2 + rnd() * 4);
          }
          grain(c, w, h, 14, 112);
        },
        512,
        0x7d766b,
      ),
      metal: new THREE.MeshStandardMaterial({
        color: 0xb4babd,
        roughness: 0.45,
        metalness: 0.35,
        side: THREE.DoubleSide,
      }),
      railing: fence(bars(26, 6, '#c3c8ca')),
      crowd: fence(
        (c, w, h) => {
          bars(15, 4, '#b9bfc3', 4)(c, w, h);
          bar(c, 0, h - 14, 20, 14, '#9aa0a4');
          bar(c, w - 20, h - 14, 20, 14, '#9aa0a4');
        },
        512,
        128,
      ),
      iron: fence((c, w, h) => {
        for (let x = 12; x < w; x += 24) {
          bar(c, x, 12, 5, h - 16, '#23282a');
          c.fillStyle = '#23282a';
          c.beginPath();
          c.moveTo(x - 4, 14);
          c.lineTo(x + 2.5, 0);
          c.lineTo(x + 9, 14);
          c.fill();
        }
        bar(c, 0, 22, w, 7, '#23282a');
        bar(c, 0, h - 18, w, 7, '#23282a');
        bar(c, 0, 4, 12, h, '#23282a');
      }),
      panel: fence(
        (c, w, h) => {
          c.fillStyle = '#a39e95';
          c.fillRect(0, h - 22, w, 22);
          for (let x = 0; x < w; x += 12) bar(c, x, 2, 3.4, h - 20, '#3b5a48');
          for (const y of [4, h * 0.3, h * 0.56, h - 30]) bar(c, 0, y, w, 6, '#3b5a48');
          bar(c, 0, 0, 13, h, '#345040');
        },
        512,
        256,
      ),
      pales: fence(
        (c, w, h) => {
          c.fillStyle = '#8d5a45';
          c.fillRect(0, h - 74, w, 74);
          c.fillStyle = 'rgba(225,215,200,0.55)';
          for (let y = h - 74; y < h; y += 15) c.fillRect(0, y, w, 2.5);
          for (let y = h - 74, r = 0; y < h; y += 15, r++)
            for (let x = r % 2 ? 0 : 24; x < w; x += 48) c.fillRect(x, y, 2.5, 15);
          for (let x = 34; x < w; x += 34) bar(c, x, 8, 25, h - 86, '#6f4a30');
          bar(c, 0, 0, 34, h, '#966350');
          c.fillStyle = '#b5b0a6';
          c.fillRect(0, 0, 38, 10);
        },
        512,
        256,
      ),
      balustrade: fence((c, w, h) => {
        for (let x = 10; x < w; x += 22) bar(c, x, 12, 6, h - 22, '#5f7f95');
        bar(c, 0, 2, w, 11, '#52728a');
        bar(c, 0, h - 14, w, 8, '#52728a');
        bar(c, 0, 2, 15, h, '#48667d');
      }),
      hedge: solid(
        (c, w, h) => {
          c.fillStyle = '#24391c';
          c.fillRect(0, 0, w, h);
          leaves(c, w, h, 5200, ['#2b4522', '#35542a', '#426632', '#53793d', '#64894a'], 121, 6);
          grain(c, w, h, 12, 122);
        },
        512,
        0x42622f,
      ),
      banner: (() => {
        const map = paint(2048, 128, banners, { fallback: 0x0f4c81 });
        textures.push(map);
        return new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide });
      })(),
    },
  };
}
