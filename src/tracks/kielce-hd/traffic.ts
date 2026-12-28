import * as THREE from 'three';
import type { FreeGround } from '../real-town/place';
import type { Town } from '../real-town/spec';
import { paint } from '../real-town/textures';
import type { Track } from '../track';
import { CROSSINGS, GIVE_WAY, SIDE_LIGHTS, SIDE_ZEBRAS, STOP, STOPS } from './crossings';
import type { HdMasonry } from './masonry';
import { buildRoadside } from './roadside';

/**
 * What tells the traffic of Kielce where to go: signs at the zebra crossings, traffic lights, and
 * the lines on the streets beside the race.
 */

type P2 = [x: number, z: number];
type P3 = [x: number, y: number, z: number];
/** A point of a thing that faces somebody: to their right, up, and towards them (m). */
export type At = (right: number, up: number, out: number) => P3;

const STEEL = 0x8f979b;
const BLACK = 0x15181a;
/** The pictures of the signs, side by side; the last is plain white, for all that is painted. */
const PICTURES = ['zebra', 'give', 'stop', 'white'] as const;
type Picture = (typeof PICTURES)[number];
const CELL = 128;

/** Things of one square of the map, drawn at once. */
interface Parts {
  pos: number[];
  nor: number[];
  uv: number[];
  col: number[];
  /** How much light it gives off itself; below 0: a sign, grey from behind. */
  glow: number[];
  idx: number[];
}

/** Meshes for what is put down all over the town, one for each square of the map. */
export class Things {
  private readonly parts = new Map<string, Parts>();
  private now?: Parts;
  private readonly colour = new THREE.Color();

  constructor(private readonly cell: number) {}

  goto(x: number, z: number): void {
    const key = `${Math.floor(x / this.cell)},${Math.floor(z / this.cell)}`;
    let p = this.parts.get(key);
    if (!p) this.parts.set(key, (p = { pos: [], nor: [], uv: [], col: [], glow: [], idx: [] }));
    this.now = p;
  }

  /** A flat, convex piece; its corners run anticlockwise for whoever it faces. */
  flat(ring: P3[], hex: number, glow = 0, picture: Picture = 'white', normals?: P3[]): void {
    const p = this.now!;
    const base = p.pos.length / 3;
    const [a, b, d] = ring.map((v) => new THREE.Vector3(...v));
    const n = b.clone().sub(a).cross(d.sub(a)).normalize();
    this.colour.setHex(hex);
    const x0 = PICTURES.indexOf(picture);
    const corners = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ];
    ring.forEach((v, i) => {
      p.pos.push(...v);
      p.nor.push(...(normals?.[i] ?? n.toArray()));
      const [u, w] = picture === 'white' ? [0.5, 0.5] : corners[i];
      p.uv.push((x0 + u) / PICTURES.length, w);
      p.col.push(this.colour.r, this.colour.g, this.colour.b);
      p.glow.push(glow);
    });
    for (let i = 2; i < ring.length; i++) p.idx.push(base, base + i - 1, base + i);
  }

  /** A pipe along a line that is not quite straight up. */
  pipe(line: P3[], r: number, n: number, hex: number): void {
    const points = line.map((v) => new THREE.Vector3(...v));
    const rings = points.map((c, i) => {
      const d = points[Math.min(points.length - 1, i + 1)].clone().sub(points[Math.max(0, i - 1)]);
      const side = new THREE.Vector3(d.z + 1e-3, 0, -d.x).normalize();
      const up = side.clone().cross(d.normalize());
      return Array.from({ length: n + 1 }, (_, k) => {
        const a = (k / n) * Math.PI * 2;
        const v = side.clone().multiplyScalar(Math.cos(a)).addScaledVector(up, -Math.sin(a));
        return { at: v.clone().multiplyScalar(r).add(c).toArray() as P3, v: v.toArray() as P3 };
      });
    });
    for (let i = 0; i + 1 < rings.length; i++)
      for (let k = 0; k < n; k++) {
        const four = [rings[i][k], rings[i][k + 1], rings[i + 1][k + 1], rings[i + 1][k]];
        this.flat(
          four.map((q) => q.at),
          hex,
          0,
          'white',
          four.map((q) => q.v),
        );
      }
  }

  /** A box in front of `at`: from and to, right, up and out. */
  box(at: At, [r0, u0, o0]: P3, [r1, u1, o1]: P3, hex: number): void {
    const face = (...f: P3[]) =>
      this.flat(
        f.map((v) => at(...v)),
        hex,
      );
    face([r0, u0, o1], [r1, u0, o1], [r1, u1, o1], [r0, u1, o1]);
    face([r1, u0, o0], [r0, u0, o0], [r0, u1, o0], [r1, u1, o0]);
    face([r1, u0, o1], [r1, u0, o0], [r1, u1, o0], [r1, u1, o1]);
    face([r0, u0, o0], [r0, u0, o1], [r0, u1, o1], [r0, u1, o0]);
    face([r0, u1, o1], [r1, u1, o1], [r1, u1, o0], [r0, u1, o0]);
    face([r0, u0, o0], [r1, u0, o0], [r1, u0, o1], [r0, u0, o1]);
  }

  /** All that was put down, and starts anew. */
  build(material: THREE.Material, name: string): THREE.Mesh[] {
    const parts = [...this.parts];
    this.parts.clear();
    this.now = undefined;
    return parts.map(([key, p]) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(p.pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(p.nor, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(p.uv, 2));
      g.setAttribute('color', new THREE.Float32BufferAttribute(p.col, 3));
      g.setAttribute('glow', new THREE.Float32BufferAttribute(p.glow, 1));
      g.setIndex(p.idx);
      const mesh = new THREE.Mesh(g, material);
      mesh.name = `${name} ${key}`;
      mesh.receiveShadow = true;
      return mesh;
    });
  }
}

/** Polish signs: D-6 (a crossing), A-7 (give way) and B-20 (stop). */
function drawSigns(c: CanvasRenderingContext2D): void {
  const ring = (points: number[][], fill: string) => {
    c.beginPath();
    for (const [x, y] of points) c.lineTo(x, y);
    c.closePath();
    c.fillStyle = fill;
    c.fill();
  };
  // D-6: somebody walks over a zebra in a white triangle, on blue.
  c.fillStyle = '#ffffff';
  c.beginPath();
  c.roundRect(3, 3, 122, 122, 10);
  c.fill();
  c.fillStyle = '#1550a0';
  c.beginPath();
  c.roundRect(6, 6, 116, 116, 8);
  c.fill();
  ring(
    [
      [64, 16],
      [115, 106],
      [13, 106],
    ],
    '#ffffff',
  );
  c.fillStyle = '#111417';
  for (let k = 0; k < 5; k++) c.fillRect(27 + k * 16, 94, 9, 8);
  c.beginPath();
  c.arc(65, 41, 6, 0, 7);
  c.fill();
  c.strokeStyle = '#111417';
  c.lineCap = c.lineJoin = 'round';
  const limb = (w: number, ...points: number[][]) => {
    c.lineWidth = w;
    c.beginPath();
    for (const [x, y] of points) c.lineTo(x, y);
    c.stroke();
  };
  limb(11, [64, 53], [62, 68]);
  limb(6, [62, 69], [70, 79], [75, 90]);
  limb(6, [61, 69], [58, 80], [47, 89]);
  limb(4.5, [65, 53], [74, 62], [80, 65]);
  limb(4.5, [61, 53], [54, 61], [52, 69]);
  // A-7: a triangle on its tip, yellow in red.
  ring(
    [
      [CELL + 5, 10],
      [CELL + 123, 10],
      [CELL + 64, 114],
    ],
    '#c4161c',
  );
  ring(
    [
      [CELL + 24, 21],
      [CELL + 104, 21],
      [CELL + 64, 92],
    ],
    '#f7c600',
  );
  // B-20.
  const eight = (r: number) =>
    Array.from({ length: 8 }, (_, k) => {
      const a = ((k + 0.5) / 4) * Math.PI;
      return [CELL * 2 + 64 + Math.cos(a) * r, 64 + Math.sin(a) * r];
    });
  ring(eight(63), '#ffffff');
  ring(eight(58), '#c4161c');
  c.fillStyle = '#ffffff';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.font = '700 40px system-ui, sans-serif';
  c.fillText('STOP', CELL * 2 + 64, 67, 98);
  c.fillRect(CELL * 3, 0, CELL, CELL);
}

/** Red, amber and green, lit and not. */
const LENSES = [
  [0xff1408, 0x2c0a08],
  [0xffa010, 0x2d1d08],
  [0x00d868, 0x062a18],
];

/** A head of lights for cars or (with two) for people; `go`: green, else red. */
function head(o: Things, at: At, lights: 2 | 3, go: boolean): void {
  const r = lights === 3 ? 0.14 : 0.095;
  const [wide, tall] = [r * 1.32, r * 2.5];
  o.box(at, [-wide, 0, -0.1], [wide, tall * lights, 0.05], BLACK);
  (lights === 3 ? LENSES : [LENSES[0], LENSES[2]]).forEach((colours, i) => {
    const y = tall * (lights - i - 0.5);
    const lit = go === i > 0 && (i !== 1 || lights === 2);
    const disc = Array.from({ length: 10 }, (_, k) => {
      const a = (k / 10) * Math.PI * 2;
      return at(Math.cos(a) * r, y + Math.sin(a) * r, 0.09);
    });
    o.flat(disc, colours[lit ? 0 : 1], lit ? 0.85 : 0.02);
    // The hood over it.
    const hood = Array.from({ length: 6 }, (_, k) => {
      const a = (k / 5) * Math.PI;
      return [Math.cos(a) * r * 1.1, y + Math.sin(a) * r * 1.1, 0.24 - 0.09 * (k % 5 ? 0 : 1)];
    });
    for (let k = 0; k < 5; k++) {
      const [a, b] = [hood[k], hood[k + 1]];
      const four = [at(a[0], a[1], 0.05), at(a[0], a[1], a[2]), at(b[0], b[1], b[2])];
      four.push(at(b[0], b[1], 0.05));
      o.flat(four, BLACK);
      o.flat([...four].reverse(), BLACK);
    }
  });
}

/** A thing at (x, y, z) that is looked at by whoever comes from (fx, fz). */
const looking =
  ([x, y, z]: P3, [fx, fz]: P2): At =>
  (r, u, out) => [x + fz * r + fx * out, y + u, z - fx * r + fz * out];

/** What all that is made of; on its own, for whatever is at hand here stays as long as it does. */
function signMaterial(map: THREE.Texture): THREE.MeshStandardMaterial {
  const painted = new THREE.MeshStandardMaterial({
    map,
    vertexColors: true,
    alphaTest: 0.5,
    side: THREE.DoubleSide,
    roughness: 0.5,
    metalness: 0.1,
  });
  painted.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute float glow;\nvarying float vGlow;',
      )
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvGlow = glow;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vGlow;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
if (vGlow < -0.5 && !gl_FrontFacing) diffuseColor.rgb = vec3(0.3, 0.32, 0.33);`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * max(0.0, vGlow);',
      );
  };
  return painted;
}

/** Signs, poles and lights, and the lines on the neighbouring streets. */
export function buildTraffic(
  m: HdMasonry,
  t: Track,
  town: Town,
  free: FreeGround,
  ground: (x: number, z: number) => number,
  /** Does a street run over the place (its edge that much further out)? */
  street: (p: P2, more: number) => boolean,
): { meshes: THREE.Mesh[]; textures: THREE.Texture[]; clear: { x: number; z: number }[] } {
  const signs = new Things(320);
  const clear: { x: number; z: number }[] = [];
  const stand = (x: number, z: number) => {
    signs.goto(x, z);
    m.busy.push([x, z, 0.3]);
    clear.push({ x, z });
    return ground(x, z);
  };
  const vacant = (x: number, z: number) =>
    free(x, z, 0.35) && !m.blocked(x, z, 0.3) && !street([x, z], 0.25);

  // --- along the lap: a place beside it, as near `s` as there is one
  const beside = (s: number, side: number) => {
    for (const ds of [0, -1, 1, -2, 2, -3, 3, -4, 4, -5]) {
      const p = t.pointAt(s + ds, side * (t.wallOffset + 0.55));
      if (!vacant(p.x, p.z)) continue;
      const i = Math.round((((s + ds) % t.length) / t.length) * t.n) % t.n;
      const along: P2 = [t.tx[i], t.tz[i]];
      // Towards the middle of the road.
      const c = t.pointAt(s + ds, 0);
      const l = Math.hypot(c.x - p.x, c.z - p.z);
      return { x: p.x, z: p.z, along, inward: [(c.x - p.x) / l, (c.z - p.z) / l] as P2 };
    }
    return null;
  };
  const back = ([x, z]: P2): P2 => [-x, -z];
  const pole = (x: number, y: number, z: number, h: number, r = 0.035) =>
    signs.pipe(
      [
        [x, y - 0.4, z],
        [x + 0.001, y + h, z],
      ],
      r,
      8,
      STEEL,
    );
  const plate = (at: At, size: number, up: number, out: number, picture: Picture) => {
    const r = size / 2;
    signs.flat(
      [at(-r, up - r, out), at(r, up - r, out), at(r, up + r, out), at(-r, up + r, out)],
      0xffffff,
      -1,
      picture,
    );
  };
  for (const [s, lights] of CROSSINGS)
    for (const side of [-1, 1]) {
      const p = beside(s - 3.2, side);
      if (p) {
        const y = stand(p.x, p.z);
        pole(p.x, y, p.z, 3.1);
        // One for each direction, back to back.
        for (const f of [back(p.along), p.along])
          plate(looking([p.x, y, p.z], f), 0.72, 2.72, 0.045, 'zebra');
      }
      const q = lights && beside(s + 2.6, side);
      if (!q) continue;
      const y = stand(q.x, q.z);
      pole(q.x, y, q.z, 3.1, 0.05);
      // Those who wait on the other side see it.
      const at = looking([q.x + q.inward[0] * 0.16, y + 2.3, q.z + q.inward[1] * 0.16], q.inward);
      head(signs, at, 2, false);
    }
  for (const s of STOPS) {
    const right = beside(s, -1);
    if (right) {
      const { x, z, along, inward } = right;
      const y = stand(x, z);
      const out = (d: number, h: number): P3 => [x + inward[0] * d, y + h, z + inward[1] * d];
      signs.pipe([out(0, -0.4), out(0.02, 3), out(0.04, 5.9)], 0.085, 8, STEEL);
      signs.pipe([out(0, 5.6), out(0.5, 6.15), out(1.4, 6.4), out(5.3, 6.55)], 0.06, 7, STEEL);
      const drivers = back(along);
      const over = out(5, 5.35);
      head(signs, looking([over[0], over[1], over[2]], drivers), 3, true);
      head(signs, looking([x - along[0] * 0.2, y + 2.7, z - along[1] * 0.2], drivers), 3, true);
    }
    const left = beside(s, 1);
    if (!left) continue;
    const { x, z, along } = left;
    const y = stand(x, z);
    pole(x, y, z, 3.7, 0.05);
    head(signs, looking([x - along[0] * 0.16, y + 2.6, z - along[1] * 0.16], back(along)), 3, true);
  }

  // --- on the streets beside it
  const roads = new Roads(t, town);
  /** At the right-hand kerb for those who drive over (x, z): where, and which way they go. */
  const kerb = ([x, z]: P2, toLap: boolean) => {
    const on = roads.at(x, z);
    if (!on || on.far > 2) return null;
    let [vx, vz] = on.along;
    // (Streets of one carriageway are drawn either way; the others the way one drives.)
    if ((toLap || on.w < 6.5) && roads.fromLap(x + vx * 8, z + vz * 8) > roads.fromLap(x, z))
      [vx, vz] = [-vx, -vz];
    for (const [side, along] of [
      [1, 0],
      [1, -2],
      [1, 2],
      [-1, 0],
      [-1, -2],
    ]) {
      const d = side * (on.w / 2 + 0.6);
      const p: P2 = [x - vz * d + vx * along, z + vx * d + vz * along];
      if (roads.fromLap(...p) > t.wallOffset + 1 && vacant(...p)) return { p, v: [vx, vz] as P2 };
    }
    return null;
  };
  for (const place of SIDE_LIGHTS) {
    const k = kerb(place, false);
    if (!k) continue;
    const [x, z] = k.p;
    const y = stand(x, z);
    pole(x, y, z, 3.7, 0.05);
    const f = back(k.v);
    head(signs, looking([x + f[0] * 0.16, y + 2.6, z + f[1] * 0.16], f), 3, false);
  }
  for (const [places, picture] of [
    [GIVE_WAY, 'give'],
    [STOP, 'stop'],
  ] as const)
    for (const place of places) {
      const k = kerb(place, true);
      if (!k) continue;
      const [x, z] = k.p;
      const y = stand(x, z);
      pole(x, y, z, 2.9);
      plate(looking([x, y, z], back(k.v)), 0.85, 2.5, 0.045, picture);
    }

  const map = paint(CELL * PICTURES.length, CELL, drawSigns, { repeat: false, fallback: 0xffffff });
  const painted = signMaterial(map);
  const roadside = buildRoadside(m, signs, t, free, ground, street);
  const standing = signs.build(painted, 'traffic');
  for (const o of standing) o.castShadow = true;
  const lines = roads.lines(ground);
  return {
    meshes: [...standing, ...lines, ...roadside.meshes],
    textures: [map, ...roadside.textures],
    clear,
  };
}

/** A piece of a street: from a to b, which way it goes, its width and which street it is of. */
interface Piece {
  a: P2;
  along: P2;
  long: number;
  w: number;
  road: number;
}

/** The streets near the lap, and the lines on them. */
class Roads {
  private static readonly SIDE = 24;
  private readonly pieces = new Map<string, Piece[]>();
  private readonly lap = new Map<string, number[]>();
  private readonly near: { w: number; line: Float32Array }[] = [];

  constructor(
    private readonly t: Track,
    town: Town,
  ) {
    const put = <T>(to: Map<string, T[]>, x: number, z: number, v: T) => {
      const key = this.key(x, z);
      if (!to.has(key)) to.set(key, []);
      const list = to.get(key)!;
      if (list[list.length - 1] !== v) list.push(v);
    };
    for (let i = 0; i < t.n; i++) put(this.lap, t.px[i], t.pz[i], i);
    for (const { kind, width: w, line } of town.map.roads()) {
      if (kind !== 'r' || !this.close(line)) continue;
      this.near.push({ w, line });
      for (let i = 0; i + 3 < line.length; i += 2) {
        const [ax, az, bx, bz] = line.subarray(i, i + 4);
        const long = Math.hypot(bx - ax, bz - az);
        if (long < 0.01) continue;
        const along: P2 = [(bx - ax) / long, (bz - az) / long];
        const piece: Piece = { a: [ax, az], along, long, w, road: this.near.length - 1 };
        for (let u = 0; u <= long + 4; u += 4) {
          const f = Math.min(u, long);
          put(this.pieces, ax + along[0] * f, az + along[1] * f, piece);
        }
      }
    }
  }

  private key(x: number, z: number, dx = 0, dz = 0): string {
    return `${Math.floor(x / Roads.SIDE) + dx},${Math.floor(z / Roads.SIDE) + dz}`;
  }

  private *around<T>(from: Map<string, T[]>, x: number, z: number, n = 1): Iterable<T> {
    for (let i = -n; i <= n; i++)
      for (let k = -n; k <= n; k++) yield* from.get(this.key(x, z, i, k)) ?? [];
  }

  private close(line: Float32Array): boolean {
    for (let i = 0; i < line.length; i += 2)
      for (const _ of this.around(this.lap, line[i], line[i + 1], 4)) return true;
    return false;
  }

  /** How far a place is from the middle of the lap, if it is near it. */
  fromLap(x: number, z: number): number {
    let least = Infinity;
    for (const i of this.around(this.lap, x, z))
      least = Math.min(least, Math.hypot(this.t.px[i] - x, this.t.pz[i] - z));
    return least;
  }

  /** The street that is nearest to a place. */
  at(x: number, z: number): (Piece & { far: number }) | null {
    let best: (Piece & { far: number }) | null = null;
    for (const p of this.around(this.pieces, x, z)) {
      const far = this.off(p, x, z);
      if (!best || far < best.far) best = { ...p, far };
    }
    return best;
  }

  private off({ a, along, long }: Piece, x: number, z: number): number {
    const u = (x - a[0]) * along[0] + (z - a[1]) * along[1];
    const f = Math.max(0, Math.min(long, u));
    return Math.hypot(a[0] + along[0] * f - x, a[1] + along[1] * f - z);
  }

  /** Is the place in a junction, or on the race's own road? */
  private crossed([x, z]: P2, road: number, [vx, vz]: P2): boolean {
    if (this.fromLap(x, z) < this.t.wallOffset + 3.4) return true;
    for (const p of this.around(this.pieces, x, z)) {
      if (p.road === road) continue;
      const parallel = Math.abs(p.along[0] * vx + p.along[1] * vz) > 0.9;
      if (this.off(p, x, z) < (parallel ? p.w / 2 - 0.5 : p.w / 2 + 0.8)) {
        // (Where a street only goes on under another number, its middle does, too.)
        if (parallel && this.near[road].w === p.w) continue;
        return true;
      }
    }
    return false;
  }

  /** Dashes along the middle (P-1), lines at the edges (P-7), and zebra crossings (P-10). */
  lines(ground: (x: number, z: number) => number): THREE.Mesh[] {
    const o = new Things(320);
    const up = 0.045;
    const strip = (a: P2, b: P2, w: number) => {
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const [ox, oz] = [((b[1] - a[1]) / l) * (w / 2), (-(b[0] - a[0]) / l) * (w / 2)];
      const p = ([x, z]: P2, sd: number): P3 => {
        const [u, v] = [x + ox * sd, z + oz * sd];
        return [u, ground(u, v) + up, v];
      };
      o.goto(...a);
      o.flat([p(a, -1), p(b, -1), p(b, 1), p(a, 1)], 0xffffff);
    };
    const zebras = SIDE_ZEBRAS.flatMap(([x, z]) => {
      const on = this.at(x, z);
      if (!on || on.far > 2 || on.w < 5) return [];
      const [vx, vz] = on.along;
      const bars = Math.floor(on.w - 0.4);
      for (let k = 0; k < bars; k++) {
        const d = k - (bars - 1) / 2;
        const [mx, mz] = [x - vz * d, z + vx * d];
        if (this.fromLap(mx, mz) < this.t.wallOffset + 3.4) continue;
        for (const u of [-2, 0])
          strip([mx + vx * u, mz + vz * u], [mx + vx * (u + 2), mz + vz * (u + 2)], 0.5);
      }
      return [{ x, z }];
    });
    const striped = ([x, z]: P2) => zebras.some((q) => Math.hypot(q.x - x, q.z - z) < 5.5);
    this.near.forEach(({ w, line }, road) => {
      if (w < 6) return;
      let run = 0;
      for (let i = 0; i + 3 < line.length; i += 2) {
        const [ax, az, bx, bz] = line.subarray(i, i + 4);
        const long = Math.hypot(bx - ax, bz - az);
        if (long < 0.01) continue;
        const v: P2 = [(bx - ax) / long, (bz - az) / long];
        const at = (u: number, d: number): P2 => [
          ax + v[0] * u - v[1] * d,
          az + v[1] * u + v[0] * d,
        ];
        const clear = (p: P2) => !this.crossed(p, road, v) && !striped(p);
        // Two metres of paint, four without.
        for (let u = (6 - (run % 6)) % 6; u < long; u += 6) {
          const to = Math.min(long, u + 2);
          if (to - u > 0.5 && clear(at(u, 0)) && clear(at(to, 0))) strip(at(u, 0), at(to, 0), 0.13);
        }
        if (w >= 6.5)
          for (const sd of [-1, 1]) {
            const d = sd * (w / 2 - 0.3);
            const n = Math.ceil(long / 3);
            for (let k = 0; k < n; k++) {
              const [p, q] = [at((k / n) * long, d), at(((k + 1) / n) * long, d)];
              if (clear(p) && clear(q)) strip(p, q, 0.13);
            }
          }
        run += long;
      }
    });
    const white = new THREE.MeshLambertMaterial({
      color: 0xdcdcd6,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    return o.build(white, 'lines');
  }
}
