import * as THREE from 'three';
import { strainOf } from '../../game/renderer';
import type { ParkedCar } from '../real-town/masonry';
import { drop, empty } from '../../util/memory';
import { canvas } from '../real-town/textures';

/**
 * Parked cars with rounded bodies. A body is drawn through its side view: along its length every
 * station has a roof line, a belt line and a width. Windows, seams, lamps and wheels come from a
 * picture of the car seen from the side, from above, from the front and from behind.
 */

type P2 = [number, number];

interface Model {
  /** The line of bonnet, windscreen, roof and boot, from the tail (-x) to the nose. */
  top: P2[];
  /** The lower edge of the windows. */
  belt: number;
  sill: number;
  /** Half the width. */
  half: number;
  axles: [number, number];
  wheel: number;
  /** Side windows: from … to, along the car, and the pillars between them. */
  panes: [number, number];
  pillars: number[];
  doors: number[];
  /** Windscreen and rear window, seen from above. */
  screens: [number, number][];
}

const MODELS: Model[] = [
  {
    // A hatchback.
    top: [
      [-2.1, 0.72],
      [-2.08, 0.98],
      [-1.78, 1.34],
      [-1.4, 1.45],
      [-0.4, 1.48],
      [0.2, 1.41],
      [1, 0.98],
      [1.6, 0.89],
      [1.98, 0.75],
      [2.1, 0.6],
    ],
    belt: 0.94,
    sill: 0.24,
    half: 0.88,
    axles: [-1.28, 1.32],
    wheel: 0.32,
    panes: [-1.62, 0.92],
    pillars: [-1.18, -0.14],
    doors: [-1.02, -0.1, 0.86],
    screens: [
      [0.26, 0.98],
      [-2.02, -1.72],
    ],
  },
  {
    // A saloon.
    top: [
      [-2.3, 0.7],
      [-2.26, 0.98],
      [-1.75, 1.03],
      [-1.02, 1.38],
      [-0.5, 1.45],
      [0.05, 1.44],
      [0.42, 1.36],
      [1.14, 0.97],
      [1.8, 0.87],
      [2.2, 0.72],
      [2.3, 0.58],
    ],
    belt: 0.95,
    sill: 0.23,
    half: 0.9,
    axles: [-1.38, 1.42],
    wheel: 0.33,
    panes: [-1.42, 1.04],
    pillars: [-1.04, 0],
    doors: [-1, 0.04, 1],
    screens: [
      [0.44, 1.12],
      [-1.68, -1.06],
    ],
  },
  {
    // A tall one for families.
    top: [
      [-2.2, 0.8],
      [-2.17, 1.12],
      [-1.94, 1.5],
      [-1.55, 1.63],
      [-0.2, 1.66],
      [0.38, 1.56],
      [1.02, 1.12],
      [1.72, 1.02],
      [2.1, 0.84],
      [2.2, 0.66],
    ],
    belt: 1.07,
    sill: 0.31,
    half: 0.92,
    axles: [-1.32, 1.36],
    wheel: 0.36,
    panes: [-1.86, 0.94],
    pillars: [-1.2, -0.1],
    doors: [-1.02, -0.06, 0.9],
    screens: [
      [0.42, 1],
      [-2.12, -1.88],
    ],
  },
  {
    // A delivery van.
    top: [
      [-2.7, 2.1],
      [-2.66, 2.34],
      [0.8, 2.38],
      [1.2, 2.26],
      [1.92, 1.28],
      [2.45, 1.1],
      [2.66, 0.86],
      [2.7, 0.66],
    ],
    belt: 1.2,
    sill: 0.3,
    half: 0.99,
    axles: [-1.72, 1.72],
    wheel: 0.36,
    panes: [0.72, 1.86],
    pillars: [],
    doors: [-0.55, 0.62, 1.78],
    screens: [[1.24, 1.9]],
  },
];

/** Straight lines through points, softened over `soft` metres. */
function line(points: P2[], x: number, soft = 0.09): number {
  let sum = 0;
  for (let k = -3; k <= 3; k++) {
    const q = x + (k / 3) * soft;
    let i = 1;
    while (i < points.length - 1 && points[i][0] < q) i++;
    const [[a, ya], [b, yb]] = [points[i - 1], points[i]];
    sum += ya + (yb - ya) * Math.min(1, Math.max(0, (q - a) / (b - a)));
  }
  return sum / 7;
}

const lengthOf = (m: Model) => m.top[m.top.length - 1][0] * 2;
const roof = (m: Model, x: number) => line(m.top, x);
const belt = (m: Model, x: number) => Math.min(roof(m, x) - 0.012, m.belt + x * -0.018);

/** Where each view lies in the picture (pixels, y down), and its metres. */
const PIC = 1024;
const SCALE = 180;
const VIEW = { side: 480, top: 700, front: 1010, back: 1010 } as const;
const wheelAt: P2 = [900, 890];
type View = keyof typeof VIEW;
const uvOf = (view: View, along: number, up: number): P2 => {
  const x =
    view === 'front'
      ? 200 + along * SCALE
      : view === 'back'
        ? 580 + along * SCALE
        : 512 + along * SCALE;
  return [x / PIC, 1 - (VIEW[view] - up * SCALE) / PIC];
};

/** One half of a section: height and distance from the middle, from the sill to the roof. */
function section(m: Model, x: number): P2[] {
  const nose = lengthOf(m) / 2 - Math.abs(x);
  const round = Math.min(1, Math.max(0, nose / 0.5));
  const w = m.half * (0.8 + 0.2 * Math.sqrt(1 - (1 - round) ** 2));
  const [t, b] = [roof(m, x), belt(m, x)];
  const glass = Math.max(0, t - b);
  const lean = Math.min(1, glass / 0.45);
  const tall = Math.min(1, 0.7 / Math.max(0.45, glass));
  const edge = w - 0.07 - 0.17 * lean * (m.top[0][1] > 1.5 ? 0.55 : 1);
  const lerp = (f: number): P2 => [b + glass * f, w - 0.06 + (edge - w + 0.06) * f ** 1.15];
  return [
    [m.sill, w - 0.09],
    [m.sill + 0.09, w - 0.015],
    [m.sill + (b - m.sill) * 0.52, w],
    [b - 0.1, w - 0.012],
    [b - 0.015, w - 0.045],
    lerp(0.03),
    lerp(0.45),
    lerp(1 - 0.17 * tall * lean),
    [t - 0.018 * lean, edge - 0.055],
    [t + 0.012, edge * 0.55],
    [t + 0.022, 0],
  ];
}
/** The first row of a section that is seen in the view from above. */
const ABOVE = 7;

interface Parts {
  pos: number[];
  nor: number[];
  uv: number[];
  dull: number[];
  idx: number[];
}

/** A polygon with a normal and a place in the picture for every corner. */
function put(p: Parts, v: THREE.Vector3[], n: THREE.Vector3[], uv: P2[], dull = 0): void {
  const base = p.pos.length / 3;
  v.forEach((q, i) => {
    p.pos.push(q.x, q.y, q.z);
    p.nor.push(n[i].x, n[i].y, n[i].z);
    p.uv.push(...uv[i]);
    p.dull.push(dull);
  });
  // Counter-clockwise as seen from where the normals point.
  const face = v[1].clone().sub(v[0]).cross(v[2].clone().sub(v[0]));
  const flip = face.dot(n[0].clone().add(n[1]).add(n[2])) < 0;
  for (let i = 1; i + 1 < v.length; i++)
    p.idx.push(base, base + (flip ? i + 1 : i), base + (flip ? i : i + 1));
}

function carGeometry(m: Model, layer: number, near: boolean): THREE.BufferGeometry {
  const p: Parts = { pos: [], nor: [], uv: [], dull: [], idx: [] };
  const L = lengthOf(m) / 2;
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  // Stations: even ones, and where the roof line bends.
  const at = new Set<number>([-L, L]);
  for (const [x] of m.top) at.add(Math.min(L, Math.max(-L, x)));
  if (near) {
    for (let x = -L + 0.3; x < L - 0.2; x += 0.28) at.add(x);
    for (const e of [0.05, 0.13, 0.26]) for (const s of [-1, 1]) at.add(s * (L - e));
  }
  const xs = [...at]
    .sort((a, b) => a - b)
    .filter((x, i, l) => !i || x - l[i - 1] > 0.03 || x === L);
  const rows = near ? [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10] : [0, 2, 4, 7, 8, 10];
  const grid = xs.map((x) => {
    const s = section(m, x);
    return rows.map((r) => V(x, s[r][0], s[r][1]));
  });
  const normal = (i: number, j: number) => {
    const along = grid[Math.min(xs.length - 1, i + 1)][j].clone().sub(grid[Math.max(0, i - 1)][j]);
    const last = rows.length - 1;
    const next = j === last ? grid[i][j - 1].clone().setZ(-grid[i][j - 1].z) : grid[i][j + 1];
    return along.cross(next.clone().sub(grid[i][Math.max(0, j - 1)])).normalize();
  };
  const normals = grid.map((g, i) => g.map((_, j) => normal(i, j)));
  const mirror = (v: THREE.Vector3) => V(v.x, v.y, -v.z);
  for (let i = 0; i + 1 < xs.length; i++)
    for (let j = 0; j + 1 < rows.length; j++) {
      const q = [
        [i, j],
        [i + 1, j],
        [i + 1, j + 1],
        [i, j + 1],
      ];
      const v = q.map(([a, b]) => grid[a][b]);
      const n = q.map(([a, b]) => normals[a][b]);
      const uv = v.map((c) => (rows[j] >= ABOVE ? uvOf('top', c.x, c.z) : uvOf('side', c.x, c.y)));
      put(p, v, n, uv);
      put(p, v.map(mirror), n.map(mirror), uv);
    }
  // Nose and tail.
  for (const [i, view] of [
    [0, 'back'],
    [xs.length - 1, 'front'],
  ] as const)
    for (let j = 0; j + 1 < rows.length; j++) {
      const [a, b] = [grid[i][j], grid[i][j + 1]];
      const v = [a, b, mirror(b), mirror(a)];
      const out = (z: number) => V(view === 'front' ? 1 : -1, 0.1, z * 0.35).normalize();
      put(
        p,
        v,
        v.map((c) => out(c.z / m.half)),
        v.map((c) => uvOf(view, c.z, c.y)),
      );
    }
  // Wheels, a finger's breadth outside the arches painted round them.
  const n = near ? 18 : 8;
  for (const x of m.axles)
    for (const s of [-1, 1]) {
      const z = s * (m.half + 0.012);
      const rim = Array.from({ length: n + 1 }, (_, k) => {
        const a = (k / n) * Math.PI * 2;
        return [Math.cos(a), Math.sin(a)];
      });
      const place = ([c, q]: number[]) => V(x + c * m.wheel, m.wheel + q * m.wheel, z);
      const uv = ([c, q]: number[]): P2 => [
        (wheelAt[0] + c * 100) / PIC,
        1 - (wheelAt[1] - q * 100) / PIC,
      ];
      const face = rim.slice(0, n);
      put(
        p,
        face.map((c) => place(c)),
        face.map(() => V(0, 0, s)),
        face.map(uv),
        1,
      );
      for (let k = 0; near && k < n; k++) {
        const [a, b] = [rim[k], rim[k + 1]];
        const inner = (c: number[]) => place(c).setZ(z - s * 0.2);
        const rubber = uv([0.97, 0]);
        put(
          p,
          [place(a), place(b), inner(b), inner(a)],
          [a, b, b, a].map(([c, q]) => V(c, q, 0)),
          [rubber, rubber, rubber, rubber],
          1,
        );
      }
    }
  // Mirrors on the doors.
  if (near) {
    const x = m.screens[0][1] - 0.2;
    const y = m.belt + 0.09;
    const paint = uvOf('side', (m.doors[0] + m.doors[1]) / 2, m.sill + 0.35);
    const ball = new THREE.SphereGeometry(1, 8, 6);
    const [bp, bi] = [ball.getAttribute('position'), ball.getIndex()!];
    for (const s of [-1, 1])
      for (let k = 0; k < bi.count; k += 3) {
        const corners = [0, 1, 2].map((e) => {
          const i = bi.getX(k + e);
          return V(bp.getX(i), bp.getY(i), bp.getZ(i));
        });
        put(
          p,
          corners.map((c) => V(x + c.x * 0.07, y + c.y * 0.08, s * (m.half + 0.06) + c.z * 0.12)),
          corners,
          [paint, paint, paint],
        );
      }
    ball.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(p.nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(p.uv, 2));
  g.setAttribute(
    'made',
    new THREE.Float32BufferAttribute(
      p.dull.flatMap((d) => [layer, d]),
      2,
    ),
  );
  g.setIndex(p.idx);
  return g;
}

/** The cars from all sides: their colours in RGB, in alpha where they are the car's own paint. */
function pictures(scale: number): THREE.DataArrayTexture {
  const [colour, mask] = [0, 1].map(() => canvas(PIC * scale, PIC * scale));
  const size = colour && mask ? PIC * scale : 1;
  const data = new Uint8Array(size * size * 4 * MODELS.length).fill(255);
  if (colour && mask) {
    for (const { c } of [colour, mask]) c.scale(scale, scale);
    MODELS.forEach((m, layer) => {
      draw(m, colour.c, mask.c);
      const [a, b] = [colour, mask].map(({ c }) => c.getImageData(0, 0, size, size).data);
      for (let y = 0; y < size; y++)
        for (let x = 0; x < size; x++) {
          const from = ((size - 1 - y) * size + x) * 4;
          const to = ((layer * size + y) * size + x) * 4;
          for (let k = 0; k < 3; k++) data[to + k] = a[from + k];
          data[to + 3] = b[from];
        }
      drop(a.buffer);
      drop(b.buffer);
    });
    for (const { el } of [colour, mask]) empty(el);
  }
  const t = new THREE.DataArrayTexture(data, size, size, MODELS.length);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

function draw(m: Model, c: CanvasRenderingContext2D, k: CanvasRenderingContext2D): void {
  for (const x of [c, k]) {
    x.fillStyle = '#fff';
    x.fillRect(0, 0, PIC, PIC);
    x.lineJoin = 'round';
  }
  let view: View = 'side';
  const spot = (u: number, up: number): P2 => {
    const [x, y] = uvOf(view, u, up);
    return [x * PIC, (1 - y) * PIC];
  };
  const path = (points: P2[]) => {
    for (const x of [c, k]) {
      x.beginPath();
      points.forEach((p, i) => (i ? x.lineTo(...spot(...p)) : x.moveTo(...spot(...p))));
      x.closePath();
    }
  };
  /** Something that is not painted in the car's colour. */
  const own = (points: P2[], fill: string, edge = 0) => {
    path(points);
    k.fillStyle = k.strokeStyle = '#000';
    c.fillStyle = c.strokeStyle = fill;
    c.fill();
    k.fill();
    if (!edge) return;
    c.lineWidth = k.lineWidth = edge;
    c.strokeStyle = '#0a0b0c';
    c.stroke();
    k.stroke();
  };
  const box = (x0: number, y0: number, x1: number, y1: number): P2[] => [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ];
  /** A seam between two sheets: a dark line with a bright edge. */
  const seam = (points: P2[]) => {
    for (const [style, off] of [
      ['rgba(255,255,255,0.35)', 2],
      ['rgba(0,0,0,0.75)', 0],
    ] as const) {
      c.strokeStyle = style;
      c.lineWidth = 2;
      c.beginPath();
      points.forEach((p, i) => {
        const [x, y] = spot(...p);
        if (i) c.lineTo(x + off, y);
        else c.moveTo(x + off, y);
      });
      c.stroke();
    }
  };
  const L = lengthOf(m) / 2;
  const glass = '#0d1114';
  const trim = '#17191b';
  const tall = m.top[0][1] > 1.5;

  // From the side. A shade below the shoulder, and dark towards the ground.
  const [, low] = spot(0, m.sill);
  const [, high] = spot(0, m.belt);
  const g = c.createLinearGradient(0, high, 0, low);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(0.45, 'rgba(0,0,0,0.05)');
  g.addColorStop(0.55, 'rgba(0,0,0,0.16)');
  g.addColorStop(1, 'rgba(0,0,0,0.34)');
  c.fillStyle = g;
  c.fillRect(0, high, PIC, low - high + 4);
  own(box(-L, m.sill - 0.05, L, m.sill + 0.07), trim);
  const [from, to] = m.panes;
  const pane: P2[] = [];
  for (let x = from; x <= to + 1e-6; x += (to - from) / 24)
    pane.push([x, Math.max(belt(m, x) + 0.03, roof(m, x) - 0.085)]);
  for (let x = to; x >= from - 1e-6; x -= (to - from) / 24) pane.push([x, belt(m, x) + 0.028]);
  own(pane, glass, 5);
  for (const x of m.pillars)
    own(
      [
        [x - 0.035, belt(m, x)],
        [x + 0.035, belt(m, x)],
        [x + 0.02, roof(m, x) - 0.07],
        [x - 0.05, roof(m, x) - 0.07],
      ],
      '#050606',
    );
  m.doors.forEach((x) =>
    seam([
      [x, belt(m, x)],
      [x + 0.02, m.sill + 0.4],
      [x - 0.04, m.sill + 0.12],
    ]),
  );
  seam([
    [m.doors[0], m.sill + 0.12],
    [m.doors[m.doors.length - 1], m.sill + 0.12],
  ]);
  for (const x of m.doors.slice(0, -1))
    own(box(x + 0.09, m.belt - 0.13, x + 0.26, m.belt - 0.105), '#2a2d30');
  // Bumpers and lamps go round the corners.
  seam([
    [L - 0.42, m.sill + 0.1],
    [L - 0.36, m.belt - 0.36],
    [L, m.belt - 0.38],
  ]);
  seam([
    [-L + 0.4, m.sill + 0.1],
    [-L + 0.32, m.belt - 0.34],
    [-L, m.belt - 0.34],
  ]);
  own(
    [
      [L + 0.05, m.belt - 0.36],
      [L + 0.05, m.belt - 0.2],
      [L - 0.42, m.belt - 0.13],
      [L - 0.3, m.belt - 0.3],
    ],
    '#c9d3d8',
    3,
  );
  const lamp = tall ? 0.42 : 0.3;
  own(
    box(-L - 0.05, m.belt - 0.3 + (tall ? 0.1 : 0), -L + (tall ? 0.09 : 0.26), m.belt - 0.3 + lamp),
    '#8e1016',
    3,
  );
  // Arches.
  for (const x of m.axles) {
    const [cx, cy] = spot(x, m.wheel);
    for (const q of [c, k]) {
      q.fillStyle = q === c ? '#040404' : '#000';
      q.beginPath();
      q.arc(cx, cy, (m.wheel + 0.055) * SCALE, 0, 7);
      q.fill();
    }
    c.strokeStyle = 'rgba(0,0,0,0.25)';
    c.lineWidth = 5;
    c.beginPath();
    c.arc(cx, cy, (m.wheel + 0.085) * SCALE, Math.PI, Math.PI * 2);
    c.stroke();
  }

  // From above: the windows in front and behind, and the seams of the bonnet.
  view = 'top';
  m.screens.forEach(([a, b], i) => {
    const wide = (x: number) => section(m, x)[8][1] - 0.012;
    const [e, f] = [wide(a), wide(b)];
    own(
      [
        [a, -0.05],
        [b, -0.05],
        [b, f],
        [a, e],
      ],
      glass,
      4,
    );
    // Wipers.
    if (!i) own(box(b - 0.06, 0, b - 0.035, f - 0.1), '#020202');
  });
  const bonnet = m.screens[0][1] + 0.05;
  seam([
    [bonnet, 0],
    [bonnet, m.half - 0.16],
    [L - 0.3, m.half - 0.22],
    [L - 0.16, 0],
  ]);

  // The nose: lamps, grille and number plate.
  const plate = (y: number) => {
    own(box(-0.26, y, 0.26, y + 0.115), '#e9e9e4', 2);
    own(
      box(view === 'front' ? 0.22 : -0.26, y, view === 'front' ? 0.26 : -0.22, y + 0.115),
      '#1d3f94',
    );
    c.save();
    const [x, py] = spot(0, y + 0.02);
    c.fillStyle = '#17181a';
    c.font = 'bold 16px sans-serif';
    c.textAlign = 'center';
    // (Seen from in front the picture runs from right to left.)
    c.translate(x, py);
    if (view === 'front') c.scale(-1, 1);
    c.fillText('TK 00000', 3, 0);
    c.restore();
  };
  view = 'front';
  own(box(-1, m.sill - 0.05, 1, m.sill + 0.04), trim);
  own(box(-0.55, m.sill + 0.06, 0.55, m.sill + 0.17), '#0b0c0d', 3);
  own(box(-0.42, m.belt - 0.34, 0.42, m.belt - 0.24), '#101214', 3);
  for (const s of [-1, 1]) own(box(s * 0.46, m.belt - 0.37, s * 1, m.belt - 0.2), '#d5dee2', 3);
  plate(m.sill + 0.19);
  view = 'back';
  own(box(-1, m.sill - 0.05, 1, m.sill + 0.1), trim);
  if (tall) {
    seam([
      [0, m.sill + 0.12],
      [0, 2.1],
    ]);
    for (const s of [-1, 1]) own(box(s * 0.12, 1.35, s * 0.66, 1.95), glass, 4);
  }
  seam([
    [-0.62, m.belt - 0.34],
    [0.62, m.belt - 0.34],
  ]);
  for (const s of [-1, 1])
    own(box(s * (tall ? 0.68 : 0.42), m.belt - 0.3, s * 1, m.belt - 0.13), '#9c1219', 3);
  plate(tall ? m.sill + 0.2 : m.belt - 0.31);

  // A wheel: tyre, rim and five double spokes over a dark brake.
  const [wx, wy] = wheelAt;
  const disc = (r: number, fill: string) => {
    c.fillStyle = fill;
    c.beginPath();
    c.arc(wx, wy, r, 0, 7);
    c.fill();
  };
  k.fillStyle = '#000';
  k.fillRect(wx - 112, wy - 112, 224, 224);
  c.fillStyle = '#141516';
  c.fillRect(wx - 112, wy - 112, 224, 224);
  disc(101, '#17181a');
  disc(90, '#1e2022');
  disc(74, '#8d9296');
  disc(68, '#0d0e0f');
  c.strokeStyle = '#a4a9ad';
  c.lineWidth = 9;
  for (let i = 0; i < 10; i++) {
    const a = (Math.floor(i / 2) / 5) * Math.PI * 2 + (i % 2 ? 0.17 : -0.17);
    c.beginPath();
    c.moveTo(wx + Math.cos(a) * 12, wy + Math.sin(a) * 12);
    c.lineTo(wx + Math.cos(a) * 70, wy + Math.sin(a) * 70);
    c.stroke();
  }
  disc(17, '#b4b9bc');
  disc(9, '#5d6266');
}

function carPaint(map: THREE.DataArrayTexture): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ roughness: 0.3, metalness: 0.25 });
  // (A body has no floor: by its inner sides alone the sun would shine right through its roof.)
  material.shadowSide = THREE.DoubleSide;
  material.onBeforeCompile = (s) => {
    s.uniforms.carMap = { value: map };
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute vec2 made;\nvarying vec3 vSpot;\nvarying float vDull;',
      )
      .replace(
        '#include <uv_vertex>',
        '#include <uv_vertex>\nvSpot = vec3(uv, made.x);\nvDull = made.y;',
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform mediump sampler2DArray carMap;
varying vec3 vSpot;
varying float vDull;`,
      )
      .replace(
        '#include <color_fragment>',
        `vec4 seen = texture(carMap, vSpot);
float body = seen.a;
diffuseColor.rgb = seen.rgb;
#if defined(USE_COLOR) || defined(USE_COLOR_ALPHA)
diffuseColor.rgb *= mix(vec3(1.0), vColor.rgb, body);
#endif`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        'float roughnessFactor = mix(mix(0.07, roughness, body), 0.75, vDull);',
      )
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metalness * body;');
  };
  return material;
}

/** How far off plain bodies stand in for the rounded ones, and from where cars are left out. */
const ROUND_TO = 48;
const SEEN_TO = 340;

/** A car stands with all its wheels on the ground, however that slopes. */
export function onWheels(
  matrix: THREE.Matrix4,
  [x, y, z]: [number, number, number],
  a: number,
  ground: (x: number, z: number) => number,
): THREE.Matrix4 {
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const under = (u: number, v: number) => ground(x + u * c - v * s, z + u * s + v * c);
  const [fl, fr, bl, br] = [
    under(1.35, -0.75),
    under(1.35, 0.75),
    under(-1.35, -0.75),
    under(-1.35, 0.75),
  ];
  const [ahead, across] = [(fl + fr - bl - br) / 5.4, (fr + br - fl - bl) / 3];
  // (Steeper than any street: there is a wall under it, or a step.)
  if (Math.abs(ahead) > 0.3 || Math.abs(across) > 0.3)
    return matrix.makeRotationY(-a).setPosition(x, y, z);
  const X = new THREE.Vector3(c, ahead, s).normalize();
  const Y = new THREE.Vector3(-s, across, c).cross(X).normalize();
  return matrix
    .makeBasis(X, Y, new THREE.Vector3().crossVectors(X, Y))
    .setPosition(x, (fl + fr + bl + br) / 4 + 0.01, z);
}

/** All parked cars and vans, in one draw. */
export function buildCars(
  parked: readonly ParkedCar[],
  ground: (x: number, z: number) => number,
  /** Of their pictures. */
  scale = 1,
): {
  meshes: THREE.Mesh[];
  textures: THREE.Texture[];
} {
  if (!parked.length) return { meshes: [], textures: [] };
  const map = pictures(scale);
  const shapes = MODELS.map((m, i) => [carGeometry(m, i, true), carGeometry(m, i, false)]);
  const count = (f: (g: THREE.BufferGeometry) => number) =>
    shapes.flat().reduce((sum, g) => sum + f(g), 0);
  const batch = new THREE.BatchedMesh(
    parked.length,
    count((g) => g.getAttribute('position').count),
    count((g) => g.getIndex()!.count),
    carPaint(map),
  );
  const ids = shapes.map((l) => l.map((g) => batch.addGeometry(g)));
  for (const g of shapes.flat()) g.dispose();
  const matrix = new THREE.Matrix4();
  const colour = new THREE.Color();
  const cars = parked.map(({ at: [x, y, z], a, hex, van }) => {
    const luck = Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1;
    const [near, far] = ids[van ? 3 : luck < 0.45 ? 0 : luck < 0.75 ? 1 : 2];
    const id = batch.addInstance(far);
    batch.setMatrixAt(id, onWheels(matrix, [x, y, z], a, ground));
    batch.setColorAt(id, colour.setHex(hex));
    return { id, x, z, near, far, shown: 1 };
  });
  batch.name = 'cars';
  batch.castShadow = batch.receiveShadow = true;
  batch.sortObjects = false;
  batch.frustumCulled = false; // (each car is, by itself)
  /** Show each car as finely as it is seen from here. */
  const last = { x: Infinity, z: 0, share: 1 };
  const look = ({ x, z }: THREE.Vector3, share: number) => {
    // (A few metres make no difference.)
    if (Math.hypot(last.x - x, last.z - z) < 4 && last.share === share) return;
    Object.assign(last, { x, z, share });
    for (const c of cars) {
      const d = Math.hypot(c.x - x, c.z - z);
      const now = d > SEEN_TO * (0.4 + 0.6 * share) ? 0 : d > ROUND_TO * share ? 1 : 2;
      if (now === c.shown) continue;
      if (!now !== !c.shown) batch.setVisibleAt(c.id, now > 0);
      if (now) batch.setGeometryIdAt(c.id, now > 1 ? c.near : c.far);
      c.shown = now;
    }
  };
  const cull = batch.onBeforeRender;
  const eye = new THREE.Vector3();
  batch.onBeforeRender = (renderer, scene, camera, ...rest) => {
    look(eye.setFromMatrixPosition(camera.matrixWorld), [1, 0.8, 0.5, 0.25][strainOf(scene)]);
    cull.call(batch, renderer, scene, camera, ...rest);
  };
  return { meshes: [batch], textures: [map] };
}
