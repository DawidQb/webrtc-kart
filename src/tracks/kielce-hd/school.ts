import type { Building } from '../real-town/map';
import { beam } from '../real-town/masonry';
import { contains, type P2 } from '../real-town/roof';
import type { Town } from '../real-town/spec';
import type { RealTerrain } from '../real-town/terrain';
import type { Track } from '../track';
import { middle } from './flats';
import { moved } from './lap';
import type { HdMasonry } from './masonry';
import { CODE } from './materials';
import { hash, pierced, Wall, type Opening, type Put, type Rect } from './relief';

/**
 * The schools in the bend of ulica Orzeszkowej: number 39 with its gym, and the college beside it
 * (Wszechnica Świętokrzyska) with its fence of brick piers and wrought iron. After photographs on
 * inwestycje.kielce.pl of 2006 and 2009, laid over the map's outlines; so are the yellow railings
 * round the bend.
 */

/** Points inside the map's outlines of them. */
const SCHOOL: P2 = [1650, -1790];
const COLLEGE: P2 = [1645, -1710];
const HUT: P2 = [1531, -1850];

const points = (ring: Float32Array): P2[] =>
  Array.from({ length: ring.length / 2 }, (_, i): P2 => [ring[i * 2], ring[i * 2 + 1]]);
const has = (b: Building, p: P2) => b.dist < 130 && contains(points(b.ring), p);

/** The college's new building is built here, from the ground up. */
export const isCollege = (b: Building): boolean => has(b, COLLEGE);

/** Number 39 is one outline on the map: wing, passage and gym stand on their own. */
export function schoolParts(b: Building): Building[] | null {
  if (has(b, HUT)) return [{ ...b, tone: 2, roof: 'gable' }];
  if (!has(b, SCHOOL)) return null;
  const p = points(b.ring);
  const part = (floors: number, ...at: number[]): Building => ({
    ...b,
    floors,
    ring: Float32Array.from(at.flatMap((i) => p[i])),
  });
  return [part(4, 14, 15, 0, 1, 2, 3, 4, 5, 6, 13), part(2, 12, 13, 6, 7, 8)];
}

const [OLD, WHITE, OCHRE, GREY] = [0xe6dfc0, 0xf2f1ee, 0xd2a86a, 0x8b8a84];
export const schoolFacades: NonNullable<Town['facades']> = [
  { at: SCHOOL, hex: OLD },
  { at: [1625, -1772], hex: OLD },
  // The college's older building, painted white.
  { at: [1602, -1727], hex: WHITE },
  { at: HUT, hex: 0xcfe2cd },
  // Where the estate's heat comes in.
  { at: [1459, -1831], hex: 0xeeb068 },
];

/** Both the detailed and the plain version of something. */
type Puts = { near: Put; far: Put };

const paint = { code: CODE.paint };
/** A pane that mirrors the street, without any frame. */
const pane = (w: Wall, r: Rect, out: number, hex = 0x2b3338) =>
  w.panel(r, out, CODE.glazing, hex, 0.9, [0.03, 0.6, 0.22, 0.1]);

/** Coloured glass, which mirrors less. */
const tinted = (w: Wall, r: Rect, out: number, hex: number) =>
  w.panel(r, out, CODE.tinted, hex, 0.95, [0.3, 0.7, 0.6, 0.3]);

/** Rows of white windows set into a wall: `cols` panes wide, with a transom. */
function storeys(
  { near, far }: Puts,
  [a, b]: [P2, P2],
  y: number,
  h: number,
  o: { code: number; hex: number; rows: [y0: number, y1: number][]; at: [u: number, w: number][] },
): Wall {
  for (const put of [near, far]) {
    const w = new Wall(put, [a[0], y, a[1]], b, h, o.hex);
    const edges = [0, ...o.rows.slice(1).map(([y0], i) => (o.rows[i][1] + y0) / 2), h];
    o.rows.forEach(([y0, y1], i) => {
      const holes = o.at.map(([u, wide]): Opening => ({
        u,
        w: wide,
        y0,
        y1,
        deep: 0.16,
        window: 'blind',
      }));
      if (put === far) {
        w.panel([0, edges[i], w.length, edges[i + 1]], 0, o.code);
        for (const { u, w: wide } of holes)
          w.panel(
            [u - wide / 2, y0, u + wide / 2, y1],
            0.03,
            CODE.flatsSun,
            o.hex,
            0.8,
            [2.254, 0.8, 2.746, 0.307],
          );
        return;
      }
      pierced(w, edges[i], edges[i + 1], holes, o.code);
      for (const { u, w: wide } of holes) {
        const [l, r] = [u - wide / 2, u + wide / 2];
        const luck = hash(u * 3, y0, y);
        if (luck > 0.35) pane(w, [l, y0, r, y1], -0.15);
        const bar = (r4: Rect) => w.block(r4, -0.1, WHITE, { ...paint, back: -0.15, ends: true });
        const cols = Math.max(1, Math.round(wide / 0.75));
        for (let k = 0; k <= cols; k++) {
          const at = l + 0.04 + ((wide - 0.08) * k) / cols;
          bar([at - 0.045, y0, at + 0.045, y1]);
        }
        const mid = y0 + (y1 - y0) * 0.62;
        for (const v of [y0 + 0.04, mid, y1 - 0.04]) bar([l, v - 0.045, r, v + 0.045]);
        w.block([l - 0.05, y0 - 0.05, r + 0.05, y0], 0.06, 0xe4e4e0, paint);
      }
    });
  }
  return new Wall(near, [a[0], y, a[1]], b, h, o.hex);
}

export function buildSchools(m: HdMasonry, t: Track, terrain: RealTerrain): void {
  gym(m, terrain);
  college(m, terrain);
  fence(m, t, terrain);
  yellowRailings(m, t);
}

/** The gym: nine metres high, its long sides glazed between brick piers. */
const GYM: [P2, P2, P2, P2] = [
  [1583, -1820],
  [1583, -1777],
  [1612, -1777],
  [1612, -1820],
];
function gym(m: HdMasonry, terrain: RealTerrain): void {
  const h = GYM.map((p) => terrain.heightAt(...p));
  const y = Math.max((Math.min(...h) + Math.max(...h)) / 2, Math.max(...h) - 1.1);
  const HIGH = 9;
  const [mx, mz] = middle(GYM.flat());
  m.goto(mx, mz);
  GYM.forEach((a, i) => {
    const b = GYM[(i + 1) % 4];
    const { near, far } = m.standing((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
    const long = i % 2 === 0;
    for (const put of [near, far]) {
      const w = new Wall(put, [a[0], y - 1.2, a[1]], b, HIGH + 1.2, long ? OLD : GREY);
      const l = w.length;
      w.panel([0, 0, l, w.height], 0, CODE.render, w.hex, 0.9);
      w.block([-0.1, w.height - 0.25, l + 0.1, w.height], 0.14, 0x6f6a63, paint);
      if (!long) continue;
      const bays = 14;
      const [y0, y1] = [3.4, 8.2];
      for (let k = 0; k < bays; k++) {
        const [u0, u1] = [(l * k) / bays, (l * (k + 1)) / bays];
        w.block([u0 - 0.2, y0, u0 + 0.2, y1], 0.06, 0xa0674c, { code: CODE.material('brick') });
        pane(w, [u0 + 0.2, y0, u1 - 0.2, y1], 0.02, 0x23282c);
        if (put === far) continue;
        // White bars: four rows, whose uprights are not above each other.
        const bar = (r: Rect) => w.block(r, 0.07, 0xe9e8e2, paint);
        for (let v = 0; v <= 4; v++) {
          const at = y0 + ((y1 - y0) * v) / 4;
          bar([u0 + 0.2, at - 0.05, u1 - 0.2, at + 0.05]);
          if (v === 4) continue;
          const u = u0 + (u1 - u0) * (v % 2 ? 0.38 : 0.6);
          bar([u - 0.04, at, u + 0.04, at + (y1 - y0) / 4]);
        }
        for (const u of [u0 + 0.22, u1 - 0.22]) bar([u - 0.04, y0, u + 0.04, y1]);
      }
      w.block([0, y0 - 0.12, l, y0], 0.12, 0xc9c3ab, paint);
    }
  });
  const top = y + HIGH;
  m.face(
    GYM.map(([x, z]) => [x, top - 0.05, z]),
    [
      [0, 0],
      [0, 10],
      [7, 10],
      [7, 0],
    ],
    'bitumen',
    0x8a8884,
  );
  // Fans on its roof, along the eaves.
  for (let k = 0; k < 9; k++)
    m.box(1585, top, -1818 + k * 4.8, [0.8, 0.75, 0.8], 0, 'sheet', 0x9a9a95);
  m.busy.push([mx, mz, 14]);
}

/** The college's new building: white slabs round a recess of ochre brick with a tall portico. */
const FOOT = { x0: 1625, x1: 1665.5, z0: -1716.6, z1: -1702 };
const ROOF = 16.6;
const ROWS: [number, number][] = [
  [0.2, 1.05],
  [2.2, 4.4],
  [5.6, 7.8],
  [9.1, 11.3],
  [12.6, 14.8],
];
function college(m: HdMasonry, terrain: RealTerrain): void {
  const { x0, x1, z0, z1 } = FOOT;
  const [mx, mz] = [(x0 + x1) / 2, (z0 + z1) / 2];
  const y =
    [
      [x0, z0],
      [x1, z0],
      [x0, z1],
      [x1, z1],
    ].reduce((s, [x, z]) => s + terrain.heightAt(x, z), 0) / 4;
  m.goto(mx, mz);
  const brick = CODE.material('brick');
  const at = (a: P2, b: P2) => m.standing((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
  const twice = (puts: Puts, a: P2, b: P2, make: (w: Wall, near: boolean) => void) => {
    for (const put of [puts.near, puts.far])
      make(new Wall(put, [a[0], y, a[1]], b, ROOF, WHITE), put === puts.near);
  };

  // The front, which looks south to the street, from its left end.
  const [L, M, R] = [x0 + 5, x1 - 6.5, x1];
  const BACK = z1 - 1.5;
  const front: [P2, P2] = [
    [L, BACK],
    [M, BACK],
  ];
  storeys(at(...front), front, y, ROOF, {
    code: brick,
    hex: OCHRE,
    rows: ROWS,
    at: [
      [1.4, 1.3],
      [5.2, 2.1],
      [8, 2.1],
      [10.9, 2.1],
      [15.6, 2.2],
      [18.6, 2.2],
      [21.6, 2.2],
      [25, 2.2],
      [27.6, 1.5],
    ],
  });
  for (const [a, b] of [
    [
      [x0, z1],
      [L, z1],
    ],
    [
      [M, z1],
      [R, z1],
    ],
  ] as [P2, P2][])
    twice(at(a, b), a, b, (w, near) => {
      w.panel([0, -1, w.length, ROOF], 0, CODE.render, WHITE);
      if (!near) return;
      if (a[0] === M) spruce(w, w.length / 2);
      else w.block([w.length / 2 - 0.35, 3.6, w.length / 2 + 0.35, 6.4], 0.08, 0x3b3a38, paint);
    });
  twice(at([L, z1], [M, z1]), [L, z1], [M, z1], (w, near) => {
    const l = w.length;
    // The frame closes over the recess.
    w.block([0, ROOF - 1.9, l, ROOF], 0, WHITE, { back: -1.5, code: CODE.render, ends: false });
    for (const u of [0, l]) {
      const s = [w.at(u, -1, -1.5), w.at(u, -1, 0), w.at(u, ROOF, 0), w.at(u, ROOF, -1.5)];
      w.put(u ? s.reverse() : s, SQUARE, CODE.render, WHITE, 0.8);
    }
    // The portico: four white posts, green glass between them, balconies above.
    const posts = [0, 1, 2, 3].map((k) => 14 + k * 3.05);
    const [p0, p3] = [posts[0], posts[3]];
    for (const u of posts)
      w.block([u - 0.22, -1, u + 0.22, ROOF - 1.9], 0.5, WHITE, { back: 0.05, code: CODE.render });
    for (let k = 0; k < 3; k++) {
      const [u0, u1] = [posts[k] + 0.22, posts[k + 1] - 0.22];
      tinted(w, [u0, 0, u1, 8.6], 0.12, 0x2f9a68);
      w.block([u0, 8.6, u1, 9.5], 0.3, 0x2a6b55, paint);
      if (!near) continue;
      for (const v of [0.05, 2.1, 4.25, 6.4, 8.5])
        w.block([u0, v - 0.05, u1, v + 0.05], 0.17, 0x17382d, paint);
      w.block([(u0 + u1) / 2 - 0.04, 0, (u0 + u1) / 2 + 0.04, 8.6], 0.17, 0x17382d, paint);
    }
    for (const u of [p0 - 1, p3 + 1])
      tinted(
        w,
        [Math.min(u, u < p0 ? p0 : p3), 0, Math.max(u, u < p0 ? p0 : p3), 8.6],
        -0.6,
        0x2f9a68,
      );
    for (const v of [4.5, 8.65]) w.block([p0 - 1, v, p3 + 1, v + 0.16], 0.95, 0xc9cdcc, paint);
    // The balcony goes on to the slab on the right.
    w.block([p0 - 0.4, 11.75, l, 12.05], 0.25, WHITE, { back: -1.5, code: CODE.render });
    if (near)
      for (const v of [12.3, 12.55, 12.8, 13.05])
        w.block([p0, v - 0.02, l, v + 0.02], 0.2, 0xb5babb, { back: 0.16, code: CODE.paint });
  });

  // The eastern end: white with a bay of dark and green glass, then the stairs' tower in brick.
  const tower = z0 + 5;
  const end: [P2, P2] = [
    [x1, z1],
    [x1, tower],
  ];
  storeys(at(...end), end, y, ROOF, {
    code: CODE.render,
    hex: WHITE,
    rows: ROWS,
    at: [
      [2.3, 2.1],
      [5.2, 2.1],
      [8.1, 2.1],
    ],
  });
  twice(at(...end), ...end, (w, near) => {
    const [a, b, y0, y1] = [0.9, w.length, 4.75, 9.05];
    w.block([a, y0, b, y1], 1.1, 0x1b2a29, paint);
    tinted(w, [a + 0.05, y0 + 0.2, b - 0.05, y1 - 1.05], 1.13, 0x2d9c78);
    if (!near) return;
    for (let k = 0; k <= 8; k++) {
      const u = a + ((b - a) * k) / 8;
      w.block([u - 0.035, y0, u + 0.035, y1], 1.17, 0x14201f, paint);
    }
    for (const v of [y0 + 0.2, y0 + 1.1, y0 + 2.35, y0 + 3.25])
      w.block([a, v - 0.035, b, v + 0.035], 1.17, 0x14201f, paint);
  });
  const x2 = x1 + 1;
  const stairs: [P2, P2][] = [
    [
      [x1, tower],
      [x2, tower],
    ],
    [
      [x2, tower],
      [x2, z0 - 0.4],
    ],
    [
      [x2, z0 - 0.4],
      [x1 - 5, z0 - 0.4],
    ],
  ];
  stairs.forEach(([a, b], i) =>
    twice(at(a, b), a, b, (w, near) => {
      w.panel([0, -1, w.length, ROOF + 0.4], 0, brick, OCHRE);
      if (i !== 1) return;
      const u = w.length * 0.62;
      w.block([u - 0.5, 0.9, u + 0.5, ROOF - 1.2], 0.05, WHITE, paint);
      const n = 7;
      for (let k = 0; k < n; k++) {
        const v = 1 + ((ROOF - 2.3) * k) / n;
        pane(w, [u - 0.42, v, u + 0.42, v + 1.75], 0.07, near ? 0x33444c : 0x2b3338);
      }
    }),
  );
  // The back, and the western end.
  const back: [P2, P2] = [
    [x1 - 5, z0],
    [x0, z0],
  ];
  storeys(at(...back), back, y, ROOF, {
    code: CODE.render,
    hex: WHITE,
    rows: ROWS,
    at: Array.from({ length: 12 }, (_, k): [number, number] => [1.7 + k * 2.9, 2]),
  });
  twice(at([x0, z0], [x0, z1]), [x0, z0], [x0, z1], (w) =>
    w.panel([0, -1, w.length, ROOF], 0, CODE.render, WHITE),
  );
  // The roof, its edge, and the glass canopy that stands on it.
  const flat = (h: number, r: [number, number, number, number], hex: number) =>
    m.face(
      [
        [r[0], y + h, r[1]],
        [r[0], y + h, r[3]],
        [r[2], y + h, r[3]],
        [r[2], y + h, r[1]],
      ],
      [
        [0, 0],
        [0, 3],
        [8, 3],
        [8, 0],
      ],
      'bitumen',
      hex,
    );
  flat(ROOF - 0.02, [x0, z0, x1, z1], 0x8d8c88);
  flat(ROOF + 0.4, [x1 - 5, z0 - 0.4, x2, tower], 0x8d8c88);
  m.lacquer = true;
  const c = { x: x0 + 23, z: z1 - 3.4 };
  for (const dx of [-5, 0, 5])
    for (const dz of [-1.8, 1.8])
      m.box(c.x + dx, y + ROOF, c.z + dz, [0.12, 2, 0.12], 0, 'plaster', WHITE);
  for (let k = 0; k < 5; k++) {
    const px = c.x - 6.4 + k * 3.2;
    const [h0, h1] = [y + ROOF + 1.5, y + ROOF + 2.9];
    m.here()(
      [
        [px - 1.5, h0, c.z + 3.2],
        [px + 1.5, h0, c.z + 3.2],
        [px + 1.5, h1, c.z - 3.2],
        [px - 1.5, h1, c.z - 3.2],
      ],
      SQUARE,
      CODE.paint,
      0x6fb7ae,
    );
    beam(m, [px, h0 - 0.06, c.z + 3.2], [px, h1 - 0.06, c.z - 3.2], [0.1, 0.1], 'plaster', WHITE);
  }
  m.lacquer = false;
  m.busy.push([mx - 12, mz, 11], [mx, mz, 11], [mx + 12, mz, 11]);
}

const SQUARE = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
];

/** A spruce in low relief, as high as two storeys. */
function spruce(w: Wall, u: number): void {
  const hex = 0x9b9484;
  const [y0, y1] = [3.2, 9.2];
  w.block([u - 0.08, y0, u + 0.08, y1], 0.06, hex, { code: CODE.material('worn') });
  const TIERS = 9;
  for (let k = 0; k < TIERS; k++) {
    const f = k / TIERS;
    const at = y0 + 0.6 + (y1 - y0 - 0.6) * f;
    const half = 1.15 * (1 - f) + 0.12;
    w.put(
      [w.at(u - half, at, 0.05), w.at(u + half, at, 0.05), w.at(u, at + 1.15, 0.08)],
      SQUARE.slice(0, 3),
      CODE.material('worn'),
      k % 2 ? hex : 0x857f70,
    );
  }
  w.block([u - 0.75, y0 - 0.15, u + 0.75, y0 + 0.12], 0.06, 0x857f70, {
    code: CODE.material('worn'),
  });
}

/** Round the college's lawn: brick piers, and between them iron bars under a swinging rail. */
function fence(m: HdMasonry, t: Track, terrain: RealTerrain): void {
  const line: P2[] = [];
  for (let f = 0.6335; f <= 0.6428; f += 0.0004) {
    const p = t.pointAt(moved(f) * t.length, t.wallOffset + 4.4);
    line.push([p.x, p.z]);
  }
  line.push([1675.5, -1690], [1675.5, -1722]);
  const PITCH = 3.3;
  // Piers at even distances along the line.
  const piers: P2[] = [];
  let left = 0;
  for (let i = 0; i + 1 < line.length; i++) {
    const [a, b] = [line[i], line[i + 1]];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let d = left;
    for (; d < l; d += PITCH)
      piers.push([a[0] + ((b[0] - a[0]) * d) / l, a[1] + ((b[1] - a[1]) * d) / l]);
    left = d - l;
  }
  const red = 0xa8563f;
  piers.forEach((p, i) => {
    const y = terrain.heightAt(...p);
    const { near, far } = m.standing(...p);
    const q = piers[i + 1];
    m.busy.push([p[0], p[1], 0.7]);
    for (const put of [near, far]) {
      const dir = q ?? [p[0] * 2 - piers[i - 1][0], p[1] * 2 - piers[i - 1][1]];
      const l = Math.hypot(dir[0] - p[0], dir[1] - p[1]);
      const [ex, ez] = [(dir[0] - p[0]) / l, (dir[1] - p[1]) / l];
      const w = new Wall(
        put,
        [p[0] - ex * 0.26, y - 0.4, p[1] - ez * 0.26],
        [dir[0], dir[1]],
        2.6,
        red,
      );
      w.block([0, 0, 0.52, 2.45], 0.26, red, {
        back: -0.26,
        code: CODE.material('brick'),
        bottom: false,
      });
      w.panel([0, 0, 0.52, 2.45], -0.26, CODE.material('brick'), red);
      w.block([-0.05, 2.45, 0.57, 2.53], 0.31, 0x8c4433, { back: -0.31, code: CODE.paint });
      if (!q) continue;
      const drop = terrain.heightAt(...q) - y;
      const bar = (u: number, h: number, u2: number, h2: number, thick: number) => {
        const [a, b] = [w.at(u, h + (drop * u) / l, 0), w.at(u2, h2 + (drop * u2) / l, 0)];
        const up = Math.abs(u2 - u) < 1e-6;
        const [s, o] = up ? [w.at(u + thick, h, 0), w.at(u, h, 0)] : [a, a];
        const side = [s[0] - o[0], 0, s[2] - o[2]];
        const add = (c: number[], k: number) =>
          up ? [c[0] + side[0] * k, c[1], c[2] + side[2] * k] : [c[0], c[1] + thick * k, c[2]];
        put(
          [a, up ? add(a, 1) : b, up ? add(b, 1) : add(b, 1), up ? b : add(a, 1)],
          SQUARE,
          CODE.paint,
          0x23272a,
        );
      };
      w.block([0.52, 0, l + 0.26, 0.62], 0.13, red, {
        back: -0.13,
        code: CODE.material('brick'),
        ends: false,
      });
      const [u0, u1] = [0.52, l];
      // The upper rail swings up towards the middle, the lower one down.
      const swing = (u: number) => 0.2 * Math.sin((Math.PI * (u - u0)) / (u1 - u0)) ** 2;
      const n = put === near ? 20 : 4;
      for (let k = 0; k < n; k++) {
        const [a, b] = [u0 + ((u1 - u0) * k) / n, u0 + ((u1 - u0) * (k + 1)) / n];
        bar(a, 2.02 + swing(a), b, 2.02 + swing(b), 0.05);
        bar(a, 0.98 - swing(a), b, 0.98 - swing(b), 0.05);
        if (put === near) bar((a + b) / 2, 0.7, (a + b) / 2, 2.22 + swing(a), 0.022);
      }
    }
  });
}

/** Where yellow railings go round the bend, in fractions of the lap. */
export const BEND: [from: number, to: number] = [moved(0.6062), moved(0.6222)];

function yellowRailings(m: HdMasonry, t: Track): void {
  const hex = 0xe8b80c;
  const PITCH = 1.7;
  const [s0, s1] = BEND.map((f) => f * t.length);
  m.lacquer = true;
  for (const side of [1, -1])
    for (let s = s0; s < s1; s += PITCH) {
      const [p, q] = [s, Math.min(s + PITCH, s1)].map((d) => t.pointAt(d, side * t.wallOffset));
      m.goto(p.x, p.z, true);
      const at = (f: number, h: number) => [
        p.x + (q.x - p.x) * f,
        p.y + (q.y - p.y) * f + h,
        p.z + (q.z - p.z) * f,
      ];
      const bar = (a: number[], b: number[]) => beam(m, a, b, [0.055, 0.055], 'plaster', hex);
      bar(at(0, -0.1), at(0, 1.1));
      // Two rails, whose ends bend down into the posts.
      for (const h of [1.07, 0.62]) {
        bar(at(0.09, h), at(0.91, h));
        bar(at(0, h - 0.15), at(0.09, h));
        bar(at(0.91, h), at(1, h - 0.15));
      }
    }
  m.lacquer = false;
}
