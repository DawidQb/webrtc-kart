import * as THREE from 'three';
import type { TownMap } from '../real-town/map';
import { beam } from '../real-town/masonry';
import { revolve } from '../real-town/place';
import { clipHalf, contains, type P2 } from '../real-town/roof';
import type { Lettering } from '../real-town/spec';
import type { RealTerrain } from '../real-town/terrain';
import type { HdMasonry } from './masonry';
import { CODE } from './materials';
import { WINDOWS } from './names';
import { supporter } from './people';
import { hash, type Rect, type Wall } from './relief';

/**
 * What lies before Galeria Korona: a plaza sunk by a storey, with the golden egg and the lower
 * entrance. A ramp leads down to it from the south, broad steps from the side and from the north,
 * and over it a bridge goes level from the street to the middle entrance; one can walk through
 * under it. The lines are OpenStreetMap's, the looks those of photographs (see the README of
 * scripts/kielce-hd).
 */

/** How far down the plaza lies, and between which z the ramp gets there. */
const DEEP = 4.2;
const [TOP, FOOT] = [-398, -435];
/** From the bridge's paving down to its underside. */
const THICK = 0.85;

/** The top edge of the broad steps, going down. */
const STEPS: [P2, P2] = [
  [219.6, TOP],
  [224.6, -427.6],
];
/** A round terrace between the steps and the egg. */
const TERRACE = { x: 227, z: -432.5, r: 5.2 };
const terrace = Array.from({ length: 15 }, (_, k): P2 => {
  const a = ((110 - k * 11.4) * Math.PI) / 180;
  return [TERRACE.x + Math.cos(a) * TERRACE.r, TERRACE.z + Math.sin(a) * TERRACE.r];
});
/** On from there to the bridge, and along its southern side to the entrance. */
const WEST: P2[] = [
  [232, -446.4],
  [233, -456.8],
];
const BRIDGE: P2[] = [
  [233, -456.8],
  [239, -459.9],
  [245, -462.5],
  [250.8, -464.2],
  [256.6, -465.3],
  [261, -465.6],
];
/** Along its northern side, back from the entrance. */
const NORTH_SIDE: P2[] = [
  [261, -473.9],
  [256.8, -473.4],
  [252.8, -474],
  [249.7, -475.4],
  [246.6, -477.9],
];
/** The wall under its street end. */
const BELOW: P2[] = [
  [233, -456.8],
  [240.2, -469.4],
  [246.6, -477.9],
];
const BRIDGED: P2[] = [...BRIDGE, ...NORTH_SIDE, BELOW[1]];

/** The northern steps, as wide as the place is there: their top edge, how far they go, which way. */
const NORTH_TOP: [P2, P2] = [
  [241.4, -491.4],
  [254.2, -497],
];
const NORTH_RUN = 14.45;
const NORTH_WAY: P2 = [0.401, 0.916];
/** The wall on the street's side of them, going up. */
const NORTH_WALL: P2[] = [
  [246.6, -477.9],
  [244.3, -481.4],
  [242.4, -485],
  [241.3, -488.4],
  NORTH_TOP[0],
];
/** The foot of the northern drum, down along the steps. */
const NORTH_DRUM: P2[] = [
  NORTH_TOP[1],
  [254.6, -493.7],
  [255.4, -490.9],
  [256.6, -488.2],
  [259, -485.5],
  [261, -484.2],
];
/** The glass front between the drums, and the foot of the southern one where it is in the open. */
const DRUM: P2[] = [
  [261, -484.2],
  [261, -463.5],
  [258, -462.7],
  [253.1, -460.5],
  [250.9, -459],
  [249.2, -457.3],
];
/** The long stone wall that keeps the hedge, down the eastern side of the ramp. */
const WALL: P2[] = [
  [248.4, -456],
  [246.2, -457.4],
  [243, -451],
  [240.6, -443.5],
  [239.8, -429],
  [239.6, -426],
  [229.8, TOP],
];
const EGG: P2 = [237, -438.4];

/** Where the ground is open to the sky, going round it with the hole on the right. */
const SOUTH: P2[] = [...STEPS, ...terrace, ...WEST, ...BRIDGE.slice(1), ...DRUM.slice(1), ...WALL];
const NORTH: P2[] = [...NORTH_WALL, ...NORTH_DRUM, ...NORTH_SIDE.slice(0, -1)];
export const HOLES: P2[][] = [SOUTH, NORTH];
/** All of the lower level up to the northern steps, that under the bridge too. */
const LOWER: P2[] = [...STEPS, ...terrace, ...WEST, ...BELOW.slice(1), ...DRUM, ...WALL];

/** The paving round it: from the street's green strip to the drums. */
const PLAZA: P2[] = [
  [219, -395],
  [223.8, -407],
  [224, -415],
  [221, -420],
  [213, -426],
  [213, -430],
  [229, -482],
  [234, -492],
  [240, -506],
  [256, -507],
  [266, -484],
  [266, -464],
  [250, -457],
  [247, -445],
  [247, -436],
  [240, -427],
  [231, -399],
  [226, -394],
];

type Ground = ReturnType<TownMap['ground']>;
export const koronaGround = (): Ground => [{ kind: 'z', ring: Float32Array.from(PLAZA.flat()) }];

/** The map's trees without those that stand where it has been dug or paved, here or there. */
export function withoutPlaza(map: TownMap, other: P2[]): ReturnType<TownMap['trees']> {
  const { count, pos, kind, size } = map.trees();
  const keep = Array.from({ length: count }, (_, i) => i).filter(
    (i) => ![PLAZA, other].some((o) => contains(o, [pos[i * 2], pos[i * 2 + 1]])),
  );
  return {
    count: keep.length,
    pos: Float32Array.from(keep.flatMap((i) => [pos[i * 2], pos[i * 2 + 1]])),
    kind: Uint8Array.from(keep, (i) => kind[i]),
    size: Uint8Array.from(keep, (i) => size[i]),
  };
}

const lettering = (text: string, [x, z]: P2, up: number, w: number, h: number): Lettering => ({
  x,
  z,
  up,
  ground: [250, -470],
  face: [-0.998, 0.06],
  w,
  h,
  fg: '#ffffff',
  text,
});
/** The name stands right over the entrance, not high up. */
export const koronaLetters = (all: Lettering[]): Lettering[] => [
  ...all.filter((l) => l.text !== 'KORONA'),
  lettering('KORONA', [260.6, -472.6], 6, 11.5, 2.4),
  lettering('GALERIA KIELCE', [260.6, -472.6], 4.75, 9.5, 0.95),
  lettering('WEJŚCIE', [260.68, -475.2], -1.68, 3.4, 0.45),
];

const down = (z: number) => DEEP * Math.min(1, Math.max(0, (TOP - z) / (TOP - FOOT)));
const [STONE, RIB] = [0x6f7276, 0x7d8085];
const WHITE = 0xe6e3db;
const STEEL = 0x4c5356;
const PALE = 0xb4b9bb;
const pane = (w: 'glassDoor') => CODE.window(WINDOWS.indexOf(w));

/** An outline in triangles, each of them facing up. */
function triangles(ring: P2[]): P2[][] {
  const v = ring.map(([x, z]) => new THREE.Vector2(x, z));
  return THREE.ShapeUtils.triangulateShape(v, []).map((t) => {
    const [a, b, c] = t.map((i) => ring[i]);
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
    return area > 0 ? [a, c, b] : [a, b, c];
  });
}

/** The floor of the lower level, for the ground's own material; darker where the bridge is above. */
export function koronaFloor(terrain: RealTerrain, material: THREE.Material): THREE.Mesh {
  const pos: number[] = [];
  const shade: number[] = [];
  // Cut into strips, so that the ramp may bend and the light may fade.
  for (let z = -486; z < TOP; z += 2) {
    const strip = clipHalf(clipHalf(LOWER, 0, 1, -z), 0, -1, z + 2);
    if (strip.length < 3) continue;
    for (const [x, y] of triangles(strip).flat()) {
      pos.push(x, terrain.heightAt(x, y) - down(y), y);
      const lit = contains(BRIDGED, [x, y]) ? 0.42 : y < -440 ? 0.85 : 1;
      shade.push(lit, lit, lit);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(shade, 3));
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, material);
  mesh.name = 'korona floor';
  mesh.receiveShadow = true;
  return mesh;
}

/** Everything round the hole and in it. */
export function koronaPlaza(m: HdMasonry, terrain: RealTerrain): void {
  const level = (x: number, z: number) => terrain.heightAt(x, z);
  /** The level of the street and of the bridge. */
  const y = level(233, -440);
  const floor = (x: number, z: number) => level(x, z) - down(z);
  m.goto(240, -450, true);
  /** Walls along a line with the hole on its right, from under the floor up to `top`. */
  const along = (line: P2[], top: number, hex: number, dress: (w: Wall, foot: number) => void) => {
    for (let i = 0; i + 1 < line.length; i++) {
      const [a, b] = [line[i], line[i + 1]];
      const foot = Math.min(floor(...a), floor(...b)) - 0.2;
      const w = m.wall([a[0], foot, a[1]], b, y + top - foot, hex);
      dress(w, foot);
    }
  };
  const smooth = CODE.render;

  // The dark stone in courses, every other one standing out by a finger.
  const courses = (w: Wall) => {
    w.panel([0, 0, w.length, w.height], 0, CODE.material('concrete'), STONE, 0.8);
    for (let h = 0.1; h + 0.1 < w.height - 0.12; h += 0.24)
      w.block([0, h, w.length, h + 0.11], 0.035, RIB, {
        code: CODE.material('concrete'),
        ends: false,
      });
    w.block([-0.05, w.height - 0.12, w.length + 0.05, w.height], 0.08, 0x8d9094, { back: -0.35 });
  };
  along(WALL, 0.65, STONE, courses);
  along([terrace.at(-1)!, ...WEST], 0.12, STONE, courses);
  along(NORTH_WALL, 0.12, STONE, courses);
  along(terrace, 0.12, WHITE, (w) => {
    w.panel([0, 0, w.length, w.height], 0, smooth, WHITE);
    w.block([-0.02, w.height - 0.3, w.length + 0.02, w.height], 0.07, WHITE, { code: smooth });
  });
  along(BELOW, -THICK + 0.05, 0xb9b6ae, (w) =>
    w.panel([0, 0, w.length, w.height], 0, smooth, 0xb9b6ae, 0.6),
  );

  // Shop windows below as above, and the edge of the floor between them.
  for (const line of [DRUM, NORTH_DRUM])
    along(line, 0, 0x31373b, (w) => {
      glazed(w, [0, 0, w.length, w.height - 0.9], 0.06);
      w.block([0, w.height - 0.95, w.length, w.height + 0.04], 0.12, 0x34383b, {
        code: CODE.paint,
      });
    });

  // The bridge: its edges, what is seen from under it, and what it rests on.
  for (const line of [BRIDGE, NORTH_SIDE])
    for (let i = 0; i + 1 < line.length; i++) {
      const [a, b] = [line[i], line[i + 1]];
      const w = m.wall([a[0], y - THICK, a[1]], b, THICK, PALE);
      w.block([0, 0, w.length, THICK + 0.1], 0.06, PALE, { code: smooth, back: -0.3 });
    }
  for (const [a, b, c] of triangles(BRIDGED))
    m.face(
      [a, c, b].map(([x, z]) => [x, y - THICK, z]),
      [
        [0, 0],
        [1, 0],
        [1, 1],
      ],
      'concrete',
      0x9d9b95,
    );
  for (const [x, z] of PILLARS)
    revolve(
      m,
      [x, z],
      floor(x, z),
      [
        [0.36, -0.1],
        [0.36, DEEP - THICK + 0.05],
      ],
      14,
      'concrete',
      0x8b8a86,
    );

  entrance(m, y - DEEP, [-480, -470.4], DEEP - THICK, 0.05);
  entrance(m, y, [-473.6, -465.9], 3.7, 1.5);
  steps(m, y, floor);
  const stairs = northSteps(m, level);
  railing(m, [STEPS[1], ...terrace, ...WEST, ...BRIDGE.slice(1)], y + 0.12);
  railing(m, [...NORTH_SIDE.slice(0, -1), ...NORTH_WALL], y + 0.12);
  fence(m, WALL, y + 0.65);
  egg(m, floor(...EGG));

  // Folded sunshades of the café down there, and people going in and out.
  m.lacquer = true;
  for (const [x, z] of [
    [242.4, -455.3],
    [240, -452.4],
    [245, -459.2],
    [237.6, -454.6],
  ]) {
    const f = floor(x, z);
    revolve(m, [x, z], f, SHADE, 5, 'plaster', 0xf0ece0);
    m.box(x, f, z, [0.7, 0.12, 0.7], 0.3, 'plaster', 0x55595b);
  }
  m.lacquer = false;
  for (const [x, z, yaw, high] of PEOPLE) {
    const chance = [1, 2, 3, 4].map((k) => hash(Math.round(x * 7), Math.round(z * 7), k));
    const foot = high ? level(x, z) : floor(x, z);
    supporter(m, [x, foot, z], yaw, chance as [number, number, number, number]);
  }
  for (const [across, down, yaw] of CLIMBERS) {
    const [x, h, z] = stairs(across, down);
    const chance = [1, 2, 3, 4].map((k) => hash(Math.round(across * 7), Math.round(down * 7), k));
    supporter(m, [x, h, z], yaw, chance as [number, number, number, number]);
  }
}

/** Round pillars under the bridge, beside the way through. */
const PILLARS: P2[] = [
  [256.4, -468.6],
  [246.2, -471.6],
];

/** A sunshade tied up for the night. */
const SHADE: [r: number, h: number][] = [
  [0.03, 0],
  [0.03, 0.95],
  [0.24, 1],
  [0.2, 1.5],
  [0.15, 1.6],
  [0.13, 2.2],
  [0.03, 2.75],
];
const PEOPLE: [x: number, z: number, yaw: number, high?: true][] = [
  [235.2, -449.6, 0.4],
  [235.9, -449.1, 3.4],
  [250.4, -468.2, 1.6],
  [234.6, -424.3, 2.9],
  [235.3, -424.6, 2.9],
  [241.2, -447.6, 5.2],
  [252.4, -470.2, 1.5, true],
  [252.6, -471.1, 1.5, true],
  [244.2, -472.4, 4.6, true],
  [229.4, -431.6, 1.8, true],
];
/** On the northern steps: how far from the wall, how far down, looking where. */
const CLIMBERS: [across: number, down: number, yaw: number][] = [
  [5.2, 4.4, 3.5],
  [6.1, 4.6, 3.6],
  [3.4, 10.9, 0.4],
];

/** A front of dark glass, one pane high. */
const glazed = (w: Wall, at: Rect, out: number) =>
  w.panel(at, out, CODE.glazing, 0x31373b, 1, [0, 1, (at[2] - at[0]) / 6, 0]);

/** Doors under a canopy in the glass front, `out` metres before it: from z0 to z1, facing west. */
function entrance(
  m: HdMasonry,
  y: number,
  [z0, z1]: [number, number],
  h: number,
  out: number,
): void {
  const x = 260.95 - out;
  const w = m.wall([x, y, z0], [x, z1], h, STEEL);
  const l = w.length;
  const paint = { code: CODE.paint };
  if (out > 0.5) {
    // A porch of glass with a flat roof.
    for (const [a, b] of [
      [[261.2, z0] as P2, [x, z0] as P2],
      [[x, z1] as P2, [261.2, z1] as P2],
    ]) {
      const s = m.wall([a[0], y, a[1]], b, h, STEEL);
      glazed(s, [0, 0, s.length, h], 0);
    }
    m.box(x + out / 2, y + h - 0.05, (z0 + z1) / 2, [out + 1.1, 0.28, l + 0.7], 0, 'sheet', STEEL);
  }
  glazed(w, [0, 0, l, h], 0);
  // Four pairs of doors in the middle, the lit hall behind them.
  const [n, dw, dh] = [4, 1.75, 2.35];
  const from = (l - n * dw) / 2;
  for (let k = 0; k < n; k++) {
    const u = from + k * dw;
    w.panel([u + 0.05, 0.05, u + dw - 0.05, dh], 0.03, pane('glassDoor'), 0xffffff);
    w.block([u - 0.04, 0, u + 0.04, dh], 0.09, STEEL, paint);
  }
  w.block([from + n * dw - 0.04, 0, from + n * dw + 0.04, dh], 0.09, STEEL, paint);
  w.block([from - 0.3, dh, from + n * dw + 0.3, Math.min(h, dh + 0.75)], 0.16, 0x23272a, paint);
}

const [TREAD, RISE] = [0.36, 0.16];

/** Steps along the whole ramp: the further down it is, the more of them show. */
function steps(m: HdMasonry, y: number, floor: (x: number, z: number) => number): void {
  const [[ax, az], [bx, bz]] = STEPS;
  const l = Math.hypot(bx - ax, bz - az);
  const [ex, ez] = [(bx - ax) / l, (bz - az) / l];
  const code = CODE.material('concrete');
  const put = m.here();
  // (On past their end: the terrace stands before that.)
  const end = l + 4.4;
  const at = (u: number, out: number, h: number) => [
    ax + ex * u - ez * out,
    y + h,
    az + ez * u + ex * out,
  ];
  const n = Math.ceil(DEEP / RISE) - 1;
  for (let k = 0; k < n; k++) {
    const [o0, o1] = [k * TREAD, (k + 1) * TREAD];
    const [h0, h1] = [-k * RISE, -(k + 1) * RISE];
    // From where the ramp has sunk below the step.
    let u = 0;
    while (u < end && floor(at(u, o1, 0)[0], at(u, o1, 0)[2]) > y + h1 + RISE) u += 0.5;
    if (u >= end) break;
    const uv = (d: number) => [
      [0, 0],
      [(end - u) / 2.7, 0],
      [(end - u) / 2.7, d / 2.7],
      [0, d / 2.7],
    ];
    const stop = k * TREAD > TERRACE.r + 1.3 ? l : end;
    put(
      [at(u, o0, h1), at(stop, o0, h1), at(stop, o0, h0), at(u, o0, h0)],
      uv(RISE),
      code,
      0xc9c6bf,
    );
    put([at(u, o0, h1), at(u, o1, h1), at(stop, o1, h1), at(stop, o0, h1)], uv(TREAD), code, WHITE);
    // Their far ends.
    put(
      [at(stop, o1, -DEEP), at(stop, o0, -DEEP), at(stop, o0, h1), at(stop, o1, h1)],
      uv(1),
      code,
      WHITE,
    );
  }
}

/**
 * The steps on the other side of the bridge: three flights between the wall and the drum. Gives
 * the place that many metres from the wall along the top edge, and that many down the steps.
 */
function northSteps(
  m: HdMasonry,
  level: (x: number, z: number) => number,
): (across: number, down: number) => [number, number, number] {
  const [[ax, az], [bx, bz]] = NORTH_TOP;
  const [nx, nz] = NORTH_WAY;
  const [ex, ez] = [nz, -nx];
  const at = (across: number, out: number): P2 => [
    ax + ex * across + nx * out,
    az + ez * across + nz * out,
  ];
  const top = Math.max(level(ax, az), level(bx, bz));
  const drop = top - (level(...at(6, NORTH_RUN)) - DEEP);
  const [FLIGHTS, EACH] = [3, 9];
  const rise = drop / (FLIGHTS * EACH);
  const landing = (NORTH_RUN - FLIGHTS * (EACH - 1) * TREAD) / (FLIGHTS - 1);
  /** Where each step begins, and then the foot of the last. */
  const edges = Array.from(
    { length: FLIGHTS * EACH },
    (_, k) => k * TREAD + Math.floor(k / EACH) * (landing - TREAD),
  );
  const height = (out: number) => top - rise * edges.filter((o) => o <= out + 1e-6).length;
  const put = m.here();
  const code = CODE.material('concrete');
  const far = -(nx * ax + nz * az);
  edges.forEach((o0, k) => {
    const h = top - (k + 1) * rise;
    // From wall to drum, as far as the place is wide just here.
    const line = clipHalf(clipHalf(NORTH, nx, nz, far - o0), -nx, -nz, o0 - far + 0.01);
    const across = line.map(([x, z]) => (x - ax) * ex + (z - az) * ez);
    const [l, r] = [at(Math.min(...across), o0), at(Math.max(...across), o0)];
    const wide = (Math.max(...across) - Math.min(...across)) / 2.7;
    put(
      [
        [l[0], h, l[1]],
        [r[0], h, r[1]],
        [r[0], h + rise, r[1]],
        [l[0], h + rise, l[1]],
      ],
      [
        [0, 0],
        [wide, 0],
        [wide, rise / 2.7],
        [0, rise / 2.7],
      ],
      code,
      0xa39f96,
    );
    if (k + 1 === edges.length) return;
    const tread = clipHalf(clipHalf(NORTH, nx, nz, far - o0), -nx, -nz, edges[k + 1] - far);
    for (const t of triangles(tread))
      put(
        t.map(([x, z]) => [x, h, z]),
        t.map(([x, z]) => [x / 2.7, z / 2.7]),
        code,
        0xc2bdb2,
      );
  });
  // The kerb they begin with, and two rails to hold on to, level over the landings.
  const curb = top - 0.04;
  beam(m, [ax, curb, az], [bx, curb, bz], [0.4, 0.1], 'concrete', WHITE);
  m.lacquer = true;
  const bends = Array.from({ length: FLIGHTS }, (_, f) => {
    const o = f * ((EACH - 1) * TREAD + landing);
    return [o, o + (EACH - 1) * TREAD];
  }).flat();
  for (const across of [1, 9]) {
    const posts = bends.map((o, i) => {
      const [x, z] = at(across, i ? o : o - 0.25);
      return [x, i ? height(o) : top, z];
    });
    posts.forEach(([x, h, z], i) => {
      m.box(x, h, z, [0.05, 0.98, 0.05], 0, 'sheet', 0xc3c8ca);
      const next = posts[i + 1];
      if (next)
        beam(
          m,
          [x, h + 0.98, z],
          [next[0], next[1] + 0.98, next[2]],
          [0.06, 0.05],
          'sheet',
          0xc3c8ca,
        );
    });
  }
  m.lacquer = false;
  return (across, out) => {
    const [x, z] = at(across, out);
    return [x, height(out), z];
  };
}

/** Points every `gap` metres along a line. */
function* paced(line: P2[], gap: number): Generator<{ p: P2; e: P2 }> {
  let left = 0;
  for (let i = 0; i + 1 < line.length; i++) {
    const [a, b] = [line[i], line[i + 1]];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const e: P2 = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    let u = left;
    for (; u < l; u += gap) yield { p: [a[0] + e[0] * u, a[1] + e[1] * u], e };
    left = u - l;
  }
}

/** A balustrade of close flat bars under a broad rail. */
function railing(m: HdMasonry, line: P2[], y: number): void {
  m.lacquer = true;
  for (let i = 0; i + 1 < line.length; i++) {
    const [a, b] = [line[i], line[i + 1]];
    beam(m, [a[0], y + 1.08, a[1]], [b[0], y + 1.08, b[1]], [0.14, 0.05], 'plaster', STEEL);
    beam(m, [a[0], y + 0.1, a[1]], [b[0], y + 0.1, b[1]], [0.05, 0.04], 'plaster', STEEL);
  }
  for (const { p, e } of paced(line, 0.13))
    m.box(p[0], y + 0.1, p[1], [0.012, 0.98, 0.05], Math.atan2(e[1], e[0]), 'plaster', STEEL);
  m.lacquer = false;
}

/** The taller fence on the stone wall, with a clipped hedge behind it. */
function fence(m: HdMasonry, line: P2[], y: number): void {
  m.lacquer = true;
  const back = 0.18;
  const set = ({ p, e }: { p: P2; e: P2 }, out: number): P2 => [
    p[0] + e[1] * out,
    p[1] - e[0] * out,
  ];
  for (const s of paced(line, 0.17)) {
    const [x, z] = set(s, back);
    m.box(x, y, z, [0.05, 1.55, 0.015], Math.atan2(s.e[1], s.e[0]), 'plaster', PALE);
  }
  for (const s of paced(line, 2.9)) {
    const [x, z] = set(s, back + 0.05);
    m.box(x, y - 0.1, z, [0.09, 1.72, 0.09], Math.atan2(s.e[1], s.e[0]), 'plaster', PALE);
  }
  for (let i = 0; i + 1 < line.length; i++) {
    const [a, b] = [line[i], line[i + 1]];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const e: P2 = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    for (const h of [0.2, 1.35]) {
      const [q, r] = [set({ p: a, e }, back + 0.03), set({ p: b, e }, back + 0.03)];
      beam(m, [q[0], y + h, q[1]], [r[0], y + h, r[1]], [0.03, 0.05], 'plaster', PALE);
    }
  }
  m.lacquer = false;
  let k = 0;
  for (const s of paced(line, 0.75)) {
    const [x, z] = set(s, 0.95 + hash(k, 5) * 0.2);
    const tall = 2 + hash(k, 7) * 0.45;
    // (Always one of the green ones.)
    const look = (0.35 + 0.6 * hash(k++, 9)) / 13;
    m.shrubs.push({ at: [x, y - 0.75, z], wide: 1.05, tall, look });
  }
}

/** The "Embrio" on two round steps: a golden egg leaning over towards the bridge. */
function egg(m: HdMasonry, y: number): void {
  const [x, z] = EGG;
  const foot: [number, number][] = [
    [3.3, -0.1],
    [3.3, 0.17],
    [2.75, 0.17],
    [2.75, 0.34],
    [0, 0.34],
  ];
  revolve(m, [x, z], y, foot, 28, 'concrete', WHITE);
  const [K, N] = [28, 48];
  const [R, H, LEAN] = [2.05, 3.15, 0.5];
  const at = (k: number, i: number) => {
    const [q, a] = [(k / K - 0.5) * Math.PI, (i / N) * Math.PI * 2];
    // Fuller below the middle than above it.
    const r = Math.cos(q) * R * (1 - 0.12 * Math.sin(q));
    const h = Math.sin(q) * H;
    return [x + Math.cos(a) * r, y + 0.2 + H + h, z + Math.sin(a) * r - h * LEAN];
  };
  m.lacquer = true;
  for (let k = 0; k < K; k++)
    for (let i = 0; i < N; i++)
      m.face(
        [at(k, i + 1), at(k, i), at(k + 1, i), at(k + 1, i + 1)],
        [
          [0, 0],
          [0.1, 0],
          [0.1, 0.1],
          [0, 0.1],
        ],
        'plaster',
        0xcfb783,
      );
  m.lacquer = false;
}
