import { belfry, bishopsPalace, C, cathedral, obelisk, pump, townHall } from '../kielce-landmarks';
import type { Kit } from '../kit';
import { beam, type LayerName, type Masonry } from '../real-town/masonry';
import { deck, facing, freeGround, hip, plan, standKit, walls } from '../real-town/place';
import type { Lettering } from '../real-town/spec';
import { bench, flowers, parasol } from '../real-town/street';
import { coach } from '../real-town/vehicles';
import type { RealTerrain } from '../real-town/terrain';
import type { Track } from '../track';
import { LANDMARK_SITES, MAP, PLACES } from './data';
import { boar, holyCross, oldBus, TONES } from './monuments';

type P2 = [x: number, z: number];

/** The bus station: the middle of its round hall. */
const STATION: P2 = [-671.9, -460.4];
/** Where the boar stands on Plac Artystów. */
const BOAR: P2 = [-258, 49];
/** Galeria Echo's glass rotunda. */
export const ROTUNDA: P2 = [1218.3, -973.7];

/** The names on the buildings. */
export const LETTERS: Lettering[] = [
  ...(
    [
      [-0.78, 0.62],
      [0.5, -0.87],
    ] as P2[]
  ).map(([dx, dz]): Lettering => ({
    x: STATION[0] + dx * 13.6,
    z: STATION[1] + dz * 13.6,
    up: 11.2,
    ground: STATION,
    face: [dx, dz],
    w: 23,
    h: 2.4,
    bend: 13.6,
    fg: '#f0b426',
    text: 'DWORZEC AUTOBUSOWY',
  })),
  {
    x: -874.2,
    z: -283,
    up: 14.9,
    ground: [-894, -289],
    face: [0.958, 0.287],
    w: 17,
    h: 2.6,
    fg: '#16315f',
    text: 'KIELCE',
  },
  {
    x: 260.6,
    z: -472.6,
    up: 12.5,
    ground: [336, -468],
    face: [-0.998, 0.06],
    w: 14,
    h: 3,
    fg: '#ffffff',
    text: 'KORONA',
  },
  {
    x: ROTUNDA[0] + 0.93 * 37.4,
    z: ROTUNDA[1] - 0.37 * 37.4,
    up: 22.2,
    ground: [1180, -960],
    face: [0.93, -0.37],
    w: 22,
    h: 2.6,
    bend: 37.3,
    fg: '#ffffff',
    text: 'GALERIA ECHO',
  },
  {
    x: 1151,
    z: -831.5,
    up: 14,
    ground: [1180, -960],
    face: [0.75, 0.66],
    w: 15,
    h: 2.6,
    fg: '#ffffff',
    text: 'GALERIA ECHO',
  },
];

/** Which surface a landmark's colour is made of. */
function surfaceOf(hex: number): LayerName {
  if (hex === C.roofRed || hex === TONES.roof) return 'tiles';
  if (([C.roofGreen, C.helmGreen, C.slate, C.iron, C.glass, C.ink] as number[]).includes(hex))
    return 'sheet';
  if (hex === TONES.copper || hex === TONES.dark) return 'sheet';
  if (hex === C.granite) return 'concrete';
  return 'plaster';
}

export function buildLandmarks(
  m: Masonry,
  t: Track,
  terrain: RealTerrain,
  /**
   * Builds these in place of the ones below: the town hall (at height y), Korona's plaza, and
   * the pump, the fountain, the bronze coach and the flags beside it, and all of Plac Artystów.
   * (On a lap of its own, a track also says where its places are.)
   */
  own: {
    hall?: (y: number) => void;
    plaza?: () => void;
    statues?: () => void;
    places?: typeof PLACES;
    /** Galeria Echo's long part ends inside its rotunda, and doesn't come out of the glass. */
    tucked?: boolean;
  } = {},
): void {
  const stand = (
    build: (k: Kit) => void,
    at: P2,
    face: P2,
    scale: [number, number, number] = [1, 1, 1],
    sink = 0.2,
  ) => standKit(m, terrain, build, surfaceOf, at, facing(...face), scale, sink);
  const site = (name: string) => LANDMARK_SITES[name];

  own.statues?.();
  rynek(m, terrain, stand, !own.statues, own.hall);
  promenade(m, t, own.places ?? PLACES);
  if (!own.statues) artists(m, terrain, stand);
  railwayStation(m, terrain);
  busStation(m, terrain, stand, !own.statues);
  {
    const [x, z] = site('Kościół pw. Świętego Krzyża');
    stand(holyCross, [x, z], [0.91, -0.41]);
  }
  korona(m, terrain, own.plaza);
  echo(m, terrain, own.tucked);
  synagogue(m, terrain);
  // On the hill south of Sienkiewicza: the palace looks east at the cathedral.
  stand(bishopsPalace, [-262, 279], [0.985, 0.17], [1.25, 1.15, 1.25], 0.6);
  stand(cathedral, [-164, 304], [-0.14, 0.99], [1.2, 1.15, 1.1], 0.6);
  stand(belfry, [-139.4, 269.5], [0.2, -0.98], [1.15, 1.15, 1.15], 0.4);
}

type Stand = (
  build: (k: Kit) => void,
  at: P2,
  face: P2,
  scale?: [number, number, number],
  sink?: number,
) => void;

/** True where no building of the map stands within r of (x, z). */
const clear = freeGround(MAP);

/** A wing of a building along the edge a → b, `depth` deep on its left, under a hip roof. */
function wing(
  m: Masonry,
  y: number,
  a: P2,
  b: P2,
  depth: number,
  h: number,
  hex: number,
  roof: number,
  layer: LayerName = 'public',
): void {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const [dx, dz] = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  const at: P2 = [(a[0] + b[0]) / 2 + (dz * depth) / 2, (a[1] + b[1]) / 2 - (dx * depth) / 2];
  const turn = Math.atan2(dz, dx);
  walls(m, plan(at, l, depth, turn), [y - 1.5, y], 'concrete', 0xb9b5aa, [4, 4]);
  walls(m, plan(at, l, depth, turn), [y, y + h], layer, hex, [9.6, 8.8], { fit: true });
  hip(m, at, l, depth, turn, y + h, depth * 0.36, roof);
}

/** The Rynek: the town hall with its court, the pump, cafés, benches and the flower tubs. */
function rynek(
  m: Masonry,
  terrain: RealTerrain,
  stand: Stand,
  statues: boolean,
  hall?: (y: number) => void,
): void {
  const y = terrain.heightAt(-22, -20);
  m.goto(-59, -41);
  if (hall) hall(y);
  else {
    const stone = 0xdddacf;
    wing(m, y, [-14.9, -42.4], [-83.9, -85.6], 13, 11.6, stone, C.roofRed);
    wing(m, y, [-109, -32.6], [-34.8, 1.8], 13, 11.6, stone, C.roofRed);
    wing(m, y, [-84, -85.6], [-108.7, -32.6], 12, 11.4, stone, C.roofRed);
    stand(townHall, [-31.6, -23.2], [0.91, 0.41], [1.12, 1, 1], 0.1);
  }
  if (statues) stand(pump, [31, -9], [0, -1]);

  const h = (x: number, z: number) => terrain.heightAt(x, z);
  m.goto(40, 0, true);
  // Cafés along the south-east side.
  for (const [x, z] of [
    [62, 7],
    [58, 11],
    [54, 15],
    [50, 19],
    [66, 3],
    [70, -1],
  ])
    parasol(m, x, h(x, z), z, x % 4 ? 0xf6f1e4 : 0xb5342f);
  for (const [x, z, a] of [
    [40, -8, 0.9],
    [48, 0, 0.9],
    [34, 0, -0.7],
    [40, 10, -0.7],
    [54, -14, 0.2],
  ])
    bench(m, x, h(x, z), z, a);
  for (let i = 0; i < 8; i++) tub(m, 30 + i * 4.2, h(30 + i * 4.2, -19), -19 + i * 0.4, 0.1);
  // The dry fountain: jets straight out of the paving.
  for (let i = 0; i < (statues ? 10 : 0); i++) {
    const [x, z] = [22 + (i % 5) * 1.8, 4 + Math.floor(i / 5) * 2.4];
    const top = 0.9 + ((i * 7) % 5) * 0.3;
    m.box(x, h(x, z), z, [0.07, top, 0.07], 0, 'plaster', 0xf4fafc);
    m.box(x, h(x, z) + top - 0.15, z, [0.2, 0.16, 0.2], 0.6, 'plaster', 0xf4fafc);
  }
}

/** A wooden tub of yellow and blue flowers, as all along Sienkiewicza. */
function tub(m: Masonry, x: number, y: number, z: number, a: number): void {
  m.box(x, y, z, [1.5, 0.72, 1.1], a, 'wood', 0x6f4a35, 6);
  m.box(x, y + 0.72, z, [1.6, 0.08, 1.2], a, 'plaster', 0x553726);
  m.box(x, y + 0.76, z, [1.4, 0.06, 1], a, 'bitumen', 0x4a3a2c, 1);
  flowers(m, [x, y + 0.8, z], [1.36, 0.96], a, [0xf2c21f, 0x4b57c4, 0xf2c21f, 0xf4f0e6]);
}

/** Sienkiewicza: tubs, benches and café parasols wherever the street is wide enough. */
function promenade(m: Masonry, t: Track, places: typeof PLACES): void {
  const at = (f: number) => f * t.length;
  let i = 0;
  for (let s = at(places.sienkiewicza) + 6; s < at(places.stationSquare); s += 9.5, i++) {
    const f = s / t.length;
    if (f > places.bridgeFrom - 0.002 && f < places.bridgeTo + 0.002) continue;
    for (const sd of [-1, 1]) {
      const p = t.pointAt(s + sd * 2, sd * (t.wallOffset + 1.3));
      if (!clear(p.x, p.z, 1) || (m.fine && m.blocked(p.x, p.z, 1))) continue;
      m.goto(p.x, p.z, true);
      const a = -p.yaw + Math.PI / 2;
      const y = p.y + 0.03;
      const kind = (i + (sd > 0 ? 1 : 0)) % 3;
      if (kind === 0) tub(m, p.x, y, p.z, a);
      else if (kind === 1) bench(m, p.x, y, p.z, sd > 0 ? a + Math.PI : a);
      else {
        const q = t.pointAt(s, sd * (t.wallOffset + 2.6));
        const taken = m.fine && m.blocked(q.x, q.z, 1.5);
        if (!taken && clear(q.x, q.z, 1.8) && Math.hypot(q.x - BOAR[0], q.z - BOAR[1]) > 9)
          parasol(m, q.x, y, q.z, i % 2 ? 0xf6f1e4 : 0x9c2f35);
      }
    }
  }
}

/** Plac Artystów: the row of granite pillars, the terraces, and Kiełek the boar. */
function artists(m: Masonry, terrain: RealTerrain, stand: Stand): void {
  const out: P2 = [-0.45, 0.893]; // away from the street
  for (let i = 0; i < 7; i++) {
    const [x, z] = [-273.5 + out[0] * i * 5.2, 50 + out[1] * i * 5.2];
    if (clear(x, z, 0.8)) stand(obelisk, [x, z], [0.893, 0.45], [1.15, 0.85, 1.15]);
  }
  stand(boar, BOAR, [0.45, -0.893], [1.25, 1.25, 1.25]);
  // Low granite terraces up the slope at the back of the square.
  const a = Math.atan2(-0.45, -0.893);
  for (let i = 0; i < 4; i++) {
    const [x, z] = [-262 + out[0] * (36 + i * 2.6), 45 + out[1] * (36 + i * 2.6)];
    m.goto(x, z);
    m.box(x, terrain.heightAt(x, z) - 0.6, z, [24, 0.9 + i * 0.42, 1.2], a, 'concrete', 0xcfc8b8);
  }
  for (const k of [10, 17, 24]) {
    const [x, z] = [-246 + out[0] * k, 48 + out[1] * k];
    m.goto(x, z, true);
    bench(m, x, terrain.heightAt(x, z), z, a + Math.PI / 2);
    tub(m, x + 1, terrain.heightAt(x + 1, z + 3), z + 3, a);
  }
}

/** Kielce Główne after its rebuilding: a tall glass hall between two sandstone wings. */
function railwayStation(m: Masonry, terrain: RealTerrain): void {
  const [x, z] = LANDMARK_SITES['Dworzec PKP Kielce Główne'];
  const a = Math.atan2(80, -24); // along the tracks
  const [ux, uz] = [Math.cos(a), Math.sin(a)];
  const y = terrain.heightAt(x + 16, z + 5);
  m.goto(x, z);
  const sand = 0xd8c39c;
  for (const sd of [-1, 1]) {
    const c: P2 = [x + ux * 29 * sd, z + uz * 29 * sd];
    const p = plan(c, 25, 15, a);
    walls(m, p, [y - 1, y + 0.8], 'concrete', 0x77736a, [4, 4]);
    walls(m, p, [y + 0.8, y + 10.6], 'curtain', 0xbfd0d6, [4.6, 4.9], { fit: true });
    // Sandstone piers and bands over the glass.
    for (let i = -2; i <= 2; i++)
      m.box(c[0] + ux * i * 5.9, y, c[1] + uz * i * 5.9, [0.9, 11, 15.7], a, 'plaster', sand);
    m.box(c[0], y + 10.4, c[1], [25.8, 1.2, 16], a, 'plaster', sand);
    m.box(c[0], y + 5.4, c[1], [25.4, 0.8, 15.5], a, 'plaster', sand);
  }
  const hall = plan([x + 1, z], 34, 21, a);
  walls(m, hall, [y - 1, y + 16.2], 'curtain', 0xa9c2cc, [5.6, 4.3], { fit: true });
  m.box(x + 1, y + 16.2, z, [36, 1.1, 23], a, 'plaster', 0xe8e4da);
  // The canopy over the entrance, and the plaza's flags.
  const f: P2 = [0.958, 0.287];
  m.box(x + f[0] * 13.5, y + 4.4, z + f[1] * 13.5, [30, 0.45, 5], a, 'sheet', 0x3b4145);
}

/**
 * The bus station of 1984, rebuilt in 2020 – the "flying saucer": a wide dark ring of a roof
 * on columns, a bronze-brown cone, a band of windows, and a dome covered in round skylights.
 * In front of it, terraces of rust-coloured steel, and a monument to old coaches.
 */
function busStation(m: Masonry, terrain: RealTerrain, stand: Stand, statues: boolean): void {
  const [cx, cz] = STATION;
  const y = terrain.heightAt(cx, cz);
  m.goto(cx, cz);
  const N = 64;
  const circle = (r: number, n = N): P2[] =>
    Array.from({ length: n }, (_, i) => {
      const a = (i / n) * Math.PI * 2;
      return [cx + Math.cos(a) * r, cz + Math.sin(a) * r];
    });
  /** A band of a surface of revolution, from (r0, y0) up to (r1, y1). */
  const band = (
    [r0, y0]: P2,
    [r1, y1]: P2,
    layer: LayerName,
    hex: number,
    tile = 4,
    from = 0,
    to = N,
  ) => {
    const slope = Math.hypot(r1 - r0, y1 - y0) / tile;
    for (let i = from; i < to; i++) {
      const [a, b] = [i, i + 1].map((k) => (k / N) * Math.PI * 2);
      const at = (r: number, h: number, q: number) => [
        cx + Math.cos(q) * r,
        y + h,
        cz + Math.sin(q) * r,
      ];
      const w = (Math.max(r0, r1) * Math.PI * 2) / N / tile;
      m.face(
        [at(r0, y0, b), at(r0, y0, a), at(r1, y1, a), at(r1, y1, b)],
        [
          [(i + 1) * w, 0],
          [i * w, 0],
          [i * w, slope],
          [(i + 1) * w, slope],
        ],
        layer,
        hex,
      );
    }
  };
  // The platform, the glazed hall, the ring of the roof with its dark underside.
  const kerb = terrain.heightAt(cx + 40, cz) - y;
  band([43, Math.min(-1.5, kerb - 1)], [43, 0.35], 'concrete', 0xb6b2a8);
  deck(m, circle(43), y + 0.35, 'concrete', 0xc4c0b6);
  band([17, 0.3], [17, 5.6], 'glazing', 0x3a4046, 5.3);
  band([16.5, 5.6], [40.6, 6.3], 'sheet', 0x2a2b2d, 6);
  m.cap(
    circle(40.6),
    () => y + 6.28,
    (x, z) => [x / 6, z / 6],
    'sheet',
    0x2a2b2d,
  );
  band([40.6, 6.2], [41, 7.1], 'sheet', 0x35383b, 3);
  band([41, 7.1], [23, 7.7], 'sheet', 0x6d6f70, 3);
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    m.box(
      cx + Math.cos(a) * 33,
      y + 0.3,
      cz + Math.sin(a) * 33,
      [0.5, 5.9, 0.5],
      a,
      'concrete',
      0xd6d3ca,
    );
  }
  // The underside faces down.
  for (let i = 0; i < N; i++) {
    const [a, b] = [i, i + 1].map((k) => (k / N) * Math.PI * 2);
    const at = (r: number, q: number) => [cx + Math.cos(q) * r, y + 6.18, cz + Math.sin(q) * r];
    m.face(
      [at(17, a), at(17, b), at(40.6, b), at(40.6, a)].reverse(),
      [
        [0, 0],
        [0, 0.6],
        [4, 0.6],
        [4, 0],
      ],
      'sheet',
      0x232425,
    );
  }
  // The cone with its ribs, the band of windows, the dome.
  const bronze = 0x5d4f45;
  band([23, 7.6], [12.6, 10.4], 'sheet', bronze, 2.2);
  for (let i = 0; i < 16; i++) {
    const a = ((i + 0.5) / 16) * Math.PI * 2;
    const at = (r: number, h: number) => [cx + Math.cos(a) * r, y + h, cz + Math.sin(a) * r];
    beam(m, at(25, 7.5), at(12.4, 10.9), [0.55, 0.5], 'sheet', 0x8d8a86);
  }
  band([12.6, 10.4], [12.2, 11.3], 'glazing', 0x3a4046, 1.2);
  const R = 12.4;
  const H = 6.6;
  const dome = (k: number): P2 => {
    const q = (k / 7) * 1.42;
    return [R * Math.cos(q), 11.2 + H * Math.sin(q)];
  };
  for (let k = 0; k < 7; k++) band(dome(k), dome(k + 1), 'sheet', 0x4b423c, 2.4);
  deck(m, circle(2.2, 20), y + 18.1, 'sheet', 0x77787a);
  band([2.2, 17.6], [2.2, 18.1], 'sheet', 0x77787a, 2);
  // Rows of round skylights, each a little pale dome.
  for (let row = 0; row < 7; row++) {
    const q = 0.13 + row * 0.185;
    const r = R * Math.cos(q);
    const n = Math.round((r * Math.PI * 2) / 2.05);
    for (let i = 0; i < n; i++) {
      const a = ((i + (row % 2) / 2) / n) * Math.PI * 2;
      const normal = [
        (Math.cos(q) * Math.cos(a)) / R,
        Math.sin(q) / H,
        (Math.cos(q) * Math.sin(a)) / R,
      ];
      const l = Math.hypot(...normal);
      const [nx, ny, nz] = normal.map((v) => v / l);
      const p = [cx + r * Math.cos(a), y + 11.2 + H * Math.sin(q), cz + r * Math.sin(a)];
      const s = [-Math.sin(a), 0, Math.cos(a)];
      const u = [ny * s[2] - nz * s[1], nz * s[0] - nx * s[2], nx * s[1] - ny * s[0]];
      const ring = (rad: number, h: number) =>
        Array.from({ length: 6 }, (_, k) => {
          const e = (k / 6) * Math.PI * 2;
          return p.map(
            (v, c) => v + [nx, ny, nz][c] * h + s[c] * Math.cos(e) * rad + u[c] * Math.sin(e) * rad,
          );
        });
      const [lo, hi] = [ring(0.74, 0), ring(0.42, 0.38)];
      const flat = [0, 1, 2, 3].map(() => [0.4, 0.4]);
      for (let k = 0; k < 6; k++) {
        const j = (k + 1) % 6;
        m.face([lo[j], lo[k], hi[k], hi[j]], flat, 'plaster', 0x8f8576);
      }
      m.face([...hi].reverse(), [...flat, [0.4, 0.4], [0.4, 0.4]], 'plaster', 0xb8ad9a);
    }
  }
  // Terraces towards the square: rust-coloured steel, each step planted.
  const [a0, a1] = [4, 28];
  const steps: P2[] = [
    [60, -2.4],
    [60, -0.6],
    [57, -0.6],
    [57, 0.8],
    [54, 0.8],
    [54, 2.2],
    [50, 2.2],
    [50, 3.1],
    [49.4, 3.1],
    [43, 0.35],
  ];
  steps.slice(1).forEach((p, i) => {
    const riser = i % 2 === 0;
    if (i === 8) band(steps[i], p, 'concrete', 0xc4c0b6, 3, a0, a1);
    else if (riser) band(steps[i], p, 'sheet', 0xa8532e, 3, a0, a1);
    else band(steps[i], p, 'bitumen', i === 7 ? 0xd9d6cc : 0x637a3c, 3, a0, a1);
  });
  // Both ends closed by a wall of concrete.
  for (const k of [a0, a1]) {
    const a = (k / N) * Math.PI * 2;
    const at = ([r, h]: P2) => [cx + Math.cos(a) * r, y + h, cz + Math.sin(a) * r];
    for (let i = 0; i < steps.length - 1; i++) {
      const [p, q] = [steps[i], steps[i + 1]];
      if (p[0] === q[0]) continue;
      const side = [p, [p[0], -2.6], [q[0], -2.6], q] as P2[];
      if (k === a1) side.reverse();
      m.face(
        side.map(at),
        side.map(([r, h]) => [r / 4, h / 4]),
        'concrete',
        0xb6b2a8,
      );
    }
  }
  // Flags, and the bronze coach with its passengers.
  (statues ? [0xc8202f, 0xf4f4f1, 0x24489c] : []).forEach((hex, i) => {
    const [x, z] = [-724 + i * 3.4, -404 + i * 2.6];
    const g = terrain.heightAt(x, z);
    m.goto(x, z, true);
    m.box(x, g - 0.3, z, [0.13, 10.5, 0.13], 0, 'sheet', 0xe6e8e9);
    m.box(x + 0.75, g + 6, z, [1.35, 4, 0.05], 0.15, 'plaster', hex);
  });
  if (statues) stand(oldBus, [-739, -424], [-0.92, -0.38]);
  // Coaches at the stands on the far side.
  for (let i = 0; i < 7; i++) {
    const a = -2.75 + i * 0.34;
    const [x, z] = [cx + Math.cos(a) * 51, cz + Math.sin(a) * 51];
    m.goto(x, z, true);
    const [hex, band] = [
      [0xf1f1ee, 0x24489c],
      [0xe6e8e6, 0xd8b32a],
      [0xb8282f, 0xf4f1e6],
      [0xe9ecee, 0x2f8a5a],
    ][i % 4];
    coach(m, [x, terrain.heightAt(x, z) + 0.03, z], a + 0.35, hex, band);
  }
}

/** Heights round an outline: the ground beside it, and the lowest point. */
function level(terrain: RealTerrain, ring: P2[]): [mean: number, low: number] {
  const h = ring.map(([x, z]) => terrain.heightAt(x, z));
  return [h.reduce((s, v) => s + v, 0) / h.length, Math.min(...h) - 1];
}

/** Galeria Korona: great round drums of pierced golden metal over a glass ground floor. */
function korona(m: Masonry, terrain: RealTerrain, plaza?: () => void): void {
  const ring = MAP.outline('Galeria Korona');
  const [y, low] = level(terrain, ring);
  m.goto(336, -468);
  walls(m, ring, [low, y], 'concrete', 0x8f9091, [5, 5]);
  walls(m, ring, [y, y + 5.6], 'glazing', 0x31373b, [6, 5.6]);
  walls(m, ring, [y + 5.5, y + 5.6], 'sheet', 0x26282a, [4, 4], { lean: 1.1 });
  walls(m, ring, [y + 5.6, y + 22], 'perforated', 0xcdb88a, [5.4, 5.4], { lean: 1.9 });
  deck(m, ring, y + 20.4, 'bitumen', 0x9a978d);
  // The entrance between the drums.
  m.box(263.2, y - 1, -472.8, [4.4, 21, 15.6], -0.06, 'glazing', 0x23272a, 6);
  if (plaza) return plaza();
  // The golden egg on the plaza in front.
  const [x, z] = [234, -468];
  const g = terrain.heightAt(x, z);
  m.goto(x, z);
  const [K, N] = [8, 14];
  const egg = (k: number, i: number) => {
    const [q, a] = [(k / K - 0.5) * Math.PI, (i / N) * Math.PI * 2];
    const [r, h] = [Math.cos(q) * 1.9, Math.sin(q) * 3];
    // Leaning over to one side.
    return [x + Math.cos(a) * r + h * 0.45, g + 2.7 + h, z + Math.sin(a) * r];
  };
  m.lacquer = true;
  for (let k = 0; k < K; k++)
    for (let i = 0; i < N; i++)
      m.face(
        [egg(k, i + 1), egg(k, i), egg(k + 1, i), egg(k + 1, i + 1)],
        [
          [0, 0],
          [0.1, 0],
          [0.1, 0.1],
          [0, 0.1],
        ],
        'plaster',
        0xd8c294,
      );
  m.lacquer = false;
}

/** Galeria Echo: long fronts of milky glass in black steel, a red corner, a glass rotunda. */
function echo(m: Masonry, terrain: RealTerrain, tucked = false): void {
  const ring = MAP.outline('Galeria Echo').map(([x, z]): P2 => {
    const [dx, dz] = [x - ROTUNDA[0], z - ROTUNDA[1]];
    const r = Math.hypot(dx, dz);
    const k = tucked && r < 39 ? Math.min(1, 35.6 / r) : 1;
    return [ROTUNDA[0] + dx * k, ROTUNDA[1] + dz * k];
  });
  const [, low] = level(terrain, ring);
  const y = terrain.heightAt(1180, -960);
  m.goto(1160, -980);
  walls(m, ring, [low, y + 0.2], 'concrete', 0x55585a, [5, 5]);
  walls(m, ring, [y + 0.2, y + 4.6], 'glazing', 0x31373b, [6, 4.4], { fit: true });
  walls(m, ring, [y + 4.6, y + 19.4], 'curtain', 0xeef1f0, [6.4, 4.93], { fit: true });
  walls(m, ring, [y + 19.4, y + 20.6], 'sheet', 0xc9cdcf, [3, 3], { lean: 0.5 });
  deck(m, ring, y + 19.6, 'bitumen', 0x8d8b84);
  // The rotunda at the crossroads.
  const n = 48;
  const round = (r: number): P2[] =>
    Array.from({ length: n }, (_, i) => {
      const a = (i / n) * Math.PI * 2;
      return [ROTUNDA[0] + Math.cos(a) * r, ROTUNDA[1] + Math.sin(a) * r];
    });
  walls(m, round(36.4), [low, y + 4.6], 'glazing', 0x31373b, [6, 4.4]);
  walls(m, round(36.6), [y + 4.6, y + 21.6], 'curtain', 0xcfe6e0, [4.7, 4.25]);
  walls(m, round(37), [y + 21.6, y + 25.2], 'sheet', 0x4a5257, [3, 3.6]);
  deck(m, round(37), y + 25, 'bitumen', 0x6d6c68);
  // The red glass corner, at the far end of the Świętokrzyska front.
  const dir = Math.atan2(99, 159);
  walls(m, plan([1002, -1153.5], 13, 13, dir), [low, y + 22.4], 'curtain', 0xb4262f, [6.5, 4.5], {
    fit: true,
  });
  deck(m, plan([1002, -1153.5], 13, 13, dir), y + 22.4, 'sheet', 0x2b2e30);
  // The multi-storey car park behind: open decks.
  const [px, pz] = LANDMARK_SITES['Parking Galeria Echo'];
  const base = terrain.heightAt(px, pz);
  m.goto(px, pz);
  for (let i = 0; i < 7; i++) {
    walls(
      m,
      plan([px, pz], 91, 75, dir + 0.02),
      [base + i * 3, base + i * 3 + 1.2],
      'concrete',
      0xc9c8c2,
      [5, 5],
    );
    walls(
      m,
      plan([px, pz], 88, 72, dir + 0.02),
      [base + i * 3 + 1.2, base + i * 3 + 3],
      'sheet',
      0x2f3336,
      [5, 5],
    );
  }
  deck(m, plan([px, pz], 91, 75, dir + 0.02), base + 21, 'concrete', 0xb8b6ae);
}

/** The former synagogue (now the State Archives): a plain pale block with tall pilasters. */
function synagogue(m: Masonry, terrain: RealTerrain): void {
  const ring = MAP.outline('Dawna Synagoga');
  const [y, low] = level(terrain, ring);
  const [x, z] = LANDMARK_SITES['Dawna Synagoga'];
  m.goto(x, z);
  walls(m, ring, [low, y + 13.2], 'plaster', 0xe9e7df, [4, 4]);
  walls(m, ring, [y + 13.2, y + 14], 'plaster', 0xf4f2ec, [4, 4], { lean: 0.5 });
  deck(m, ring, y + 13.5, 'bitumen', 0x9a978d);
  // Tall windows between pilasters, on every long wall.
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length];
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (l < 6) return;
    const turn = Math.atan2(q[1] - p[1], q[0] - p[0]);
    const n = Math.floor(l / 2.9);
    for (let k = 0; k < n; k++) {
      const f = (k + 0.5) / n;
      const at: P2 = [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f];
      // A tall window: its frame, two lights with bars across, and a sill.
      m.box(at[0], y + 3.5, at[1], [1.24, 7.2, 0.1], turn, 'plaster', 0xf4f2ec);
      const across: P2 = [(q[0] - p[0]) / l, (q[1] - p[1]) / l];
      for (const u of [-0.27, 0.27])
        for (let h = 0; h < 5; h++) {
          const v: P2 = [at[0] + across[0] * u, at[1] + across[1] * u];
          // (Glass on both faces of the frame: only the outer one is ever seen.)
          for (const out of [0.06, -0.06]) {
            const on = (w: number, up: number) => [
              v[0] + across[0] * w - across[1] * out,
              y + 3.62 + h * 1.4 + up,
              v[1] + across[1] * w + across[0] * out,
            ];
            const w = out > 0 ? 0.24 : -0.24;
            m.face(
              [on(-w, 0), on(w, 0), on(w, 1.32), on(-w, 1.32)],
              [
                [0.31, 0.85],
                [0.33, 0.85],
                [0.33, 0.87],
                [0.31, 0.87],
              ],
              'industrial',
              0xffffff,
            );
          }
        }
      m.box(at[0], y + 3.38, at[1], [1.4, 0.12, 0.3], turn, 'plaster', 0xd9d5ca);
      const e = f + 0.5 / n;
      m.box(
        p[0] + (q[0] - p[0]) * e,
        low - 0.4,
        p[1] + (q[1] - p[1]) * e,
        [0.6, y + 13.2 - low, 0.5],
        turn,
        'plaster',
        0xf4f2ec,
      );
    }
  });
}
