import type { Building } from '../real-town/map';
import { contains, type P2 } from '../real-town/roof';
import type { RealTerrain } from '../real-town/terrain';
import type { HdMasonry } from './masonry';
import { CODE } from './materials';
import { Wall, type Put } from './relief';

/**
 * The church of Saint Hedwig (św. Jadwigi Królowej) on Słoneczne Wzgórze, whose tower rises over
 * the blocks: tall pointed arches side by side all the way round, a red roof climbing towards the
 * tower, and that one ending in four more arches with a spire between them. After photographs by
 * Jarosław Kruk and "ceresina" (Wikimedia Commons), on the outline that OpenStreetMap has.
 */

const CREAM = 0xf3ead6;
const PINK = 0xe9cbb6;
const ROOF = 0xb5402b;
const PANE = 0x4d3424;
const SLATE = 0x5d6156;

/** The piers between the arches, round the nave with the outside on the left. */
const PIERS: P2[] = [
  [1715, -1997.5],
  [1712.9, -1991.4],
  [1710.6, -1985.4],
  [1709.8, -1980.4],
  [1712.6, -1976.2],
  [1717, -1971.6],
  [1723.4, -1968.8],
  [1732.4, -1967],
  [1737.6, -1967.3],
  [1741.7, -1972.4],
  [1742.8, -1979],
  [1743.5, -1986.2],
  [1735, -1989.4],
  [1725, -1993.5],
];
const TOWER = { x: 1727.7, z: -1970.1, side: 6.2, out: [-0.19, 0.98] as P2 };
/** The nave's ridge, from the tower to its far end: x, z and height. */
const RIDGE = [
  [1727.6, -1973, 24.6],
  [1726, -1989, 20],
] as const;

/** The parts of the map's church that this one takes the place of. */
export const isNave = (b: Building): boolean => {
  if (b.type !== 'church') return false;
  const n = b.ring.length / 2;
  let [x, z] = [0, 0];
  for (let i = 0; i < b.ring.length; i += 2) {
    x += b.ring[i] / n;
    z += b.ring[i + 1] / n;
  }
  return contains(PIERS, [x, z]) && b.ring.length > 40;
};

/** How high a pointed arch is `u` (-1 to 1) from its middle, as a share of its rise. */
const ogive = (u: number, slim: number): number => {
  const r = (1 + slim * slim) / 2;
  return Math.sqrt(Math.max(0, r * r - (Math.abs(u) + r - 1) ** 2)) / slim;
};
const FLAT = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
];
const smooth = CODE.render;

/** A wall front with one pointed arch let into it, and a slit of a window in that. */
function arch(
  w: Wall,
  o: {
    /** Half the opening, its springing and its top. */
    a: number;
    spring: number;
    top: number;
    /** Upper edge of the wall, over the whole width. */
    edge: (u: number) => number;
    deep: number;
    behind: number;
    face: number;
  },
): void {
  const mid = w.length / 2;
  const K = 12;
  const slim = (o.top - o.spring) / o.a;
  const rise = (u: number) =>
    Math.abs(u - mid) >= o.a - 1e-6
      ? o.spring
      : o.spring + (o.top - o.spring) * ogive((u - mid) / o.a, slim);
  const q = (p: number[][], hex: number, open = 1) => w.put(p, FLAT, smooth, hex, open);
  w.panel([0, 0, mid - o.a, o.edge(0)], 0, smooth, o.face);
  w.panel([mid + o.a, 0, w.length, o.edge(w.length)], 0, smooth, o.face);
  for (let k = 0; k < K; k++) {
    // (Closer together where the curve is steep.)
    const at = (i: number) => mid - o.a * Math.cos((i / K) * Math.PI);
    const [u0, u1] = [at(k), at(k + 1)];
    const [h0, h1] = [rise(u0), rise(u1)];
    q([w.at(u0, h0, 0), w.at(u1, h1, 0), w.at(u1, o.edge(u1), 0), w.at(u0, o.edge(u0), 0)], o.face);
    const back = -o.deep;
    q(
      [w.at(u0, 0, back), w.at(u1, 0, back), w.at(u1, h1, back), w.at(u0, h0, back)],
      o.behind,
      0.8,
    );
    q([w.at(u0, h0, back), w.at(u1, h1, back), w.at(u1, h1, 0), w.at(u0, h0, 0)], CREAM, 0.7);
    // A pale edge that follows the arch.
    const rim = 0.32;
    q(
      [w.at(u0, h0, 0.1), w.at(u1, h1, 0.1), w.at(u1, h1 + rim, 0.1), w.at(u0, h0 + rim, 0.1)],
      CREAM,
    );
  }
  for (const s of [-1, 1]) {
    const u = mid + s * o.a;
    const p = [
      w.at(u, 0, 0),
      w.at(u, 0, -o.deep),
      w.at(u, o.spring, -o.deep),
      w.at(u, o.spring, 0),
    ];
    q(s < 0 ? p : p.reverse(), CREAM, 0.7);
  }
}

/** A narrow window with a pointed head, `out` from the wall. */
function slit(w: Wall, u: number, half: number, y0: number, y1: number, out: number): void {
  w.panel([u - half, y0, u + half, y1], out, CODE.paint, PANE);
  w.put(
    [w.at(u - half, y1, out), w.at(u + half, y1, out), w.at(u, y1 + half * 3, out)],
    FLAT.slice(0, 3),
    CODE.paint,
    PANE,
  );
}

export function hedwigChurch(m: HdMasonry, terrain: RealTerrain): void {
  const y = terrain.heightAt(1727, -1980) - 0.3;
  m.goto(1727, -1980);
  const put = m.here();
  /** The eaves climb towards the tower. */
  const eaves = ([, z]: P2) => 17 + 4 * Math.min(1, Math.max(0, (z + 1996) / 28));
  const ridge = (z: number) => {
    const [a, b] = RIDGE;
    const f = Math.min(1, Math.max(0, (a[1] - z) / (a[1] - b[1])));
    return [a[0] + (b[0] - a[0]) * f, y + a[2] + (b[2] - a[2]) * f, a[1] + (b[1] - a[1]) * f];
  };
  PIERS.forEach((p, i) => {
    const next = PIERS[(i + 1) % PIERS.length];
    const w = new Wall(put, [p[0], y, p[1]], next, 22, PINK);
    const [h0, h1] = [eaves(p), eaves(next)];
    const l = w.length;
    // Each bay ends in a gentle point of its own.
    const edge = (u: number) =>
      h0 + ((h1 - h0) * u) / l + 1.5 * (1 - Math.abs((2 * u) / l - 1) ** 1.5);
    const a = Math.min(2.9, l / 2 - 0.45);
    const top = Math.min(h0, h1) - 0.4;
    arch(w, { a, spring: 7, top, edge, deep: 0.7, behind: PINK, face: PINK });
    slit(w, l / 2, 0.42, 1.4, 11.5, -0.66);
    w.block([0, 0, l, 0.7], 0.12, 0xa5563f, { ends: false });
    // The roof over it.
    const K = 6;
    for (let k = 0; k < K; k++) {
      const [u0, u1] = [(l * k) / K, (l * (k + 1)) / K];
      const [q0, q1] = [w.at(u0, edge(u0), 0.25), w.at(u1, edge(u1), 0.25)];
      const [r0, r1] = [ridge(q0[2]), ridge(q1[2])];
      const up = Math.hypot(...r0.map((v, j) => v - q0[j])) / 2.6;
      const same = Math.hypot(...r0.map((v, j) => v - r1[j])) < 0.05;
      const corners = same ? [q0, q1, r1] : [q0, q1, r1, r0];
      const uv = [
        [u0 / 2.6, 0],
        [u1 / 2.6, 0],
        [u1 / 2.6, up],
        [u0 / 2.6, up],
      ];
      put(corners, uv.slice(0, corners.length), CODE.material('tiles'), ROOF);
    }
    // The pier: a slim blade, standing out from the walls.
    const before = PIERS[(i + PIERS.length - 1) % PIERS.length];
    const [ex, ez] = [next[0] - before[0], next[1] - before[1]];
    const turn = Math.atan2(ez, ex);
    m.box(p[0], y, p[1], [0.55, h0 + 0.5, 1.5], turn, 'plaster', CREAM);
  });
  tower(m, put, y);
}

function tower(m: HdMasonry, put: Put, y: number): void {
  const { x, z, side, out } = TOWER;
  const s = side / 2;
  const corner = (i: number, j: number, r = s): P2 => [
    x + (out[1] * i + out[0] * j) * r,
    z + (-out[0] * i + out[1] * j) * r,
  ];
  const [SPRING, TOP] = [30, 39];
  const THICK = 0.7;
  // Front, right, back, left, each from its left end to its right one.
  const ring = [corner(-1, 1), corner(1, 1), corner(1, -1), corner(-1, -1)];
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % 4];
    const w = new Wall(put, [a[0], y, a[1]], b, TOP, CREAM);
    const [l, mid] = [w.length, w.length / 2];
    const slim = (TOP - SPRING) / mid;
    // The top is an arch itself, a petal as wide as the tower.
    const petal = (u: number) => SPRING - 1.5 + (TOP - SPRING + 1.5) * ogive((u - mid) / mid, slim);
    arch(w, {
      a: mid - 0.95,
      spring: SPRING - 2,
      top: TOP - 2.6,
      edge: petal,
      deep: 0.6,
      behind: PINK,
      face: CREAM,
    });
    // Its inner side shows between the other three.
    const K = 10;
    for (let k = 0; k < K; k++) {
      const at = (j: number) => mid - mid * Math.cos((j / K) * Math.PI);
      const [u0, u1] = [at(k), at(k + 1)];
      const back = (u: number, v: number) => w.at(u, v, -THICK);
      const low = SPRING - 1.5;
      put(
        [back(u1, low), back(u0, low), back(u0, petal(u0)), back(u1, petal(u1))],
        FLAT,
        smooth,
        CREAM,
      );
      put(
        [w.at(u0, petal(u0), 0), w.at(u1, petal(u1), 0), back(u1, petal(u1)), back(u0, petal(u0))],
        FLAT,
        smooth,
        CREAM,
      );
    }
    // The bells' opening, with its tracery, over two pale panels.
    const [y0, y1] = [SPRING - 3.4, TOP - 3.4];
    w.panel([mid - 1.7, y0, mid + 1.7, y1 - 3], -0.55, CODE.paint, 0x26221f);
    w.put(
      [w.at(mid - 1.7, y1 - 3, -0.55), w.at(mid + 1.7, y1 - 3, -0.55), w.at(mid, y1, -0.55)],
      FLAT.slice(0, 3),
      CODE.paint,
      0x26221f,
    );
    for (const d of [-1.1, -0.4, 0.4, 1.1])
      w.block([mid + d - 0.05, y0, mid + d + 0.05, y1 - 1.6 - Math.abs(d)], -0.42, 0x6b665d, {
        back: -0.55,
        code: CODE.paint,
      });
    w.block([mid - 0.14, 23, mid + 0.14, y0], -0.45, PANE, { back: -0.6, code: CODE.paint });
    // The corner's own post.
    m.box(a[0], y, a[1], [0.8, SPRING + 0.4, 0.8], Math.atan2(-out[0], out[1]), 'plaster', CREAM);
    // The spire.
    const [r0, r1] = [ring[i], b].map(([u, v]) => [
      x + (u - x) * 0.72,
      y + SPRING + 1.5,
      z + (v - z) * 0.72,
    ]);
    put(
      [r0, r1, [x, y + 47, z]],
      [
        [0, 0],
        [l / 1.5, 0],
        [l / 3, 11],
      ],
      CODE.material('slate'),
      SLATE,
    );
  });
  // Its cross.
  m.box(x, y + 46.6, z, [0.14, 2, 0.14], 0, 'sheet', 0x3a3d3c);
  m.box(x, y + 47.7, z, [0.9, 0.12, 0.12], Math.atan2(-out[0], out[1]), 'sheet', 0x3a3d3c);
}
