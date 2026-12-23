import { beam, type LayerName, type Masonry } from '../real-town/masonry';
import {
  deck,
  facing,
  freeGround,
  gable,
  hip,
  plan,
  revolve,
  standKit,
  walls,
} from '../real-town/place';
import type { Lettering } from '../real-town/spec';
import { bench, parasol } from '../real-town/street';
import type { RealTerrain } from '../real-town/terrain';
import { bus, van } from '../real-town/vehicles';
import type { Kit } from '../kit';
import type { Track } from '../track';
import { mulberry32 } from '../../util/rng';
import { MAP, PLACES } from './data';
import { bethlehem, dancers, genezareth, mosque, reuterFountain, TONES } from './monuments';

type P2 = [x: number, z: number];

/** Out of the department store's long front, towards the square; and along that front. */
const SQUARE: P2 = [0.893, 0.45];
const ALONG: P2 = [0.45, -0.893];
/** Out of its short front, over the street Hasenheide. */
const HEATH: P2 = [-0.43, 0.903];
/** The middle of the rounded corner of the Neukölln Arcaden, and where it looks. */
const NOSE: P2 = [590, 537.5];
const NOSE_FACE: P2 = [0.86, 0.51];
/** The town hall's tower. */
const TOWER: P2 = [711.5, 603];
/** The town hall stands along these: from Karl-Marx-Straße inwards, and along that street. */
const INWARDS: P2 = [0.768, -0.641];
const STREET: P2 = [0.641, 0.768];

const letters = (
  text: string,
  [x, z]: P2,
  up: number,
  face: P2,
  [w, h]: [number, number],
  fg: string,
  ground: P2,
  bend?: number,
): Lettering => ({ text, x, z, up, face, w, h, fg, ground, bend });

/** The names on the buildings. */
export const LETTERS: Lettering[] = [
  letters('KARSTADT', [-34.2, 10.9], 23.4, SQUARE, [9.5, 1.5], '#1d2226', [-20, -8]),
  letters('KARSTADT', [-39.6, 13.2], 23.4, HEATH, [9.5, 1.5], '#1d2226', [-20, -8]),
  letters('KARSTADT', [-28.3, -0.2], 5.45, SQUARE, [8, 1.05], '#ffffff', [-20, -8]),
  letters('KARSTADT', [9.8, -75.6], 5.45, SQUARE, [8, 1.05], '#ffffff', [-20, -8]),
  letters('KARSTADT', [-49, 11.3], 5.45, HEATH, [8, 1.05], '#ffffff', [-20, -8]),
  letters('KARSTADT', [-72.2, 0.4], 33.2, HEATH, [15, 2.4], '#2d5f8f', [-20, -8]),
  ...[20.2, 6.6].map((up, i) =>
    letters(
      'NEUKÖLLN ARCADEN',
      [NOSE[0] + NOSE_FACE[0] * (i ? 21.05 : 17.85), NOSE[1] + NOSE_FACE[1] * (i ? 21.05 : 17.85)],
      up,
      NOSE_FACE,
      i ? [15, 1.7] : [19, 2.6],
      '#ffffff',
      [600, 555],
      i ? 21.05 : 17.85,
    ),
  ),
  letters('BARBER SHOP', [313.9, 19.95], 3.1, [-0.5, 0.866], [4.6, 0.62], '#e9d9a6', [312, 24]),
  letters('حلويات · SÜSSES', [326.6, 27.3], 3.1, [-0.5, 0.866], [5.4, 0.7], '#17191b', [320, 28]),
  letters(
    'RATHAUS NEUKÖLLN',
    [698.4, 607.4],
    6.6,
    [-0.745, 0.667],
    [9, 0.8],
    '#3a3630',
    [695, 612],
  ),
  letters(
    'FLUGHAFEN TEMPELHOF',
    [-1968, 402],
    17.6,
    [-0.4, 0.92],
    [46, 3],
    '#5b5142',
    [-1960, 420],
  ),
];

/** Which surface a landmark's colour is made of. */
function surfaceOf(hex: number): LayerName {
  if (hex === TONES.brick || hex === TONES.brickDark) return 'brick';
  if (hex === TONES.roof || hex === 0xb35a3c) return 'tiles';
  if (hex === TONES.sett) return 'concrete';
  if (hex === 0x59666d) return 'glazing';
  if (hex === TONES.dark || hex === TONES.copper || hex === TONES.lead) return 'sheet';
  return 'plaster';
}

/** True where no building of the map stands within r of (x, z). */
const clear = freeGround(MAP);

export function buildLandmarks(m: Masonry, t: Track, terrain: RealTerrain): void {
  const stand = (build: (k: Kit) => void, at: P2, face: P2, sink = 0.2) =>
    standKit(m, terrain, build, surfaceOf, at, facing(...face), [1, 1, 1], sink);

  departmentStore(m, terrain);
  hermannplatz(m, terrain);
  stand(dancers, [14, -32], [0.45, -0.893]);
  crossing(m, t, terrain);
  stand(reuterFountain, [358, -275], [-0.5, 0.87]);
  townHall(m, terrain);
  courtTurret(m, terrain);
  arcaden(m, terrain);
  postOffice(m, terrain);
  brewery(m, terrain);
  stand(genezareth, [-164, 1079], [0.98, -0.2], 0.4);
  stand(bethlehem, [1569, 1406.5], [-1, -0.03]);
  stand(mosque, [-1009.5, 594], [-0.7, -0.714], 0.4);
  airfield(m, t, terrain);
  smithy(m, terrain);
  trafficLights(m, t);
  // Sonnenallee's other carriageway, beyond the green: the articulated M41.
  for (const f of [0.096, 0.151, 0.2125]) {
    const p = t.pointAt(f * t.length, 17);
    m.goto(p.x, p.z, true);
    if (clear(p.x, p.z, 6)) bus(m, [p.x, p.y, p.z], -p.yaw - Math.PI / 2, 1);
  }
}

/** The ground beside an outline: its mean height, and the lowest point. */
function level(terrain: RealTerrain, ring: P2[]): [mean: number, low: number] {
  const h = ring.map(([x, z]) => terrain.heightAt(x, z));
  return [h.reduce((s, v) => s + v, 0) / h.length, Math.min(...h) - 1];
}

const along = ([x, z]: P2, [dx, dz]: P2, d: number): P2 => [x + dx * d, z + dz * d];
const turnOf = ([dx, dz]: P2) => Math.atan2(dz, dx);

/**
 * Karstadt on Hermannplatz: pinkish stone with rows of square windows over a green glass
 * band, a glass front in the middle – and at the west end the last piece of the house of
 * 1929, which was the most modern department store in Europe.
 */
function departmentStore(m: Masonry, terrain: RealTerrain): void {
  const ring = MAP.outline('Galeria');
  const y = terrain.heightAt(-18, -30);
  const [, low] = level(terrain, ring);
  const stone = 0xcdb9a8;
  m.goto(-30, -60);
  walls(m, ring, [low, y + 0.4], 'concrete', 0x5d5a56, [4, 4]);
  walls(m, ring, [y + 0.4, y + 5.2], 'glazing', 0x31373b, [6, 4.8]);
  walls(m, ring, [y + 5.2, y + 6.5], 'sheet', 0x2f3a3a, [4, 4], { lean: 0 });
  walls(m, ring, [y + 6.5, y + 10], 'plaster', stone, [4, 4]);
  walls(m, ring, [y + 10, y + 20.8], 'public', stone, [8.4, 7.2], { fit: true });
  walls(m, ring, [y + 20.8, y + 21.9], 'plaster', 0xdccdbd, [4, 4]);
  deck(m, ring, y + 21.3, 'bitumen', 0x9b968c);
  const S: P2 = [-38.1, 15.3];
  const long = turnOf(ALONG);
  const short = turnOf([-0.903, -0.43]);
  // The green glass band that stands out over the pavement on both street fronts.
  const band = along(along(S, ALONG, 70), SQUARE, 0.5);
  m.box(band[0], y + 6.4, band[1], [141, 3.7, 1.7], long, 'curtain', 0xa9d2c4, 7.4);
  m.box(band[0], y + 6.1, band[1], [141.4, 0.35, 2.3], long, 'plaster', 0xe8e4da);
  m.box(band[0], y + 10.1, band[1], [141.4, 0.3, 2], long, 'plaster', 0xe8e4da);
  const side = along(along(S, [-0.903, -0.43], 14.5), HEATH, 0.5);
  m.box(side[0], y + 6.4, side[1], [30, 3.7, 1.7], short, 'curtain', 0xa9d2c4, 7.4);
  m.box(side[0], y + 6.1, side[1], [30.4, 0.35, 2.3], short, 'plaster', 0xe8e4da);
  // The glass wall in the middle of the long front.
  const glass = along(along(S, ALONG, 84), SQUARE, -1);
  m.box(glass[0], y + 10.4, glass[1], [44, 13, 3.4], long, 'curtain', 0xb4d0e0, 6.6);
  // The storey set back on the roof, with the name on both sides of the corner.
  const top = along(along(S, ALONG, 13), SQUARE, -13);
  walls(m, plan(top, 25, 25, long), [y + 21, y + 24.8], 'plaster', 0xb7a898, [4, 4]);
  deck(m, plan(top, 25, 25, long), y + 24.8, 'bitumen', 0x8b877e);
  m.box(top[0], y + 24.8, top[1], [0.25, 11, 0.25], 0, 'sheet', 0xe6e8e9);

  // 1929: shell limestone ribs, and glass in tall strips between them.
  const lime = 0xb7a88f;
  const old = along(along(S, [-0.903, -0.43], 41), HEATH, -10.6);
  m.goto(old[0], old[1]);
  walls(m, plan(old, 23.4, 22.4, short), [low, y + 32], 'plaster', lime, [4, 4]);
  deck(m, plan(old, 23.4, 22.4, short), y + 31.4, 'bitumen', 0x8b877e);
  const u: P2 = [Math.cos(short), Math.sin(short)];
  const front = along(old, HEATH, 11.3);
  for (let i = 0; i < 4; i++) {
    const c = along(front, u, (i - 1.5) * 4.5);
    m.box(c[0], y + 6, c[1], [2.9, 23, 0.3], short, 'curtain', 0xc3cfd3, 3.4);
  }
  for (let i = 0; i <= 12; i++) {
    const c = along(front, u, (i - 6) * 1.86);
    m.box(c[0], y + 1, c[1], [i % 3 ? 0.32 : 0.9, 31.6, 0.9], short, 'plaster', 0xc2b49b);
  }
  m.box(front[0], y + 0.3, front[1], [13, 4.6, 0.5], short, 'glazing', 0x31373b, 5);
  for (const s of [-8, 8]) {
    const c = along(old, u, s);
    m.box(c[0], y + 32, c[1], [0.2, 7, 0.2], 0, 'sheet', 0xe6e8e9);
  }
}

/** The square: market stalls, pavilions, white benches, flower beds, buses, the underground. */
function hermannplatz(m: Masonry, terrain: RealTerrain): void {
  const h = (x: number, z: number) => terrain.heightAt(x, z);
  const long = turnOf(ALONG);
  // Along the middle of the square, `u` from the south end, `v` towards the store.
  const at = (u: number, v: number): P2 => [
    -6 + ALONG[0] * u - SQUARE[0] * v,
    12 + ALONG[1] * u - SQUARE[1] * v,
  ];
  m.goto(20, -50, true);
  const cloth = [0xc23b34, 0xf1ede0, 0x3a7a4f, 0xf2c515, 0x2f5f94, 0xd9722e];
  for (let i = 0; i < 9; i++) {
    const [x, z] = at(57 + i * 5.3, i % 2 ? 2.2 : 7.2);
    if (!clear(x, z, 2.4)) continue;
    stall(m, x, h(x, z), z, long, cloth[i % cloth.length], i);
  }
  for (const [u, v] of [
    [32, 5],
    [37, 6.5],
    [31, 9],
    [48, 5.5],
    [43, 6],
  ]) {
    const [x, z] = at(u, v);
    parasol(m, x, h(x, z), z, u % 2 ? 0xc23b34 : 0xf6f1e4);
  }
  for (const [u, v] of [
    [24, 1],
    [30, 1],
    [36, 1.5],
    [54, 1],
    [62, 9.5],
    [22, 9],
  ]) {
    const [x, z] = at(u, v);
    bench(m, x, h(x, z), z, long);
  }
  // Raised flower beds.
  for (const [u, v] of [
    [18, 3],
    [60, 10],
    [108, 3],
  ])
    bed(m, terrain, at(u, v), long, [4.6, 2.6]);
  // The dark hipped roofs of the pavilions at both ends.
  for (const [p, w, d, y, a] of [
    [[-14, 19.5], 12, 9, 3.6, long],
    [[38.5, -93], 11, 8, 3.2, long],
  ] as [P2, number, number, number, number][]) {
    const g = h(...p);
    walls(m, plan(p, w - 3, d - 3, a), [g - 0.5, g + y], 'glazing', 0x31373b, [4, y + 0.5]);
    hip(m, p, w - 1, d - 1, a, g + y, 2, 0x454b50, 0.6);
    m.box(p[0], g + y + 1.3, p[1], [3, 1, 2.2], a, 'sheet', 0x3d4347);
    for (const [i, j] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      const c = plan(p, (w - 1.2) * i, (d - 1.2) * j, a)[2];
      m.box(c[0], g - 0.3, c[1], [0.16, y + 0.4, 0.16], a, 'sheet', 0x2f3437);
    }
  }
  // Ways down to the underground (U7 and U8).
  for (const [u, v] of [
    [12, 2.2],
    [100, 2.2],
  ]) {
    const [x, z] = at(u, v);
    const g = h(x, z);
    for (const s of [-1.25, 1.25]) {
      const c = along([x, z], SQUARE, s);
      m.box(c[0], g, c[1], [6, 1, 0.14], long, 'sheet', 0x2f4a43);
    }
    m.box(x, g + 0.02, z, [5.8, 0.04, 2.3], long, 'bitumen', 0x1f2123);
  }
  // The double-deckers wait on the store's side.
  m.goto(8, -58, true);
  for (const z of [-66, -14]) {
    const x = 37 - (z + 112.5) * (68 / 135.5) - 1.5;
    bus(m, [x, h(x, z), z], Math.atan2(135.5, -68), z < -30 ? 2 : 1);
  }
}

/** A market stall under a striped or plain canopy, with crates of fruit and vegetables. */
function stall(
  m: Masonry,
  x: number,
  g: number,
  z: number,
  a: number,
  hex: number,
  seed: number,
): void {
  const at = (u: number, v: number): P2 => [
    x + u * Math.cos(a) - v * Math.sin(a),
    z + u * Math.sin(a) + v * Math.cos(a),
  ];
  for (const [u, v] of [
    [-1.9, -1.2],
    [1.9, -1.2],
    [1.9, 1.2],
    [-1.9, 1.2],
  ]) {
    const p = at(u, v);
    m.box(p[0], g, p[1], [0.07, 2.4, 0.07], a, 'sheet', 0xb9bdc0);
  }
  gable(m, [x, z], 4.1, 2.7, a, g + 2.3, 0.75, hex, ['plaster', hex], 0.1);
  m.box(x, g, z, [3.7, 0.8, 1.7], a, 'wood', 0x3f6b4c);
  const fruit = [0xc8362c, 0xe58a24, 0x5f9a3c, 0xe8c93a, 0x7a3b6b, 0x9cb84c];
  for (let i = 0; i < 5; i++) {
    const p = at(-1.4 + i * 0.7, 0);
    m.box(p[0], g + 0.8, p[1], [0.6, 0.22, 1.4], a, 'bitumen', fruit[(i + seed) % 6], 1);
  }
}

/** A raised bed: a stone or timber rim, earth, and flowers. */
function bed(
  m: Masonry,
  terrain: RealTerrain,
  [x, z]: P2,
  a: number,
  [w, d]: [number, number],
  rim = 0xb4aea2,
  tall = 0.45,
): void {
  const g = terrain.heightAt(x, z);
  m.box(x, g - 0.3, z, [w, tall + 0.3, d], a, rim === 0xb4aea2 ? 'concrete' : 'wood', rim);
  const flowers = [0xd9536a, 0xf2c21f, 0x4f7d33, 0xf1ede0, 0x7b56b5, 0x5d8c3a];
  const n = Math.round(w / 0.6);
  for (let i = 0; i < n * 3; i++) {
    const [u, v] = [((i % n) + 0.5) / n - 0.5, (Math.floor(i / n) - 1) * 0.3];
    const [p, q] = [u * w * 0.92, v * d];
    m.box(
      x + p * Math.cos(a) - q * Math.sin(a),
      g + tall,
      z + p * Math.sin(a) + q * Math.cos(a),
      [0.5, 0.22 + ((i * 7) % 5) * 0.09, 0.5],
      a + i,
      'bitumen',
      flowers[(i * 5) % 6],
      1,
    );
  }
}

/**
 * The crossing of Sonnenallee and Reuterstraße as it was in October 2026: the pale blue
 * corner house with its stucco, its ground floor behind boards; the barber and the sweet shop
 * next door.
 */
function crossing(m: Masonry, t: Track, terrain: RealTerrain): void {
  const front: P2[] = [
    [321, -32],
    [308.1, -32.3],
    [307.3, 12.8],
    [309.2, 16.5],
    [323.3, 24.6],
    [329.5, 13.9],
    [319.8, 8.2],
  ];
  const [, low] = level(terrain, front);
  const y = terrain.heightAt(306, 15);
  const blue = 0xbccbe2;
  const cream = 0xe9e6dc;
  m.goto(315, 5);
  walls(m, front, [low, y + 4.1], 'plaster', 0xb8ada0, [4, 4]);
  walls(m, front, [y + 4.1, y + 7.9], 'rustic', cream, [8.4, 7.6], { fit: true });
  walls(m, front, [y + 7.9, y + 18.9], 'stucco', blue, [8.4, 7.33], { fit: true });
  walls(m, front, [y + 18.9, y + 22], 'rustic', cream, [8.4, 7.6], { fit: true });
  for (const [h, over] of [
    [7.7, 0.35],
    [18.8, 0.3],
    [22, 0.75],
  ])
    walls(m, front, [y + h, y + h + 0.4], 'plaster', 0xf1efe8, [4, 4], { lean: over });
  deck(m, front, y + 22.4, 'bitumen', 0x8b877e);

  // The boards, from the middle of the Reuterstraße front round the corner to the barber.
  const boards: P2[] = [
    [307.75, -19],
    [306.5, 13.1],
    [308.7, 17.2],
    [312.2, 19.2],
  ];
  const tags = [0x2b2b2b, 0x8a3b6b, 0x2f5f94, 0x2b2b2b];
  for (let i = 0; i + 1 < boards.length; i++) {
    const [p, q] = [boards[i], boards[i + 1]];
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const a = Math.atan2(q[1] - p[1], q[0] - p[0]);
    const n = Math.max(1, Math.round(l / 2.5));
    for (let k = 0; k < n; k++) {
      const f = (k + 0.5) / n;
      const c: P2 = [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f];
      const g = terrain.heightAt(...c);
      m.box(
        c[0],
        g - 0.2,
        c[1],
        [l / n - 0.03, 3, 0.09],
        a,
        'bitumen',
        k % 2 ? 0xc79a58 : 0xd0a463,
        2,
      );
      if ((k * 5 + i) % 3 === 0)
        for (let j = 0; j < 5; j++) {
          const e = along(c, [Math.cos(a), Math.sin(a)], (j - 2) * 0.36);
          m.box(
            e[0],
            g + 1.1 + ((j * 3 + k) % 4) * 0.12,
            e[1],
            [0.11, 0.75, 0.13],
            a,
            'plaster',
            tags[(k + i) % 4],
          );
        }
    }
  }
  // The barber: black front, striped poles. Next door: yellow from kerb to cornice.
  const wall = Math.atan2(24.6 - 16.5, 323.3 - 309.2);
  const shop = (c: P2, w: number, board: number, frame: number) => {
    const g = terrain.heightAt(...c);
    const o = along(c, [-0.5, 0.866], 0.12);
    m.box(o[0], g, o[1], [w, 3, 0.2], wall, 'glazing', 0x31373b, 3);
    m.box(o[0], g + 2.95, o[1], [w + 0.2, 0.95, 0.5], wall, 'plaster', board);
    for (const s of [-1, 1]) {
      const e = along(o, [Math.cos(wall), Math.sin(wall)], s * (w / 2 - 0.15));
      m.box(e[0], g, e[1], [0.34, 3, 0.36], wall, 'plaster', frame);
      if (board === 0x17191b)
        for (let i = 0; i < 6; i++)
          m.box(
            e[0],
            g + 0.5 + i * 0.4,
            e[1],
            [0.38, 0.2, 0.42],
            wall,
            'plaster',
            [0xc8202f, 0xffffff, 0x2f5f94][i % 3],
          );
    }
  };
  shop([314, 19.3], 5.4, 0x17191b, 0x17191b);
  shop([319.8, 22.6], 5, 0x6f2a2e, 0x3a2a24);
  shop([326.8, 26.6], 6.4, 0xf2c515, 0xf2c515);
  // An advertising column on the corner, and the tubular railing at the kerb.
  for (const p of [
    [305.6, -21],
    [292.5, 42],
  ] as P2[]) {
    if (!clear(...p, 1)) continue;
    const g = terrain.heightAt(...p);
    m.goto(...p, true);
    revolve(
      m,
      p,
      g,
      [
        [0.72, 0],
        [0.72, 3.1],
      ],
      14,
      'plaster',
      0xc9584e,
    );
    revolve(
      m,
      p,
      g,
      [
        [0.95, 3.1],
        [0.95, 3.4],
        [0.05, 3.9],
      ],
      14,
      'sheet',
      0x3d4347,
    );
  }
  const p = t.pointAt((PLACES.kreuzung - 0.0105) * t.length, -(t.wallOffset + 2.1));
  if (clear(p.x, p.z, 2.6)) van(m, [p.x, p.y, p.z], -p.yaw + Math.PI / 2, 0x24489c);
}

/** Signals at the big junctions: a mast on each side, lamps in dark green housings. */
function trafficLights(m: Masonry, t: Track): void {
  const at = [
    PLACES.weser - 0.0012,
    PLACES.kreuzung - 0.0022,
    PLACES.kreuzung + 0.0032,
    PLACES.pannier,
    PLACES.erk - 0.0012,
    PLACES.innstr - 0.0008,
    PLACES.werbellin - 0.001,
    PLACES.rathaus - 0.0036,
    PLACES.arcaden - 0.002,
    PLACES.boddin - 0.0036,
    PLACES.herrfurth - 0.0016,
    PLACES.columbia - 0.0012,
    PLACES.neueWelt + 0.0026,
    0.9966,
  ];
  for (const f of at)
    for (const sd of [-1, 1]) {
      const p = t.pointAt(f * t.length, sd * (t.wallOffset + 0.75));
      if (!clear(p.x, p.z, 0.5)) continue;
      m.goto(p.x, p.z, true);
      const a = -p.yaw;
      m.box(p.x, p.y - 0.3, p.z, [0.15, 4, 0.15], a, 'sheet', 0x8d9499);
      // The housing hangs on the side the drivers come from.
      const [bx, bz] = [p.x - Math.sin(p.yaw) * 0.22, p.z - Math.cos(p.yaw) * 0.22];
      m.box(bx, p.y + 2.45, bz, [0.34, 1.02, 0.28], a, 'sheet', 0x1f3a33);
      [0x7a1f1c, 0x8a6a1e, 0x37e07a].forEach((hex, i) =>
        m.box(
          bx - Math.sin(p.yaw) * 0.15,
          p.y + 3.17 - i * 0.32,
          bz - Math.cos(p.yaw) * 0.15,
          [0.21, 0.21, 0.05],
          a,
          'plaster',
          hex,
        ),
      );
    }
}

/**
 * Rathaus Neukölln (Reinhold Kiehl, 1908): limestone wings round courts under red roofs, and
 * a square tower of 68 m with clocks, a dark belfry and Fortuna on her globe.
 */
function townHall(m: Masonry, terrain: RealTerrain): void {
  const ring = MAP.outline('Rathaus Neukölln');
  const [, low] = level(terrain, ring);
  const y = terrain.heightAt(705, 620);
  const stone = 0xc9bba3;
  const red = 0xb4533a;
  const inward = turnOf(INWARDS);
  const street = turnOf(STREET);
  m.goto(750, 600);
  walls(m, ring, [low, y + 0.8], 'concrete', 0xa19a8c, [4, 4]);
  walls(m, ring, [y + 0.8, y + 4.4], 'rustic', stone, [9, 7.2], { fit: true });
  walls(m, ring, [y + 4.4, y + 17], 'tenement', stone, [8.4, 8.4], { fit: true });
  walls(m, ring, [y + 17, y + 17.7], 'plaster', 0xd9cdb8, [4, 4], { lean: 0.4 });
  deck(m, ring, y + 17.3, 'bitumen', 0x9b968c);
  // The high-roofed front building, its gable on Karl-Marx-Straße.
  const head: P2 = [711, 593.2];
  walls(m, plan(head, 35, 20.4, inward), [y + 17, y + 20.4], 'plaster', stone, [4, 4]);
  gable(m, head, 35, 20.4, inward, y + 20.4, 13.6, red, ['tenement', stone]);
  hip(m, [762, 551.5], 70, 17, inward, y + 17.7, 6.6, red);
  // The long wing beside the square, and the one on Donaustraße; dormers in rows.
  hip(m, [753, 612], 47, 15, street, y + 17.7, 6, red);
  hip(m, [810, 571], 104, 15, street, y + 17.7, 6, red);
  for (const [c, n, out] of [
    [[753, 612], 7, -1],
    [[810, 571], 14, 1],
  ] as [P2, number, number][])
    for (let i = 0; i < n; i++) {
      const p = along(along(c, STREET, (i - (n - 1) / 2) * 6.2), INWARDS, out * 5.3);
      m.box(p[0], y + 18.6, p[1], [2.4, 1.9, 2.6], street, 'plaster', 0xe5ded0);
      m.box(p[0], y + 20.5, p[1], [2.8, 0.25, 3], street, 'sheet', 0x8f4633);
    }

  // The tower.
  m.goto(...TOWER);
  const box = (w: number) => plan(TOWER, w, w, inward);
  walls(m, box(11.4), [low, y + 40], 'concrete', 0xd3c6af, [6, 6]);
  walls(m, box(12), [y + 40, y + 41], 'plaster', 0xd9cdb8, [4, 4]);
  walls(m, box(11), [y + 41, y + 47.5], 'plaster', stone, [4, 4]);
  deck(m, box(12), y + 41, 'plaster', 0xd9cdb8);
  walls(m, box(12.6), [y + 47.5, y + 49], 'plaster', 0xd9cdb8, [4, 4]);
  deck(m, box(12.6), y + 49, 'plaster', 0xbdb3a0);
  for (let i = 0; i < 4; i++) {
    const a = inward + (i * Math.PI) / 2;
    const d: P2 = [Math.cos(a), Math.sin(a)];
    const s: P2 = [-d[1], d[0]];
    const face = along(TOWER, d, 5.75);
    // Slit windows up the shaft, the clock, the open arches of the belfry.
    for (let k = 0; k < 5; k++)
      for (const u of [-2.2, 2.2]) {
        const p = along(face, s, u);
        m.box(p[0], y + 7 + k * 5, p[1], [0.8, 2, 0.12], a + Math.PI / 2, 'sheet', 0x2b3034);
      }
    for (let k = 0; k < 12; k++) {
      const q = (k / 12) * Math.PI * 2;
      const p = along(face, s, Math.sin(q) * 2.6);
      m.box(
        p[0],
        y + 35 + Math.cos(q) * 2.6 - 0.3,
        p[1],
        [0.3, 0.6, 0.2],
        a + Math.PI / 2,
        'plaster',
        0xd9a531,
      );
    }
    for (const [up, w, u] of [
      [35, 0.22, 0],
      [35, 1.7, 0.75],
    ]) {
      const p = along(face, s, u);
      m.box(
        p[0],
        y + up,
        p[1],
        [w, w < 1 ? 2.3 : 0.22, 0.24],
        a + Math.PI / 2,
        'plaster',
        0xd9a531,
      );
    }
    for (let k = -2; k <= 2; k++) {
      const p = along(along(TOWER, d, 5.5), s, k * 2);
      m.box(p[0], y + 42.2, p[1], [1.2, 4.4, 0.16], a + Math.PI / 2, 'sheet', 0x23262a);
    }
  }
  walls(m, box(9), [y + 49, y + 54.2], 'plaster', stone, [4, 4]);
  for (let i = 0; i < 4; i++) {
    const a = inward + (i * Math.PI) / 2;
    const f = along(TOWER, [Math.cos(a), Math.sin(a)], 4.55);
    m.box(f[0], y + 50, f[1], [6.8, 3, 0.16], a + Math.PI / 2, 'sheet', 0x23262a);
  }
  const copper = 0x6fae9c;
  walls(m, box(10.6), [y + 54.2, y + 54.8], 'sheet', copper, [3, 3]);
  const cap = (w0: number, h0: number, w1: number, h1: number) =>
    walls(m, box(w0), [y + h0, y + h1], 'sheet', copper, [3, 3], {
      lean: ((w1 - w0) / 2) * Math.SQRT2,
    });
  cap(10.6, 54.8, 7.2, 58.4);
  cap(7.2, 58.4, 3, 60.8);
  revolve(
    m,
    TOWER,
    y,
    [
      [1.1, 60.6],
      [1.1, 62.6],
      [0.1, 64],
    ],
    10,
    'sheet',
    copper,
  );
  // Fortuna, dancing on her globe with a horn of plenty.
  const [x, z] = TOWER;
  revolve(
    m,
    TOWER,
    y,
    [
      [0.05, 64],
      [0.5, 64.5],
      [0.05, 65],
    ],
    8,
    'sheet',
    0xd9a531,
  );
  m.box(x, y + 65, z, [0.3, 1.9, 0.3], 0.4, 'sheet', 0xc79a3a);
  m.box(x, y + 66, z, [1.5, 0.2, 0.2], 0.4, 'sheet', 0xc79a3a);
  m.box(x, y + 66.9, z, [0.26, 0.34, 0.26], 0.4, 'sheet', 0xc79a3a);

  // The forecourt: clipped planes in rows stand in the map; café tables and benches here.
  m.goto(735, 635, true);
  for (const p of [
    [724, 632],
    [729, 637],
    [735, 640],
    [741, 646],
    [728, 627],
  ] as P2[])
    if (clear(...p, 2)) parasol(m, p[0], terrain.heightAt(...p), p[1], 0x2f6b4a);
  for (const p of [
    [715, 624],
    [719, 629],
  ] as P2[])
    bench(m, p[0], terrain.heightAt(...p), p[1], street);
}

/** The corner turret of the district court, across Schönstedtstraße from the town hall. */
function courtTurret(m: Masonry, terrain: RealTerrain): void {
  const at: P2 = [679.5, 572.5];
  const y = terrain.heightAt(679, 581);
  m.goto(...at);
  revolve(
    m,
    at,
    y - 1,
    [
      [5.6, 0],
      [5.6, 6],
    ],
    16,
    'rustic',
    0xc4ab8a,
    [8, 7.2],
  );
  revolve(
    m,
    at,
    y,
    [
      [5.4, 5],
      [5.4, 17],
    ],
    16,
    'public',
    0xc4ab8a,
    [8, 8],
  );
  revolve(
    m,
    at,
    y,
    [
      [6, 17],
      [6, 17.7],
    ],
    16,
    'plaster',
    0xdcc498,
  );
  revolve(
    m,
    at,
    y,
    [
      [4.4, 17.7],
      [4.4, 21.5],
    ],
    16,
    'public',
    0xc4ab8a,
    [6, 7],
  );
  revolve(
    m,
    at,
    y,
    [
      [6, 17.7],
      [4.4, 18.6],
    ],
    16,
    'tiles',
    0xb4533a,
    2.6,
  );
  const copper = 0xa8553f;
  revolve(
    m,
    at,
    y,
    [
      [5, 21.5],
      [4.7, 23.4],
      [3.4, 25.2],
      [1.3, 26.4],
      [1.2, 28.2],
      [1.6, 28.4],
      [0.08, 32.5],
    ],
    16,
    'sheet',
    copper,
    3,
  );
  // Renaissance gables on both street fronts.
  for (const [x, z, dx, dz] of [
    [662.5, 561.3, -0.75, 0.66],
    [700, 562.3, 0.66, 0.75],
  ]) {
    const a = turnOf([-dz, dx]);
    const c: P2 = [x, z];
    const g = terrain.heightAt(x + dx * 6, z + dz * 6);
    for (const [w, h0, h1] of [
      [10, 0, 19.5],
      [7.4, 19.5, 22],
      [4.4, 22, 24.2],
      [1.8, 24.2, 25.6],
    ])
      m.box(c[0], g + h0, c[1], [w, h1 - h0, 1.6], a, h0 ? 'plaster' : 'rustic', 0xc4ab8a, 7.6);
  }
}

/** Neukölln Arcaden: long pale fronts, and the round glass corner under its three crowns. */
function arcaden(m: Masonry, terrain: RealTerrain): void {
  const ring = MAP.outline('Neukölln Arcaden');
  const [, low] = level(terrain, ring);
  const y = terrain.heightAt(600, 556);
  m.goto(560, 530);
  walls(m, ring, [low, y + 0.4], 'concrete', 0x55585a, [5, 5]);
  walls(m, ring, [y + 0.4, y + 5.2], 'glazing', 0x31373b, [6, 4.8]);
  walls(m, ring, [y + 5.2, y + 10.4], 'curtain', 0x7f98a4, [5.6, 4.6]);
  walls(m, ring, [y + 10.4, y + 19], 'retail', 0xe6e3d8, [17, 12]);
  walls(m, ring, [y + 19, y + 20], 'sheet', 0x9aa3a8, [3, 3]);
  deck(m, ring, y + 19.4, 'bitumen', 0x8d8b84);
  m.goto(...NOSE);
  const glass = 0x5d7886;
  const n = 36;
  revolve(
    m,
    NOSE,
    y,
    [
      [17.3, 0.2],
      [17.3, 18.6],
    ],
    n,
    'curtain',
    glass,
    [4.6, 4.6],
  );
  revolve(
    m,
    NOSE,
    y,
    [
      [17.7, 18.6],
      [17.7, 23.4],
    ],
    n,
    'curtain',
    0x8fa7b3,
    [4.6, 4.8],
  );
  revolve(
    m,
    NOSE,
    y,
    [
      [18.1, 23.4],
      [18.1, 24],
      [13.6, 24.2],
    ],
    n,
    'sheet',
    0xc9cdcf,
    3,
  );
  revolve(
    m,
    NOSE,
    y,
    [
      [13.6, 24.2],
      [13.6, 28.6],
    ],
    n,
    'curtain',
    0x8fa7b3,
    [4.2, 4.4],
  );
  revolve(
    m,
    NOSE,
    y,
    [
      [14, 28.6],
      [14, 29.1],
      [10.2, 29.4],
    ],
    n,
    'sheet',
    0xc9cdcf,
    3,
  );
  revolve(
    m,
    NOSE,
    y,
    [
      [10.2, 29.4],
      [10.2, 33],
    ],
    n,
    'curtain',
    0xa7bac3,
    [3.8, 3.6],
  );
  revolve(
    m,
    NOSE,
    y,
    [
      [10.4, 33],
      [8, 35],
      [4.2, 36.4],
      [0.1, 36.9],
    ],
    n,
    'sheet',
    0xa9b4ba,
    3,
  );
  m.box(NOSE[0], y + 36.4, NOSE[1], [0.3, 11, 0.3], 0, 'sheet', 0xe6e8e9);
  // The ring of steel and glass over the entrance.
  const from = turnOf(NOSE_FACE) - 1;
  const steps = 18;
  const rib = (k: number, r: number, h: number) => {
    const a = from + (k / steps) * 2;
    return [NOSE[0] + Math.cos(a) * r, y + h, NOSE[1] + Math.sin(a) * r];
  };
  for (let k = 0; k <= steps; k++) {
    beam(m, rib(k, 17, 5.9), rib(k, 20.9, 6.6), [0.12, 0.3], 'sheet', 0x8d9499);
    if (k === steps) break;
    for (const [r, h] of [
      [18.3, 6.1],
      [19.6, 6.35],
      [20.9, 6.6],
    ])
      beam(m, rib(k, r, h), rib(k + 1, r, h), [0.14, 0.26], 'sheet', 0x5f676c);
  }
  // Coloured banners down the pale fronts.
  const flags = [0xc8202f, 0xf2c515, 0x3a7a4f, 0x2f5f94];
  for (let i = 0; i < 9; i++) {
    const f = 0.1 + i * 0.09;
    const c: P2 = [589 + (485 - 589) * f, 548.6 + (571 - 548.6) * f + 1];
    m.goto(...c);
    m.box(c[0], y + 11, c[1], [1.6, 7, 0.2], Math.atan2(-20, 104), 'plaster', flags[i % 4]);
  }
}

/** The old post office of 1906: brick, with curly sandstone gables over the corner. */
function postOffice(m: Masonry, terrain: RealTerrain): void {
  const y = terrain.heightAt(833, 762);
  m.goto(840, 765);
  const sand = 0xcbb897;
  for (const [x, z, a, w] of [
    [837.6, 760.5, Math.atan2(12, 5) + 0.35, 8],
    [861.5, 750.2, Math.atan2(-10, 38), 8.5],
    [848.6, 784.6, Math.atan2(23, 19), 8.5],
  ])
    for (const [k, h0, h1, hex] of [
      [1, 0, 16.6, 0xb0523f],
      [1.05, 16.6, 17.2, sand],
      [0.8, 17.2, 19.4, 0xb0523f],
      [0.86, 19.4, 19.8, sand],
      [0.45, 19.8, 21.6, 0xb0523f],
      [0.52, 21.6, 22, sand],
      [0.09, 22, 24.6, sand],
    ])
      m.box(
        x,
        y + h0,
        z,
        [w * k, h1 - h0, 2.2],
        a,
        h1 === 16.6 ? 'brickWindows' : hex === sand ? 'plaster' : 'brick',
        hex,
        7.4,
      );
}

/** The old brewery on the hill (1930): dark clinker with ribs, and a stepped tower. */
function brewery(m: Masonry, terrain: RealTerrain): void {
  const at: P2 = [427, 814];
  const a = Math.atan2(-39, 192) + 0.0;
  const p = plan(at, 56, 42, a);
  const [y, low] = level(terrain, p);
  const clinker = 0x8f4636;
  m.goto(...at);
  walls(m, p, [low, y + 21], 'brickWindows', clinker, [8, 9], { fit: true });
  walls(m, p, [y + 21, y + 22.4], 'brick', clinker, [5, 5]);
  deck(m, p, y + 21.8, 'bitumen', 0x6d6a66);
  const c = along(at, [Math.cos(a), Math.sin(a)], -17);
  for (const [w, d, h0, h1] of [
    [17, 17, 0, 34],
    [13, 13, 34, 40],
    [7, 7, 40, 43],
  ]) {
    walls(m, plan(c, w, d, a), [h0 ? y + h0 : low, y + h1], 'brick', 0x984b39, [5, 5]);
    deck(m, plan(c, w, d, a), y + h1, 'bitumen', 0x6d6a66);
  }
  for (let i = 0; i < 4; i++) {
    const q = a + (i * Math.PI) / 2;
    const f = along(c, [Math.cos(q), Math.sin(q)], 8.6);
    for (const u of [-6, -3, 0, 3, 6]) {
      const e = along(f, [-Math.sin(q), Math.cos(q)], u);
      m.box(e[0], y, e[1], [0.8, 33.4, 0.5], q + Math.PI / 2, 'brick', 0x7f3d2f);
      if (u < 6)
        m.box(
          e[0] - Math.sin(q) * 1.5,
          y + 24,
          e[1] + Math.cos(q) * 1.5,
          [1.4, 8, 0.2],
          q + Math.PI / 2,
          'glazing',
          0x31373b,
        );
    }
  }
}

/** The smithy of 1624 on the green of Richardplatz: a waggon, an anvil and firewood. */
function smithy(m: Masonry, terrain: RealTerrain): void {
  const c: P2 = [1448, 1402];
  if (!clear(...c, 2.5)) return;
  const g = terrain.heightAt(...c);
  m.goto(...c, true);
  m.box(c[0], g + 0.75, c[1], [3.2, 0.14, 1.5], 0.3, 'wood', 0x7a5a3c);
  for (const s of [-0.7, 0.7])
    m.box(c[0], g + 0.85, c[1] + s, [3.2, 0.5, 0.07], 0.3, 'wood', 0x8a6a4a);
  for (const [u, v] of [
    [-1.1, -0.85],
    [1.1, -0.85],
    [1.1, 0.85],
    [-1.1, 0.85],
  ])
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI;
      const [x, z] = [c[0] + u * 0.955 - v * 0.295, c[1] + u * 0.295 + v * 0.955];
      const [r, up] = [Math.cos(a) * 0.55, Math.sin(a) * 0.55];
      beam(
        m,
        [x - r, g + 0.58 - up, z - r * 0.3],
        [x + r, g + 0.58 + up, z + r * 0.3],
        [0.07, 0.07],
        'wood',
        0x5a4030,
      );
    }
}

/** Tempelhofer Feld: gardens in crates, kites over the runway, the long terminal, the radar. */
function airfield(m: Masonry, t: Track, terrain: RealTerrain): void {
  const h = (x: number, z: number) => terrain.heightAt(x, z);
  const rnd = mulberry32(99);
  // The neighbours' gardens by the entrance: raised beds knocked together from pallets.
  for (let i = 0; i < 46; i++) {
    const s =
      (PLACES.feldFrom + 0.004 + rnd() * (PLACES.runway - PLACES.feldFrom + 0.006)) * t.length;
    const p = t.pointAt(s, (rnd() < 0.5 ? -1 : 1) * (15 + rnd() * 16));
    if (!clear(p.x, p.z, 2) || Math.abs(t.project(p.x, p.y, p.z).d) < 11.5) continue;
    m.goto(p.x, p.z, true);
    bed(m, terrain, [p.x, p.z], rnd() * 3, [1.6 + rnd(), 1.2], 0x8a6a4a, 0.55);
    if (rnd() < 0.3) bench(m, p.x + 2, h(p.x + 2, p.z + 1), p.z + 1, rnd() * 6);
  }
  // Kites: the Feld is Berlin's place for them.
  const paint = [0xe03b34, 0xf2c515, 0x2f7fd0, 0x3fae5a, 0xe5732a, 0xb04fc0, 0xf4f4f1];
  for (let i = 0; i < 16; i++) {
    const [x, z] = [-560 - rnd() * 620, 1130 + rnd() * 330];
    const y = h(x, z) + 24 + rnd() * 42;
    kite(m, [x, y, z], 1.6 + rnd() * 1.6, rnd() * 0.8 - 0.4, paint[i % 7], paint[(i + 3) % 7]);
  }
  // Runway lights and distance boards, still standing along the edges.
  for (let i = 0; i < 14; i++)
    for (const s of [-1, 1]) {
      const p = t.pointAt(
        (PLACES.runway + (i / 13) * (PLACES.runwayTo - PLACES.runway)) * t.length,
        s * 23,
      );
      m.goto(p.x, p.z, true);
      m.box(p.x, h(p.x, p.z), p.z, [0.24, 0.42, 0.24], 0, 'plaster', 0xe8b33a);
    }
  windsock(m, terrain, [-700, 1222]);
  terminal(m, terrain);
  // The radar tower: a lattice of steel under a white globe.
  const R: P2 = [-1716, 463];
  const g = h(...R);
  m.goto(...R);
  for (const [i, j] of [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ])
    beam(
      m,
      [R[0] + i * 6, g, R[1] + j * 6],
      [R[0] + i * 3, g + 56, R[1] + j * 3],
      [0.7, 0.7],
      'sheet',
      0xd6d9da,
    );
  for (let k = 0; k < 7; k++) {
    const q = (n: number) => 6 - (n / 7) * 3;
    for (const s of [-1, 1]) {
      beam(
        m,
        [R[0] - q(k), g + k * 8, R[1] + s * q(k)],
        [R[0] + q(k + 1), g + k * 8 + 8, R[1] + s * q(k + 1)],
        [0.35, 0.35],
        'sheet',
        0xc2c6c8,
      );
      beam(
        m,
        [R[0] + s * q(k), g + k * 8, R[1] + q(k)],
        [R[0] + s * q(k + 1), g + k * 8 + 8, R[1] - q(k + 1)],
        [0.35, 0.35],
        'sheet',
        0xc2c6c8,
      );
    }
  }
  m.box(R[0], g + 55.5, R[1], [11, 1.6, 11], 0, 'sheet', 0xc2c6c8);
  const globe = Array.from({ length: 10 }, (_, i): P2 => {
    const a = -1.1 + (i / 9) * (Math.PI / 2 + 1.1);
    return [Math.max(0.05, Math.cos(a) * 7.4), 63.8 + Math.sin(a) * 7.4];
  });
  revolve(m, R, g, globe, 18, 'plaster', 0xf6f6f3);
}

/** A diamond kite, tilted into the wind, with a tail. */
function kite(
  m: Masonry,
  [x, y, z]: [number, number, number],
  r: number,
  tilt: number,
  hex: number,
  second: number,
): void {
  m.goto(x, z, true);
  const at = (u: number, v: number) => [
    x + (u * Math.cos(tilt) - v * Math.sin(tilt)) * 0.8,
    y + u * Math.sin(tilt) + v * Math.cos(tilt),
    z + u * 0.5 - v * 0.55,
  ];
  const uv = [
    [0, 0],
    [0.1, 0],
    [0.1, 0.1],
  ];
  const [top, left, right, foot, mid] = [
    at(0, r),
    at(-r * 0.75, r * 0.2),
    at(r * 0.75, r * 0.2),
    at(0, -r * 1.3),
    at(0, r * 0.2),
  ];
  m.face([top, left, mid], uv, 'plaster', hex);
  m.face([right, top, mid], uv, 'plaster', second);
  m.face([left, foot, mid], uv, 'plaster', second);
  m.face([foot, right, mid], uv, 'plaster', hex);
  let p = foot;
  for (let k = 0; k < 6; k++) {
    const q = [p[0] - 0.7, p[1] - 0.75, p[2] + (k % 2 ? 0.7 : -0.3)];
    beam(m, p, q, [0.14, 0.05], 'plaster', k % 2 ? hex : second);
    p = q;
  }
}

/** An airfield's windsock, red and white. */
function windsock(m: Masonry, terrain: RealTerrain, [x, z]: P2): void {
  const g = terrain.heightAt(x, z);
  m.goto(x, z, true);
  m.box(x, g, z, [0.16, 8, 0.16], 0, 'sheet', 0xe6e8e9);
  for (let i = 0; i < 5; i++)
    beam(
      m,
      [x + i * 0.8, g + 7.7 - i * 0.12, z - i * 0.2],
      [x + (i + 1) * 0.8, g + 7.58 - i * 0.12, z - (i + 1) * 0.2],
      [0.85 - i * 0.1, 0.85 - i * 0.1],
      'plaster',
      i % 2 ? 0xf4f4f1 : 0xd9392e,
    );
}

/** Tempelhof's terminal: 1.2 km of hangars in a shallow curve, with stair towers. */
function terminal(m: Masonry, terrain: RealTerrain): void {
  const line: P2[] = [
    [-2560, 1075],
    [-2492, 830],
    [-2400, 620],
    [-2302, 520],
    [-2190, 450],
    [-2072, 408],
    [-1950, 385],
    [-1838, 386],
    [-1725, 400],
  ];
  const y = terrain.heightAt(-2050, 480);
  const lime = 0xc9bea6;
  for (let i = 0; i + 1 < line.length; i++) {
    const [p, q] = [line[i], line[i + 1]];
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const a = Math.atan2(q[1] - p[1], q[0] - p[0]);
    const c: P2 = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    m.goto(...c);
    // Hangars open towards the field under a roof that hangs out 40 m.
    walls(m, plan(c, l + 4, 42, a), [y - 6, y + 17], 'public', lime, [16, 17]);
    deck(m, plan(c, l + 4, 42, a), y + 17, 'bitumen', 0x8f8c84);
    const field: P2 = [-Math.sin(a), Math.cos(a)];
    const roof = along(c, field, 34);
    m.box(roof[0], y + 13.4, roof[1], [l + 14, 2, 30], a, 'sheet', 0x8b9196, 6);
    for (const s of [-0.33, 0.33]) {
      const e = along(along(c, [Math.cos(a), Math.sin(a)], s * l), field, -16);
      m.box(e[0], y, e[1], [14, 22.5, 14], a, 'public', 0xd2c8b1, 9);
    }
  }
}
