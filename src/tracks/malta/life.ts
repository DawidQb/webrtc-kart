import * as THREE from 'three';
import { mulberry32 } from '../../util/rng';
import { Kit } from '../kit';
import { Soup } from '../soup';
import type { Terrain } from '../terrain';
import type { Track } from '../track';
import { flat } from '../track-mesh';
import { ARCH, FALL, GUNS, rocket, RUBBLE, SHOW, type Day } from './day';
import { inland, kindAt } from './land';
import { pick, STONE } from './houses';
import { boulder } from './sights';

const m = new THREE.Matrix4();
const q = new THREE.Quaternion();
const e = new THREE.Euler();
const v = new THREE.Vector3();
const sc = new THREE.Vector3();
const c = new THREE.Color();

interface Spot {
  x: number;
  y: number;
  z: number;
  ry: number;
  scale?: number;
  /** Its size along each axis, if not the same. */
  size?: THREE.Vector3;
  hex?: number;
}

const put = (im: THREE.InstancedMesh, i: number, s: Spot, dy = 0, rx = 0, rz = 0) => {
  q.setFromEuler(e.set(rx, s.ry, rz, 'YXZ'));
  im.setMatrixAt(i, m.compose(v.set(s.x, s.y + dy, s.z), q, s.size ?? sc.setScalar(s.scale ?? 1)));
};

/** Many copies of a thing that stands still, by squares of the map, so that few are drawn. */
function standing(
  name: string,
  geo: THREE.BufferGeometry,
  spots: Spot[],
  shadow = true,
  material?: THREE.Material,
) {
  const SQUARE = 270;
  const squares = new Map<string, Spot[]>();
  for (const s of spots) {
    const key = `${Math.floor(s.x / SQUARE)},${Math.floor(s.z / SQUARE)}`;
    const list = squares.get(key);
    if (list) list.push(s);
    else squares.set(key, [s]);
  }
  return [...squares.values()].map((list) => many(name, geo, list, shadow, material));
}

/** Many copies of one thing. */
export function many(
  name: string,
  geo: THREE.BufferGeometry,
  spots: Spot[],
  shadow = true,
  material: THREE.Material = flat({ side: THREE.DoubleSide }),
): THREE.InstancedMesh {
  const im = new THREE.InstancedMesh(geo, material, spots.length);
  im.name = name;
  spots.forEach((s, i) => {
    put(im, i, s);
    if (s.hex !== undefined) im.setColorAt(i, c.setHex(s.hex));
  });
  im.castShadow = shadow;
  im.receiveShadow = true;
  im.computeBoundingSphere();
  return im;
}

const shape = (build: (k: Kit) => void): THREE.BufferGeometry => {
  const k = new Kit();
  build(k);
  return k.build(flat()).geometry;
};

// --- the Azure Window ---

interface Piece {
  mesh: THREE.Mesh;
  from: THREE.Vector3;
  /** When it breaks loose (s after the fall begins). */
  delay: number;
  spin: THREE.Vector3;
  /** Sideways speed (m/s). */
  drift: number;
  /** Height at which it is gone: under water, or broken up on the road. */
  end: number;
}

const G = 14;

/**
 * The arch as it stood: a level slab of rock from the cliff to a pillar that overhung its foot,
 * with a deep crack under the slab on the seaward side. Seen from the road, the sea is at +x.
 */
function standingArch(): THREE.BufferGeometry {
  const { height: h, clear, pillar, half, cliff, depth } = ARCH;
  const [out, foot] = [pillar + half, pillar - half * 0.62];
  const o: [number, number][] = [
    [cliff - 4, h + 2.2],
    [cliff + 4, h + 1.2],
    [2, h + 0.4],
    [pillar - 5, h],
    [out + 1.2, h - 0.8],
    [out + 1.6, h - 5.6],
    [out - 1.4, h - 6.2],
    [out - 1.4, h - 6.7],
    [out + 2, h - 7.3],
    [out + 1, h - 13],
    [out - 2.2, 4],
    [out - 3.4, 0.6],
    [out - 4.6, -7],
    [foot, -7],
    [foot + 0.8, 1],
    [foot - 1.4, 8],
    [foot - 1.8, clear - 5.4],
    [foot - 4.6, clear - 1.2],
    [2.6, clear + 0.8],
    [-3, clear],
    [cliff + 3.6, clear - 2.6],
    [cliff + 1.4, clear - 7],
    [cliff - 0.4, 6],
    [cliff - 0.6, -7],
    [cliff - 4, -7],
  ];
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(o.map(([x, y]) => new THREE.Vector2(x, y))), {
    depth,
    steps: 3,
    bevelEnabled: false,
  }).translate(0, 0, -depth / 2);
  const p = g.getAttribute('position');
  const rnd = mulberry32(2017);
  const moved = new Map<string, number[]>();
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const key = `${x.toFixed(2)},${y.toFixed(2)},${z.toFixed(2)}`;
    let d = moved.get(key);
    if (!d) moved.set(key, (d = [(rnd() - 0.5) * 1.1, (rnd() - 0.5) * 0.9, (rnd() - 0.5) * 2.6]));
    p.setXYZ(i, x + d[0], y + d[1], z + d[2]);
  }
  return g;
}

/** The arch over the road at Dwejra: whole until the last lap, then rubble. */
export class AzureWindow {
  readonly group = new THREE.Group();
  /** The arch in one piece, as long as it stands. */
  private readonly whole: THREE.Mesh;
  private readonly pieces: Piece[] = [];
  private readonly rubble: { mesh: THREE.Mesh; y: number; r: number; delay: number }[] = [];
  private readonly dust: THREE.InstancedMesh;
  private readonly puffs: { x: number; z: number; at: number; r: number; white: boolean }[] = [];

  constructor(t: Track, day: Day) {
    const s = day.at.window;
    const o = t.pointAt(s);
    this.group.name = 'azure window';
    this.group.position.set(o.x, 0, o.z);
    this.group.rotation.y = o.yaw;
    const rock = flat();
    const add = (geo: THREE.BufferGeometry, hex: number) => {
      const k = new Kit();
      k.add(geo, hex);
      const mesh = k.build(rock);
      this.group.add(mesh);
      return mesh;
    };
    const { height, clear, pillar, half, cliff, depth } = ARCH;
    this.whole = add(standingArch(), 0xd8c08d);
    this.whole.name = 'arch';
    // The pillar: heavier at the top than at its foot, which the sea has eaten away.
    const levels: [w: number, h: number, hex: number][] = [
      [half * 1.5, 9, 0xbfa777],
      [half * 1.95, 8.5, 0xcdb482],
      [half * 2.35, 10, 0xdac392],
    ];
    let y = -7;
    levels.forEach(([w, h, hex], i) => {
      const mesh = add(boulder(w, h + 2.4, depth * (0.95 + i * 0.1), 60 + i, 0.07), hex);
      this.pieces.push({
        mesh,
        from: new THREE.Vector3(pillar + (i - 1) * -0.6, y + h / 2, 0),
        delay: 0.1 + i * 0.16,
        spin: new THREE.Vector3(0.1, 0, -0.35 - i * 0.12),
        drift: 1.5 + i,
        end: -18,
      });
      y += h;
    });
    // The span, from the pillar to the cliff.
    const from = pillar + half + 1.5;
    const n = 6;
    const w = (from - cliff + 3) / n;
    for (let i = 0; i < n; i++) {
      const x = from - (i + 0.5) * w;
      // Thinnest in the middle.
      const thick = height - clear + [0.6, 0.6, 3.2, 0, 0.6, 4.4][i];
      const mesh = add(
        boulder(w + 2.6, thick, depth * (1 + (i % 3) * 0.06), 70 + i, 0.045),
        i % 2 ? 0xdcc492 : 0xd3ba86,
      );
      const overRoad = Math.abs(x) < t.wallOffset + 5;
      this.pieces.push({
        mesh,
        from: new THREE.Vector3(x, height - thick / 2, 0),
        delay: 0.45 + i * 0.13,
        spin: new THREE.Vector3((i % 2 ? 1 : -1) * 0.25, 0.1, 0.5 - i * 0.2),
        drift: 1.2,
        end: overRoad ? o.y + thick * 0.3 : -14,
      });
    }
    // The cliff it grew from: this stays.
    const steps: [number, number, number, number][] = [
      [cliff - 8, height + 5, 17, 24],
      [cliff - 21, height - 1, 18, 30],
      [cliff - 6.5, height * 0.62, 12, 34],
      [cliff - 33, height * 0.62, 17, 34],
    ];
    steps.forEach(([x, h, wide, deep], i) => {
      const mesh = add(boulder(wide, h + 8, deep, 90 + i, 0.07), i % 2 ? 0xcfb682 : 0xd8c08d);
      mesh.position.set(x, h / 2 - 5, 0);
    });
    // Boulders that end up on the road (as the race's rules have them), and in the sea.
    const land = FALL * 0.72;
    const drop = (ds: number, d: number, r: number, ground: number, seed: number) => {
      const mesh = add(boulder(r * 2.2, r * 1.9, r * 2.2, seed, 0.2), 0xd6bd8a);
      const p = t.pointAt(s + ds, d);
      const local = this.group.worldToLocal(new THREE.Vector3(p.x, 0, p.z));
      mesh.position.copy(local);
      mesh.rotation.y = seed;
      const high = 23 - ground;
      this.rubble.push({ mesh, y: ground, r, delay: land - Math.sqrt((2 * high) / G) });
    };
    this.group.updateMatrixWorld(true);
    RUBBLE.forEach(([ds, d, r], i) => drop(ds, d, r, t.pointAt(s + ds).y + r * 0.75, 20 + i));
    for (let i = 0; i < 9; i++)
      drop(-9 + ((i * 7) % 19), 13 + ((i * 5) % 17), 1.4 + (i % 3) * 0.9, 0.2, 40 + i);
    const rnd = mulberry32(8);
    for (let i = 0; i < 54; i++) {
      const sea = i % 3 !== 0;
      this.puffs.push({
        x: sea ? 11 + rnd() * 20 : -8 + rnd() * 18,
        z: (rnd() - 0.5) * 24,
        at: (sea ? 1 : 1.75) + rnd() * 0.9,
        r: 2.6 + rnd() * 4.4,
        white: sea,
      });
    }
    this.dust = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(1, 1),
      new THREE.MeshStandardMaterial({
        transparent: true,
        opacity: 0.6,
        depthWrite: false,
        flatShading: true,
      }),
      this.puffs.length,
    );
    this.dust.name = 'dust';
    this.dust.frustumCulled = false;
    this.puffs.forEach((p, i) => this.dust.setColorAt(i, c.setHex(p.white ? 0xffffff : 0xe6d3a8)));
    this.group.add(this.dust);
    this.show(-1);
  }

  /** `t`: seconds since it began to fall (negative: it stands). */
  show(t: number): void {
    this.whole.visible = t < 0;
    // First it trembles.
    for (const p of this.pieces) {
      const f = Math.max(0, t - p.delay);
      const y = p.from.y - 0.5 * G * f * f;
      p.mesh.visible = t >= 0 && y > p.end;
      const shake = t >= 0 && f === 0 ? Math.sin(t * 70 + p.from.x) * 0.12 : 0;
      p.mesh.position.set(p.from.x + p.drift * f + shake, y, p.from.z);
      p.mesh.rotation.set(p.spin.x * f, p.spin.y * f, p.spin.z * f);
    }
    for (const r of this.rubble) {
      const f = t - r.delay;
      r.mesh.visible = t >= 0 && f > 0;
      r.mesh.position.y = Math.max(r.y, 23 - 0.5 * G * f * f);
      if (r.mesh.position.y > r.y) r.mesh.rotation.x = f * 2.2;
      else r.mesh.rotation.x = 0;
    }
    this.dust.visible = t >= 0 && t < 9;
    if (!this.dust.visible) return;
    this.puffs.forEach((p, i) => {
      const f = Math.max(0, t - p.at);
      const life = p.white ? 1.7 : 4.8;
      const grow = f <= 0 || f > life ? 0 : Math.min(1, f * 2.6) * (1 - (f / life) ** 3);
      const y = p.white ? f * 15 - 9 * f * f : 1.5 + f * 1.6;
      m.makeScale(p.r * grow, p.r * grow * (p.white ? 1.5 : 0.8), p.r * grow);
      this.dust.setMatrixAt(
        i,
        m.setPosition(p.x + f * (p.white ? 1.4 : -0.6), y, p.z * (1 + f * 0.12)),
      );
    });
    this.dust.instanceMatrix.needsUpdate = true;
  }
}

// --- boats ---

/** A hull lofted from bow (+z) to stern, in horizontal bands of colour. */
function hull(
  length: number,
  beam: number,
  bands: [y: number, hex: number][],
  rise: number,
  tarp: number,
): Soup {
  const s = new Soup();
  const N = 10;
  const at = (i: number, y: number, side: number): number[] => {
    const u = (i / N) * 2 - 1;
    const full = (1 - Math.abs(u) ** 2.6) * (0.55 + 0.45 * Math.min(1, y + 0.4));
    const sheer = rise * Math.abs(u) ** 3 * (u > 0 ? 1.25 : 0.8);
    return [side * (beam / 2) * full, y + sheer * Math.max(0, y) * 0.9, (u * length) / 2];
  };
  for (const e2 of [-1, 1])
    for (let i = 0; i < N; i++)
      for (let b = 0; b < bands.length - 1; b++)
        s.quad(
          at(i, bands[b][0], e2),
          at(i + 1, bands[b][0], e2),
          at(i + 1, bands[b + 1][0], e2),
          at(i, bands[b + 1][0], e2),
          bands[b][1],
        );
  const top = bands[bands.length - 1][0] - 0.12;
  for (let i = 0; i < N; i++)
    s.quad(at(i, top, -1), at(i, top, 1), at(i + 1, top, 1), at(i + 1, top, -1), tarp);
  return s;
}

const box = (
  s: Soup,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  hex: number,
) => {
  const g = new THREE.BoxGeometry(w, h, d).toNonIndexed().translate(x, y + h / 2, z);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i += 3)
    s.tri(
      ...([0, 1, 2].map((k) => [p.getX(i + k), p.getY(i + k), p.getZ(i + k)]) as [
        number[],
        number[],
        number[],
      ]),
      hex,
    );
  g.dispose();
};

/** A luzzu: red below, blue, a white line, yellow with the eyes of Osiris, brown, a green post. */
function luzzu(): THREE.BufferGeometry {
  const s = hull(
    7.6,
    2.7,
    [
      [-0.5, 0x7d1f22],
      [0.02, 0x1565b8],
      [0.42, 0xffffff],
      [0.48, 0xf6c21c],
      [0.8, 0xcf2430],
      [0.87, 0x9a5a2a],
      [1.02, 0x1f8f56],
      [1.12, 0xf6c21c],
      [1.24, 0xf6c21c],
    ],
    1.05,
    0x3d86a8,
  );
  box(s, 0.24, 1.5, 0.26, 0, 1.4, 3.75, 0x1f8f56);
  box(s, 0.2, 0.8, 0.2, 0, 1.3, -3.7, 0x1f8f56);
  // Eyes on both bows: brow, white, pupil.
  for (const x of [-1, 1]) {
    box(s, 0.14, 0.26, 0.5, x * 0.56, 0.98, 2.95, 0xffffff);
    box(s, 0.18, 0.18, 0.18, x * 0.57, 1.02, 3, 0x14213a);
    box(s, 0.18, 0.06, 0.62, x * 0.56, 1.28, 2.95, 0x5a2b16);
  }
  box(s, 1.5, 0.95, 1.7, 0, 1, -1.5, 0xf4f1e6);
  box(s, 1.7, 0.12, 2, 0, 1.95, -1.5, 0x1565b8);
  return s.geometry();
}

/** A dgħajsa, the harbour's water taxi: slim, with tall carved ends. */
function dghajsa(): THREE.BufferGeometry {
  const s = hull(
    7.8,
    1.9,
    [
      [-0.4, 0x7d1f22],
      [0.05, 0x1f8f56],
      [0.5, 0xf6c21c],
      [0.62, 0xcf2430],
      [0.95, 0xf4f1e6],
      [1.02, 0xf4f1e6],
    ],
    1.2,
    0x8a5a34,
  );
  for (const z of [3.85, -3.8]) box(s, 0.14, 2.1, 0.3, 0, 1.1, z, 0xcf2430);
  for (const z of [-1.4, 0, 1.2]) box(s, 1.5, 0.1, 0.4, 0, 1.02, z, 0xf6c21c);
  // The boatman stands to his oars.
  box(s, 0.4, 0.9, 0.3, 0, 1, -0.8, 0x28334a);
  box(s, 0.5, 0.7, 0.3, 0, 1.9, -0.8, 0xf4f1e6);
  box(s, 0.28, 0.32, 0.28, 0, 2.6, -0.8, 0xc98f63);
  box(s, 3.8, 0.07, 0.08, 0, 1.5, -0.3, 0x9a7448);
  return s.geometry();
}

function yacht(): THREE.BufferGeometry {
  const s = hull(
    9.5,
    3.1,
    [
      [-0.5, 0x1d4f91],
      [0.1, 0xffffff],
      [1.2, 0xffffff],
    ],
    0.5,
    0xc9a878,
  );
  box(s, 1.9, 0.9, 3.6, 0, 1.1, 0.2, 0xffffff);
  box(s, 1.95, 0.35, 3, 0, 1.45, 0.3, 0x2c4152);
  box(s, 0.12, 11, 0.12, 0, 1.6, 0.9, 0xe4e4e4);
  box(s, 0.16, 0.3, 4, 0, 2.6, -1.2, 0x1d4f91);
  return s.geometry();
}

/** Boats that ride on the swell. */
export class Fleet {
  readonly objects: THREE.InstancedMesh[];
  private readonly spots: Spot[][];

  constructor(t: Track, terrain: Terrain, at: Day['at']) {
    const rnd = mulberry32(1337);
    const kinds: Spot[][] = [[], [], []];
    const taken: Spot[] = [];
    /** `n` boats somewhere along the lap between s0 and s1, d0..d1 metres to the side. */
    const moor = (kind: number, n: number, s0: number, s1: number, d0: number, d1: number) => {
      for (let i = 0, tries = 0; i < n && tries < n * 30; tries++) {
        const p = t.pointAt(s0 + rnd() * (s1 - s0), d0 + rnd() * (d1 - d0));
        if (terrain.heightAt(p.x, p.z) > (kind === 2 ? -0.8 : -1.1) || inland(p.x, p.z) > -4)
          continue;
        if (Math.abs(t.project(p.x, 0, p.z).d) < t.wallOffset + 6) continue;
        if (taken.some((b) => Math.hypot(b.x - p.x, b.z - p.z) < 8.5)) continue;
        const spot = {
          x: p.x,
          y: 0,
          z: p.z,
          ry: 0.6 + (rnd() - 0.5) * 1.1,
          scale: 0.95 + rnd() * 0.25,
        };
        taken.push(spot);
        kinds[kind].push(spot);
        i++;
      }
    };
    moor(0, 26, at.marsaxlokk - 90, at.marsaxlokk + 90, 21, 85);
    moor(1, 11, at.angelo - 90, at.angelo + 40, 22, 64);
    moor(0, 5, at.grotto - 60, at.grotto + 50, 34, 70);
    moor(0, 6, at.popeye - 40, at.popeye + 60, 24, 60);
    moor(0, 7, at.ferry + 30, at.ferry + 80, -70, 60);
    moor(2, 16, at.lagoon - 80, at.lagoon + 80, -62, 62);
    moor(0, 13, at.julians - 50, at.julians + 50, 21, 60);
    moor(2, 12, at.sliema - 90, at.sliema + 130, 26, 90);
    this.spots = kinds;
    const boats: [string, THREE.BufferGeometry][] = [
      ['luzzu', luzzu()],
      ['dghajsa', dghajsa()],
      ['yacht', yacht()],
    ];
    this.objects = boats.map(([name, geo], i) => many(name, geo, kinds[i]));
  }

  update(time: number): void {
    this.objects.forEach((im, k) => {
      this.spots[k].forEach((s, i) => {
        const w = time * 1.1 + i * 1.9;
        put(im, i, s, Math.sin(w) * 0.12, Math.sin(w * 0.8) * 0.03, Math.sin(w * 1.1 + 1) * 0.05);
      });
      im.instanceMatrix.needsUpdate = true;
    });
  }
}

// --- by the road ---

/** One of the old buses: yellow with an orange band and a white roof, chrome in front. */
const bus = () =>
  shape((k) => {
    const yellow = 0xf6b91c;
    k.box(2.4, 1.35, 8.6, yellow, 0, 0.45, 0);
    k.box(2.44, 0.28, 8.62, 0xe8641e, 0, 1.55, 0);
    k.box(2.3, 0.95, 8, 0x2c4152, 0, 1.8, -0.1);
    k.box(2.46, 0.5, 8.4, 0xf7f3e6, 0, 2.7, -0.1);
    k.box(2, 0.2, 7.6, 0xf7f3e6, 0, 3.15, -0.1);
    // The long bonnet, its grille and lamps (+z is the front).
    k.box(1.5, 1.15, 1.5, yellow, 0, 0.5, 4.9);
    k.box(1.1, 0.9, 0.12, 0xdfe4e6, 0, 0.6, 5.68);
    for (const x of [-0.85, 0.85]) {
      k.box(0.36, 0.36, 0.3, 0xfff6d8, x, 0.95, 5.3);
      k.box(0.5, 0.4, 1.4, 0xe8641e, x * 1.1, 0.4, 4.8);
    }
    k.box(2.3, 0.2, 0.2, 0xdfe4e6, 0, 0.4, 5.75);
    for (let i = 0; i < 6; i++) k.box(2.36, 1, 0.12, yellow, 0, 1.8, -3.9 + i * 1.5);
    for (const x of [-1.05, 1.05])
      for (const z of [-2.8, 4.3])
        k.add(
          new THREE.CylinderGeometry(0.5, 0.5, 0.34, 10).rotateZ(Math.PI / 2).translate(x, 0.5, z),
          0x1d1d1f,
        );
  });

/** A cat, sitting (its colour comes from the instance). */
const cat = () =>
  shape((k) => {
    const w = 0xffffff;
    k.add(new THREE.SphereGeometry(1, 7, 6).scale(0.21, 0.32, 0.27).translate(0, 0.3, -0.05), w);
    k.add(new THREE.SphereGeometry(1, 7, 5).scale(0.17, 0.16, 0.16).translate(0, 0.72, 0.08), w);
    for (const x of [-0.1, 0.1]) {
      k.cyl(0, 0.07, 0.16, 4, w, x, 0.82, 0.06);
      k.box(0.07, 0.3, 0.08, w, x * 0.9, 0, 0.18);
      k.box(0.05, 0.06, 0.03, 0x2b5a33, x * 0.7, 0.72, 0.225);
    }
    k.add(
      new THREE.TorusGeometry(0.26, 0.045, 4, 9, Math.PI * 1.1)
        .rotateX(Math.PI / 2)
        .translate(0.08, 0.06, -0.12),
      w,
    );
  });

/** A prickly pear: flat pads on pads, edged with fruit. */
const cactus = () =>
  shape((k) => {
    const rnd = mulberry32(5);
    const pad = (
      x: number,
      y: number,
      z: number,
      r: number,
      ry: number,
      tilt: number,
      up: number,
    ) =>
      k.at(x, y, z, ry, () => {
        const side = new THREE.Vector3(0, 0, 1);
        k.add(
          new THREE.CylinderGeometry(r * 0.62, r * 0.62, r * 0.3, 7)
            .rotateX(Math.PI / 2)
            .scale(1.1, 1.5, 1)
            .translate(0, r, 0)
            .rotateZ(tilt),
          up % 2 ? 0x6f9a4a : 0x5f8a42,
        );
        const tip = new THREE.Vector3(0, r * 1.8, 0).applyAxisAngle(side, tilt);
        if (up === 2) {
          for (const a of [-0.35, 0.35])
            k.add(
              new THREE.TetrahedronGeometry(0.15).translate(tip.x + a * r, tip.y + 0.12, 0),
              pick([0xd9632c, 0xe8a02c, 0xb8324a], rnd),
            );
          return;
        }
        for (const s of [-1, 1])
          pad(
            tip.x * 0.92 + s * 0.12,
            tip.y * 0.93,
            0,
            r * 0.84,
            rnd() * 1.4 - 0.7,
            s * (0.45 + rnd() * 0.3),
            up + 1,
          );
      });
    pad(0, -0.1, 0, 0.62, 0, 0.1, 0);
    pad(0.7, -0.1, 0.3, 0.55, 1.1, -0.2, 1);
    pad(-0.6, -0.1, -0.2, 0.5, 2, 0.25, 1);
  });

const palm = () =>
  shape((k) => {
    k.cyl(0.2, 0.32, 6.4, 6, 0x8f7350);
    k.cyl(0.45, 0.3, 0.8, 6, 0x7a5f3e, 0, 6);
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI * 2;
      const droop = i % 2 ? 0.35 : 0.8;
      const g = new THREE.PlaneGeometry(0.8, 3.4, 1, 3).translate(0, 1.7, 0);
      const p = g.getAttribute('position');
      for (let j = 0; j < p.count; j++) {
        const y = p.getY(j);
        p.setXYZ(
          j,
          p.getX(j) * (1 - (y / 3.6) ** 2),
          6.9 + y * 0.35 - droop * 0.16 * y * y,
          y * 0.92,
        );
      }
      k.add(g.rotateY(a), i % 3 ? 0x5f8f3e : 0x74a24a);
    }
  });

/** A carob: broad and low, dark leaves down to the ground. */
const carob = () =>
  shape((k) => {
    k.cyl(0.3, 0.45, 1.5, 6, 0x6b5138);
    for (const [x, y, z, r, hex] of [
      [0, 2.5, 0, 2, 0x4c6f35],
      [1.4, 1.9, 0.4, 1.4, 0x557a3b],
      [-1.2, 2, -0.6, 1.5, 0x44652f],
      [0.2, 2, 1.4, 1.3, 0x5b813f],
    ])
      k.add(new THREE.IcosahedronGeometry(r, 1).scale(1, 0.78, 1).translate(x, y, z), hex);
  });

const person = () =>
  shape((k) => {
    for (const x of [-0.12, 0.12]) k.cyl(0.09, 0.08, 0.82, 5, 0x6f7a8a, x, 0);
    k.cyl(0.24, 0.2, 0.66, 6, 0xffffff, 0, 0.8);
    k.add(new THREE.SphereGeometry(0.15, 7, 5).translate(0, 1.64, 0), 0xe0ac86);
    k.add(
      new THREE.SphereGeometry(0.16, 7, 4).scale(1, 0.75, 1).translate(0, 1.73, -0.03),
      0x4a3222,
    );
  });

/** Windows round a house one metre each way: `on` says which, `out` how far from the middle. */
function windows(s: Soup, hex: number, out: number, on: (k: number) => boolean): void {
  let k = 0;
  for (let f = 0; f < 4; f++) {
    const p = (at: number, y: number) =>
      [
        [at, y, -out],
        [out, y, at],
        [-at, y, out],
        [-out, y, -at],
      ][f];
    for (const y of [0.12, 0.42, 0.7])
      for (const x of [-0.3, 0, 0.3])
        if (on(k++))
          s.quad(p(x - 0.06, y), p(x - 0.06, y + 0.16), p(x + 0.06, y + 0.16), p(x + 0.06, y), hex);
  }
}

/** A plain house for the towns' depths: a stone cube with windows. */
const cube = () => {
  const s = new Soup();
  box(s, 1, 1.35, 1, 0, -0.35, 0, 0xffffff);
  box(s, 0.34, 0.2, 0.34, 0.2, 1, 0.15, 0xf4f4f4);
  windows(s, 0x56666d, 0.503, () => true);
  return s.geometry();
};

/** Somebody is at home in a third of its rooms. */
const lights = () => {
  const s = new Soup();
  windows(s, 0xffd58a, 0.51, (k) => (k * 7) % 11 < 4);
  return s.geometry();
};

/** Everything small that stands about. `taken`: is (x, z) within `margin` metres of a building? */
export function roadside(
  t: Track,
  terrain: Terrain,
  at: Day['at'],
  taken: (x: number, z: number, margin: number) => boolean,
  lamps: THREE.MeshBasicMaterial,
): THREE.Object3D[] {
  const rnd = mulberry32(356);
  const wall = t.wallOffset;
  const L = t.length;
  const clear = (x: number, z: number, by: number) =>
    Math.abs(t.project(x, terrain.heightAt(x, z), z).d) > wall + by || inland(x, z) < -80;
  const free = (x: number, z: number, by: number, room: number) =>
    terrain.heightAt(x, z) > 0.5 && inland(x, z) > 2 && clear(x, z, by) && !taken(x, z, room);

  const buses: Spot[] = (
    [
      [L - 34, -1],
      [L - 46, -1],
      [L - 58, -1],
      [12, -1],
      [24, -1],
      [at.marsaxlokk + 38, -1],
      [at.hagarQim - 32, -1],
      [at.dingli - 62, -1],
      [at.mdina - 52, -1],
      [at.mosta - 76, 1],
      [at.redTower + 46, -1],
      [at.ggantija + 52, 1],
      [at.julians + 92, -1],
    ] as [number, number][]
  )
    .map(([s, side]) => ({ ...t.pointAt(s, side * (wall + 2.6)), s }))
    .map(({ x, y, z, yaw }) => ({ x, y: y - 0.12, z, ry: yaw, scale: 1.12 }))
    .filter((b) => !taken(b.x, b.z, 2.5));

  const cats: Spot[] = [];
  const FUR = [0xe08a3c, 0x55504c, 0xf2ede2, 0x8d8378, 0xc9a77a, 0x2f2c2a];
  for (let i = 0; i < 46; i++) {
    const s = (i + rnd()) * (L / 46);
    const kind = kindAt(t, s);
    if (kind === 'ferry' || kind === 'lagoon' || kind === 'causeway') continue;
    const railing = kind === 'quay' || kind === 'prom';
    const p = t.pointAt(s, (rnd() < 0.5 ? 1 : -1) * (wall + (railing ? 0.8 : 0.24)));
    const y = railing ? terrain.heightAt(p.x, p.z) + 0.1 : p.y + 0.9;
    cats.push({ x: p.x, y, z: p.z, ry: rnd() * 6.3, scale: 1.35, hex: pick(FUR, rnd) });
  }

  const pears: Spot[] = [];
  const carobs: Spot[] = [];
  for (let i = 0; i < 620; i++) {
    const s = rnd() * L;
    const kind = kindAt(t, s);
    if (kind !== 'country' && kind !== 'cliff' && rnd() < 0.8) continue;
    const far = rnd() < 0.42;
    const d = (rnd() < 0.5 ? 1 : -1) * (wall + (far ? 9 + rnd() * 42 : 1.7 + rnd() * 5));
    const { x, z } = t.pointAt(s, d);
    if (!free(x, z, far ? 5 : 1.2, far ? 4 : 1.6)) continue;
    const spot = {
      x,
      y: terrain.heightAt(x, z) - 0.05,
      z,
      ry: rnd() * 6.3,
      scale: 0.8 + rnd() * 0.6,
    };
    if (far && rnd() < 0.55) carobs.push(spot);
    else pears.push(spot);
  }

  const palms: Spot[] = [];
  const line = (s0: number, s1: number, gap: number, d: number) => {
    for (let s = s0; s < s1; s += gap) {
      const { x, z } = t.pointAt(s, d);
      if (free(x, z, 0.9, 1.4))
        palms.push({
          x,
          y: terrain.heightAt(x, z) - 0.1,
          z,
          ry: rnd() * 6,
          scale: 0.9 + rnd() * 0.3,
        });
    }
  };
  line(at.sliema - 130, at.sliema + 90, 11, wall + 2.6);
  line(at.julians - 60, at.julians + 80, 13, wall + 2);
  line(at.marsaxlokk - 60, at.marsaxlokk + 50, 14, wall + 2.4);
  line(L - 90, L - 6, 12, wall + 3);
  line(at.popeye - 60, at.popeye + 40, 19, -(wall + 2.4));

  const crowd: Spot[] = [];
  const CLOTHES = [0xe2574c, 0xf6c026, 0xffffff, 0x1b7fbd, 0x2a8a86, 0xf07818, 0xf4b6c8, 0x35424d];
  const people = (n: number, s0: number, s1: number, d0: number, d1: number) => {
    for (let i = 0; i < n; i++) {
      const s = s0 + rnd() * (s1 - s0);
      const p = t.pointAt(s, d0 + rnd() * (d1 - d0));
      if (!free(p.x, p.z, 0.75, 0.4)) continue;
      const look = Math.atan2(t.pointAt(s).x - p.x, t.pointAt(s).z - p.z);
      crowd.push({
        x: p.x,
        y: Math.max(terrain.heightAt(p.x, p.z), p.y - 0.4),
        z: p.z,
        ry: look + (rnd() - 0.5),
        scale: 0.92 + rnd() * 0.2,
        hex: pick(CLOTHES, rnd),
      });
    }
  };
  const [near, far] = [wall + 0.9, wall + 4];
  people(26, 2, 60, near, far);
  people(24, L - 60, 60 + L, -far, -near);
  people(34, 60, 200, near, near + 0.7);
  people(34, 60, 200, -near - 0.7, -near);
  people(20, at.barrakka - 36, at.barrakka + 44, near, wall + 8);
  people(40, at.marsaxlokk - 60, at.marsaxlokk + 60, -far - 2, far);
  people(12, at.hagarQim - 20, at.hagarQim + 20, -wall - 9, -near);
  people(16, at.dingli - 40, at.dingli + 50, near, far + 2);
  people(26, at.mosta - 30, at.mosta + 50, near, far + 4);
  people(20, at.popeye - 40, at.popeye + 40, -wall - 9, -near);
  people(12, at.ggantija - 20, at.ggantija + 20, -far, -near);
  people(18, at.window - 60, at.window - 26, -far - 3, far);
  people(46, at.julians - 60, at.julians + 80, near, far);
  people(50, at.sliema - 130, at.sliema + 90, near, far);

  // The towns behind the first row of houses.
  const town: Spot[] = [];
  const district = (n: number, s0: number, s1: number, side: number, h: [number, number]) => {
    for (let i = 0; i < n; i++) {
      const { x, z } = t.pointAt(s0 + rnd() * (s1 - s0), side * (wall + 17 + rnd() * 46));
      if (!free(x, z, 13, 5) || inland(x, z) < 9) continue;
      if (town.some((o) => Math.hypot(o.x - x, o.z - z) < 8.5)) continue;
      town.push({
        x,
        y: terrain.heightAt(x, z),
        z,
        ry: Math.round(rnd() * 3) * 1.57 + (rnd() - 0.5) * 0.3,
        hex: pick(STONE, rnd),
        size: new THREE.Vector3(8 + rnd() * 4, h[0] + rnd() * (h[1] - h[0]), 8 + rnd() * 4),
      });
    }
  };
  district(70, 60, 260, -1, [9, 16]);
  district(50, 60, 190, 1, [9, 15]);
  district(50, 300, 700, -1, [7, 12]);
  district(60, at.mdina - 10, at.mdina + 170, -1, [7, 12]);
  district(40, at.mdina - 10, at.mdina + 170, 1, [7, 12]);
  district(80, at.mosta - 110, at.mosta + 130, -1, [6, 11]);
  district(50, at.ferry + 80, at.citadel - 60, 1, [6, 9]);
  district(50, at.citadel, at.citadel + 170, 1, [6, 9]);
  district(110, at.julians - 120, at.sliema + 90, -1, [10, 24]);
  district(40, L - 130, L, 1, [8, 13]);
  const dark = town.map((o) => ({ ...o, hex: undefined }));
  return [
    ...standing('lamps', lights(), dark, false, lamps),
    ...standing('buses', bus(), buses),
    ...standing('cats', cat(), cats, false),
    ...standing('prickly pears', cactus(), pears),
    ...standing('carobs', carob(), carobs),
    ...standing('palms', palm(), palms),
    ...standing('people', person(), crowd),
    ...standing('town', cube(), town),
  ];
}

// --- the air ---

/** Gulls that glide in circles over the harbours and the cliffs. */
export class Gulls {
  readonly object: THREE.InstancedMesh;
  private readonly at: { x: number; y: number; z: number; r: number; w: number; f: number }[] = [];

  constructor(t: Track, at: Day['at']) {
    const rnd = mulberry32(77);
    for (const s of [
      at.angelo,
      at.marsaxlokk,
      at.grotto,
      at.dingli,
      at.window,
      at.lagoon,
      at.sliema,
    ])
      for (let i = 0; i < 4; i++) {
        const p = t.pointAt(s + (rnd() - 0.5) * 60, 25 + rnd() * 35);
        this.at.push({
          x: p.x,
          y: p.y + 11 + rnd() * 14,
          z: p.z,
          r: 9 + rnd() * 16,
          w: (0.25 + rnd() * 0.2) * (rnd() < 0.5 ? 1 : -1),
          f: rnd() * 6.3,
        });
      }
    const s = new Soup();
    for (const x of [-1, 1]) {
      s.quad([0, 0, 0.25], [x * 0.75, 0.28, 0.2], [x * 0.75, 0.28, -0.12], [0, 0, -0.25], 0xffffff);
      s.tri([x * 0.75, 0.28, 0.2], [x * 1.55, 0.1, -0.15], [x * 0.75, 0.28, -0.12], 0x9aa4ac);
    }
    s.tri([-0.13, 0, 0.3], [0.13, 0, 0.3], [0, 0.02, 0.7], 0xffffff);
    s.tri([-0.13, 0, 0.3], [0.13, 0, 0.3], [0, 0, -0.75], 0xffffff);
    this.object = many(
      'gulls',
      s.geometry(),
      this.at.map(({ x, y, z }) => ({ x, y, z, ry: 0 })),
      false,
    );
    this.object.frustumCulled = false;
  }

  update(time: number): void {
    this.at.forEach((g, i) => {
      const a = g.f + time * g.w;
      const dir = Math.sign(g.w);
      put(
        this.object,
        i,
        {
          x: g.x + Math.sin(a) * g.r,
          y: g.y + Math.sin(time * 0.5 + i) * 1.5,
          z: g.z + Math.cos(a) * g.r,
          ry: a + (dir * Math.PI) / 2,
          scale: 1.25,
        },
        0,
        0,
        -0.4 * dir + Math.sin(time * 7 + i) * 0.12 * (Math.sin(time * 0.6 + i * 2) > 0.3 ? 1 : 0),
      );
    });
    this.object.instanceMatrix.needsUpdate = true;
  }
}

/** Smoke and flashes of the saluting battery. */
export class Salute {
  readonly object: THREE.InstancedMesh;
  private static readonly PUFFS = 5;

  constructor(
    private readonly t: Track,
    private readonly day: Day,
  ) {
    this.object = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(1, 1),
      new THREE.MeshStandardMaterial({
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        flatShading: true,
      }),
      GUNS.count * Salute.PUFFS,
    );
    this.object.name = 'smoke';
    this.object.frustumCulled = false;
    this.object.setColorAt(0, c.setHex(0xffffff));
    this.object.visible = false;
  }

  update(time: number, salute: number | null): void {
    const since = salute === null ? -1 : time - salute;
    this.object.visible = since >= 0 && since < GUNS.count * GUNS.gap + 5;
    if (!this.object.visible) return;
    for (let i = 0; i < GUNS.count; i++) {
      const { x, z } = this.day.gun(i);
      const p = this.t.pointAt(this.day.at.barrakka + 12 + i * 4.4);
      const [ox, oz] = [Math.cos(p.yaw), -Math.sin(p.yaw)];
      const f = since - 0.01 - i * GUNS.gap;
      for (let j = 0; j < Salute.PUFFS; j++) {
        const k = i * Salute.PUFFS + j;
        const on = f > 0 && f < 4;
        const out = 3 + j * 0.8 + (1 - Math.exp(-f * 3)) * (3 + j * 1.6);
        const r = on ? (0.5 + (1 - Math.exp(-f * 2.4)) * (1.5 + j * 0.25)) * (1 - (f / 4) ** 2) : 0;
        m.makeScale(r, r, r);
        this.object.setMatrixAt(
          k,
          m.setPosition(x + ox * out, p.y + 1.4 + f * (0.5 + j * 0.15), z + oz * out),
        );
        this.object.setColorAt(k, c.setHex(on && f < 0.09 ? 0xffb347 : 0xf1efe9));
      }
    }
    this.object.instanceMatrix.needsUpdate = true;
    this.object.instanceColor!.needsUpdate = true;
  }
}

/** The festa's fireworks over the harbours. */
export class Fireworks {
  readonly object: THREE.InstancedMesh;
  private static readonly SPARKS = 56;
  private static readonly AT_ONCE = 6;
  private readonly dirs: THREE.Vector3[] = [];

  constructor() {
    const n = Fireworks.SPARKS;
    // Evenly over a sphere.
    for (let i = 0; i < n; i++) {
      const y = 1 - (2 * (i + 0.5)) / n;
      const a = i * 2.39996;
      const r = Math.sqrt(1 - y * y);
      this.dirs.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r));
    }
    this.object = new THREE.InstancedMesh(
      new THREE.OctahedronGeometry(1),
      new THREE.MeshBasicMaterial({
        fog: false,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
      n * Fireworks.AT_ONCE,
    );
    this.object.name = 'fireworks';
    this.object.frustumCulled = false;
    this.object.setColorAt(0, c.setHex(0xffffff));
    this.object.visible = false;
  }

  update(time: number, start: number | null): void {
    this.object.visible = start !== null;
    if (start === null) return;
    const n = Fireworks.SPARKS;
    const last = Math.floor((time - start - 0.2) / SHOW.gap);
    for (let k = 0; k < Fireworks.AT_ONCE; k++) {
      const i = last - k;
      const r = i >= 0 ? rocket(start, i) : null;
      const f = r ? time - r.at : 0;
      for (let j = 0; j < n; j++) {
        const id = k * n + j;
        if (!r || f > SHOW.burn || (f < 0 && j > 3)) {
          this.object.setMatrixAt(id, m.makeScale(0, 0, 0));
          continue;
        }
        if (f < 0) {
          // Still climbing: a short tail of sparks.
          const g = Math.min(1, Math.max(0, 1 + f / 0.8));
          m.makeScale(0.8, 1.6, 0.8);
          this.object.setMatrixAt(
            id,
            m.setPosition(r.x, 14 + (r.y - 14) * g - j * 2.2 * (1 - g + 0.2), r.z),
          );
          this.object.setColorAt(id, c.setHSL(0.11, 0.9, g < 0.02 ? 0 : 0.6));
          continue;
        }
        const d = this.dirs[j];
        const out = r.size * (1 - Math.exp(-f * 3.2)) * (j % 4 === 0 ? 0.55 : 1);
        const left = 1 - f / SHOW.burn;
        const s = (0.6 + 0.8 * left) * (left < 0.35 && (j + Math.floor(time * 14)) % 2 ? 0.3 : 1);
        m.makeScale(s, s, s);
        this.object.setMatrixAt(
          id,
          m.setPosition(r.x + d.x * out, r.y + d.y * out - 3.4 * f * f, r.z + d.z * out),
        );
        this.object.setColorAt(
          id,
          c.setHSL((r.hue + (j % 4 === 0 ? 0.45 : 0)) % 1, 0.95, 0.12 + 0.55 * left),
        );
      }
    }
    this.object.instanceMatrix.needsUpdate = true;
    this.object.instanceColor!.needsUpdate = true;
  }
}
