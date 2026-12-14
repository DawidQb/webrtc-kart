import * as THREE from 'three';
import { mulberry32 } from '../util/rng';
import { QUARRY } from './kielce';
import { GARDEN, KARCZOWKA, POND, quarryE, SKALKA } from './kielce-terrain';
import type { Kit } from './kit';
import { buildPanorama, mast, peak, ridges, type Layer } from './panorama';
import type { Terrain } from './terrain';
import type { Track } from './track';

/**
 * Kadzielnia, the spring greenery and the backdrop: the quarry's limestone cliffs with their
 * karst streaks, caves and rock plants; Skałka Geologów; the amphitheatre and the monument on
 * the rim; the City Garden; Karczówka and its monastery; the town's houses; petals drifting
 * from the blossoming trees; the Świętokrzyskie ridges on the horizon.
 */

/** Limestone, its karst streaks, cave mouths and rock plants. */
const ROCK = {
  white: 0xdcd7cb,
  grey: 0xbcb7ac,
  red: 0xc79470,
  yellow: 0xd8bd7e,
  cave: 0x2e2b27,
  plant: 0x6f9a48,
};

/** Cheap smooth value noise in [-1, 1]. */
function noise(a: number, b: number): number {
  return (
    Math.sin(a * 1.7 + Math.sin(b * 0.9) * 2) * 0.5 +
    Math.sin(b * 1.3 - a * 0.6 + 0.7) * 0.3 +
    Math.sin((a - b) * 3.1) * 0.2
  );
}

/** A point on the quarry's rim line scaled by `e` (1 = the rim), at direction θ. */
export function rimPoint(theta: number, e: number): [number, number] {
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  return [
    QUARRY.cx + QUARRY.rx * e * Math.sign(c) * Math.sqrt(Math.abs(c)),
    QUARRY.cz + QUARRY.rz * e * Math.sign(s) * Math.sqrt(Math.abs(s)),
  ];
}

/** Where the cliffs stand (as a fraction of the rim line). */
export const CLIFF_E = 0.955;

/** Builds coloured, flat-shaded triangle geometry. */
class Geo {
  readonly pos: number[] = [];
  readonly col: number[] = [];
  private readonly c = new THREE.Color();
  tri(a: number[], b: number[], c: number[], hex: number | [number, number, number]) {
    const cols = Array.isArray(hex) ? hex : [hex, hex, hex];
    [a, b, c].forEach((p, i) => {
      this.pos.push(p[0], p[1], p[2]);
      this.c.setHex(cols[i]);
      this.col.push(this.c.r, this.c.g, this.c.b);
    });
  }
  quad(a: number[], b: number[], c: number[], d: number[], hex: number | number[]) {
    const h = Array.isArray(hex) ? hex : [hex, hex, hex, hex];
    this.tri(a, b, c, [h[0], h[1], h[2]]);
    this.tri(a, c, d, [h[0], h[2], h[3]]);
  }
  /** Add a (non-indexed after conversion) three.js geometry, moved by `m`, in one colour. */
  add(g: THREE.BufferGeometry, hex: number, m: THREE.Matrix4) {
    const ni = g.index ? g.toNonIndexed() : g;
    ni.applyMatrix4(m);
    const p = ni.getAttribute('position');
    for (let i = 0; i < p.count; i += 3) {
      this.tri(
        [p.getX(i), p.getY(i), p.getZ(i)],
        [p.getX(i + 1), p.getY(i + 1), p.getZ(i + 1)],
        [p.getX(i + 2), p.getY(i + 2), p.getZ(i + 2)],
        hex,
      );
    }
    if (ni !== g) ni.dispose();
    g.dispose();
  }
  mesh(material: THREE.Material): THREE.Mesh {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    geo.computeVertexNormals();
    return new THREE.Mesh(geo, material);
  }
}

/** The limestone colour of a cliff at direction θ and relative height v (0 foot, 1 top). */
function limestone(theta: number, v: number): number {
  // Streaks run down the face: they depend on θ, fading towards the foot.
  const streak = Math.sin(theta * 41 + Math.sin(theta * 7) * 3);
  if (streak > 0.82 && v > 0.25) return Math.sin(theta * 13) > 0 ? ROCK.red : ROCK.yellow;
  return noise(theta * 9, v * 4) > 0.25 ? ROCK.grey : ROCK.white;
}

/**
 * Kadzielnia's cliffs: a ring of faceted limestone walls round the quarry floor (open where
 * the road comes down and climbs out), with cave mouths at their foot and rock plants on the
 * ledges; and Skałka Geologów, the rock pillar standing out of the floor. One mesh.
 */
export function buildQuarry(t: Track, terrain: Terrain): THREE.Mesh {
  const g = new Geo();
  const rnd = mulberry32(t.def.seed + 50);
  const N = 220;
  const ROWS = 5;
  const clearance = t.wallOffset + 7;
  const nearRoad = (x: number, z: number) => {
    const c = t.pointAt(t.project(x, terrain.heightAt(x, z), z).s, 0);
    return Math.hypot(x - c.x, z - c.z) < clearance;
  };
  // Columns: the face's points from foot to top, jittered in and out (ledges, overhangs).
  const cols: number[][][] = [];
  const open: boolean[] = [];
  for (let i = 0; i <= N; i++) {
    const th = (i / N) * Math.PI * 2;
    const [x0, z0] = rimPoint(th, CLIFF_E);
    const [x1, z1] = rimPoint(th, CLIFF_E + 0.05);
    // Outward direction (for the jitter).
    const ox = x1 - x0;
    const oz = z1 - z0;
    const ol = Math.hypot(ox, oz) || 1;
    const col: number[][] = [];
    for (let r = 0; r <= ROWS; r++) {
      const v = r / ROWS;
      const y = QUARRY.floorY - 1.5 + (QUARRY.rimY + 0.8 - QUARRY.floorY + 1.5) * v;
      const j = (noise(th * 30, v * 3) * 1.6 + (r === ROWS ? -0.6 : 0)) / ol;
      col.push([x0 + ox * j, y + (r > 0 && r < ROWS ? noise(th * 50, r) * 0.5 : 0), z0 + oz * j]);
    }
    cols.push(col);
    open.push(nearRoad(x0, z0));
  }
  for (let i = 0; i < N; i++) {
    if (open[i] || open[i + 1]) continue;
    const th = ((i + 0.5) / N) * Math.PI * 2;
    for (let r = 0; r < ROWS; r++) {
      const a = cols[i][r];
      const b = cols[i + 1][r];
      const c = cols[i + 1][r + 1];
      const d = cols[i][r + 1];
      // Faces point into the quarry (seen from the floor and from across it).
      g.quad(a, b, c, d, limestone(th, (r + 0.5) / ROWS));
    }
    // The top: a lip back onto the rim's grass.
    const top = [cols[i][ROWS], cols[i + 1][ROWS]];
    const back = top.map((p) => {
      const [x, z] = [p[0] + (p[0] - QUARRY.cx) * 0.04, p[2] + (p[2] - QUARRY.cz) * 0.04];
      return [x, Math.max(p[1] - 0.4, terrain.heightAt(x, z) - 0.3), z];
    });
    g.quad(top[0], top[1], back[1], back[0], 0x8fb563);
  }
  // Cave mouths at the foot, and rock plants on the ledges.
  const m = new THREE.Matrix4();
  for (let n = 0, guard = 0; n < 6 && guard < 200; guard++) {
    const i = Math.floor(rnd() * N);
    if (open[i] || open[i + 1] || open[i + 2] || (i > 0 && open[i - 1])) continue;
    const th = ((i + 0.5) / N) * Math.PI * 2;
    const [x, z] = rimPoint(th, CLIFF_E - 0.012);
    const y = Math.max(terrain.heightAt(x, z), QUARRY.floorY) - 0.3;
    const w = 2.2 + rnd() * 1.6;
    const h = 2.6 + rnd() * 1.8;
    // A dark arch, facing the quarry's centre.
    const yaw = Math.atan2(QUARRY.cx - x, QUARRY.cz - z);
    const arc = 8;
    const pts: number[][] = [];
    for (let k = 0; k <= arc; k++) {
      const a = (k / arc) * Math.PI;
      const lx = -Math.cos(a) * w;
      const ly = Math.sin(a) * h;
      pts.push([x + lx * Math.cos(yaw), y + ly, z - lx * Math.sin(yaw)]);
    }
    for (let k = 0; k < arc; k++) g.tri([x, y, z], pts[k + 1], pts[k], ROCK.cave);
    n++;
  }
  for (let n = 0; n < 90; n++) {
    const i = Math.floor(rnd() * N);
    if (open[i] || open[i + 1]) continue;
    const r = 1 + Math.floor(rnd() * (ROWS - 1));
    const p = cols[i][r];
    const toC = Math.atan2(QUARRY.cx - p[0], QUARRY.cz - p[2]);
    const s = 0.6 + rnd() * 0.9;
    m.compose(
      new THREE.Vector3(p[0] + Math.sin(toC) * 0.2, p[1] - 0.2, p[2] + Math.cos(toC) * 0.2),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * 6),
      new THREE.Vector3(s * 1.1, s * 0.8, s * 1.1),
    );
    g.add(new THREE.IcosahedronGeometry(1, 0), rnd() < 0.3 ? 0x89b35a : ROCK.plant, m);
  }
  skalka(g, rnd);
  const mesh = g.mesh(
    new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95 }),
  );
  mesh.name = 'quarry';
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/**
 * Skałka Geologów: a rock pillar, stepped and leaning a little, with a grassy cap and a few
 * shrubs on top.
 */
function skalka(g: Geo, rnd: () => number): void {
  const SIDES = 11;
  const LEVELS = 7;
  const foot = QUARRY.floorY - 1;
  const rings: number[][][] = [];
  for (let l = 0; l <= LEVELS; l++) {
    const v = l / LEVELS;
    const y = foot + (SKALKA.top + 1.5 - foot) * v;
    const r = SKALKA.r * (1.15 - 0.35 * v) * (l === LEVELS ? 0.85 : 1);
    const lean = v * 1.5;
    const ring: number[][] = [];
    for (let k = 0; k < SIDES; k++) {
      const a = (k / SIDES) * Math.PI * 2 + l * 0.15;
      const rr = r * (0.8 + 0.35 * Math.abs(noise(k * 1.3, l * 0.7)));
      ring.push([SKALKA.cx + Math.cos(a) * rr + lean, y, SKALKA.cz + Math.sin(a) * rr]);
    }
    rings.push(ring);
  }
  for (let l = 0; l < LEVELS; l++)
    for (let k = 0; k < SIDES; k++) {
      const k1 = (k + 1) % SIDES;
      const th = (k / SIDES) * 6 + l;
      g.quad(
        rings[l][k],
        rings[l + 1][k],
        rings[l + 1][k1],
        rings[l][k1],
        limestone(th, l / LEVELS),
      );
    }
  // The grassy cap.
  const top = rings[LEVELS];
  const cx = top.reduce((s, p) => s + p[0], 0) / SIDES;
  const cz = top.reduce((s, p) => s + p[2], 0) / SIDES;
  const cy = top[0][1] + 0.6;
  for (let k = 0; k < SIDES; k++) g.tri(top[k], [cx, cy, cz], top[(k + 1) % SIDES], 0x7ea852);
  const m = new THREE.Matrix4();
  for (let n = 0; n < 5; n++) {
    const a = rnd() * Math.PI * 2;
    const r = rnd() * SKALKA.r * 0.4;
    const s = 0.9 + rnd() * 0.6;
    m.compose(
      new THREE.Vector3(cx + Math.cos(a) * r, cy + 0.6 * s, cz + Math.sin(a) * r),
      new THREE.Quaternion(),
      new THREE.Vector3(s, s * 1.2, s),
    );
    g.add(new THREE.IcosahedronGeometry(1.3, 0), n % 2 ? 0x5f8f3e : 0x7fae4f, m);
  }
}

/** Where the amphitheatre's stage stands (it faces south-east, the seats climb north-west). */
export const AMPHITHEATRE = { x: 318, z: 146, yaw: Math.atan2(1, 0.8) };
/** The monument on the quarry's north rim. */
export const MONUMENT = { x: 420, z: 104 };

/**
 * The amphitheatre in the quarry: a stage under a white tent roof, and curved rows of seats
 * stepping up the slope behind (in a Kit; faces the road).
 */
export function amphitheatre(k: Kit, terrain: Terrain): void {
  const { x, z, yaw } = AMPHITHEATRE;
  const y = Math.max(QUARRY.floorY, terrain.heightAt(x, z));
  k.named('amphitheatre', () =>
    k.at(x, y - 0.2, z, yaw, () => {
      // The stage (its front faces +z, towards the road), on a granite plinth.
      k.box(18, 1.4, 10, 0x9d978c, 0, 0, 0);
      k.box(18, 0.2, 10, 0x6e5a48, 0, 1.4, 0);
      // The tent roof: a white membrane arching over the stage on two masts.
      for (const sx of [-1, 1])
        for (const sz of [-1, 1]) k.cyl(0.22, 0.28, 11.2, 6, 0x8b8f94, sx * 10.6, 0, -1 + sz * 7.2);
      // A vault over the stage (axis along its width), flattened, on the masts' tops.
      const shell = new THREE.CylinderGeometry(7.5, 7.5, 22, 14, 1, true, 0, Math.PI);
      const m = new THREE.Matrix4()
        .makeTranslation(0, 11, -1)
        .multiply(new THREE.Matrix4().makeScale(1, 0.45, 1))
        .multiply(new THREE.Matrix4().makeRotationZ(Math.PI / 2));
      k.add(shell.clone(), 0xf3f1ec, m);
      k.add(flipped(shell), 0xd9d6cf, m);
      // The seats: curved rows stepping up away from the stage.
      for (let r = 0; r < 9; r++) {
        const rad = 14 + r * 2.4;
        const segs = 12;
        for (let sg = 0; sg < segs; sg++) {
          const a = -Math.PI / 2 - 1.1 + ((sg + 0.5) / segs) * 2.2;
          const len = ((2.2 * rad) / segs) * 1.02;
          k.at(Math.cos(a) * rad, 0, Math.sin(a) * rad, -a - Math.PI / 2, () =>
            k.box(len, 0.9 + r * 0.75, 2.4, r % 2 ? 0xc9c3b6 : 0xbab4a7),
          );
        }
      }
    }),
  );
}

/** A copy of a geometry with its faces turned the other way (seen from the other side). */
function flipped(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const ni = g.toNonIndexed();
  g.dispose();
  const p = ni.getAttribute('position');
  for (let i = 0; i < p.count; i += 3) {
    const [x, y, zz] = [p.getX(i + 1), p.getY(i + 1), p.getZ(i + 1)];
    p.setXYZ(i + 1, p.getX(i + 2), p.getY(i + 2), p.getZ(i + 2));
    p.setXYZ(i + 2, x, y, zz);
  }
  return ni;
}

/** The monument on the rim: three white pylons leaning together, on a stepped base. */
export function rimMonument(k: Kit, terrain: Terrain): void {
  const { x, z } = MONUMENT;
  k.named('rimMonument', () =>
    k.at(x, terrain.heightAt(x, z) - 0.3, z, 0.3, () => {
      k.box(9, 0.8, 9, 0xb9b3a7);
      k.box(6.5, 0.8, 6.5, 0xc6c0b4, 0, 0.8);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        const lean = new THREE.Matrix4()
          .makeTranslation(Math.cos(a) * 1.6, 1.6, Math.sin(a) * 1.6)
          .multiply(
            new THREE.Matrix4().makeRotationAxis(
              new THREE.Vector3(-Math.sin(a), 0, Math.cos(a)),
              0.05,
            ),
          )
          .multiply(new THREE.Matrix4().makeTranslation(0, 13, 0));
        k.add(new THREE.BoxGeometry(1.1, 26, 1.6), 0xeeebe4, lean);
      }
      k.box(1.4, 3, 1.4, 0x6e5f4a, 0, 1.6); // the bronze figure at its foot
    }),
  );
}

/** The City Garden: paths round the pond, benches, a fountain, flower beds. */
export function cityGarden(k: Kit): void {
  const { cx, cz, y, pond } = GARDEN;
  k.named('cityGarden', () =>
    k.at(cx, y, cz, 0, () => {
      // A gravel path round the pond, and paths out to the garden's edge.
      const ring = new THREE.RingGeometry(pond + 1.5, pond + 4, 28, 1).rotateX(-Math.PI / 2);
      k.add(ring, 0xd9cfb6, new THREE.Matrix4().makeTranslation(0, 0.06, 0));
      for (const a of [0.3, 2.2, 4.1]) {
        k.at(Math.cos(a) * (pond + 13), 0, Math.sin(a) * (pond + 13), -a, () =>
          k.box(18, 0.1, 2.6, 0xd9cfb6),
        );
      }
      // A little fountain in the pond.
      k.cyl(1.6, 1.8, 0.5, 10, 0xb9b3a7, 0, -0.6);
      k.cyl(0.25, 0.3, 1.6, 6, 0xb9b3a7, 0, -0.2);
      // Flower beds: tulips in red, yellow and purple.
      const beds = [0xd8443a, 0xf0c53c, 0x8f5bb5, 0xe86f9a];
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + 0.2;
        const r = pond + 7;
        k.cyl(1.7, 1.9, 0.35, 10, 0x6a4a35, Math.cos(a) * r, 0, Math.sin(a) * r);
        k.cyl(1.5, 1.5, 0.3, 10, beds[i % beds.length], Math.cos(a) * r, 0.3, Math.sin(a) * r);
      }
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        k.at(Math.cos(a) * (pond + 5), 0, Math.sin(a) * (pond + 5), -a + Math.PI / 2, () => {
          k.box(1.8, 0.1, 0.5, 0x7a5a3c, 0, 0.45);
          k.box(1.8, 0.5, 0.1, 0x7a5a3c, 0, 0.55, 0.25);
          for (const sx of [-0.7, 0.7]) k.box(0.1, 0.45, 0.5, 0x2c2f33, sx);
        });
      }
    }),
  );
}

/**
 * Karczówka's monastery on the hill's top: the white baroque church with its tower, and the
 * cloister's wings under red roofs. Built large, to read from across the city.
 */
export function karczowka(k: Kit, terrain: Terrain): void {
  const { cx, cz } = KARCZOWKA;
  const y = terrain.heightAt(cx, cz) - 0.5;
  const white = 0xf2efe8;
  const roof = 0xa8492f;
  k.named('karczowka', () =>
    k.at(cx, y, cz, 0.4, () => {
      // The church: nave, a twin-pilaster facade with a tower over it, looking east.
      k.box(16, 15, 34, white);
      k.gableRoof(16.6, 34.6, 7, roof, 0, 15);
      k.box(9, 30, 9, white, 0, 0, 19);
      k.hipRoof(9.6, 9.6, 3.5, 0x4a5a52, 0, 30, 19);
      k.lathe(
        [
          [0, 0],
          [2.6, 0],
          [2.2, 2.5],
          [0.9, 4],
          [0.9, 5.5],
          [0.15, 9],
          [0, 9],
        ],
        8,
        0x4a5a52,
        0,
        33.5,
        19,
      );
      // The cloister: three wings round a yard behind the church.
      for (const [w, d, x, z] of [
        [12, 40, -16, -4],
        [40, 12, -4, -26],
        [12, 30, 14, -15],
      ])
        k.at(x, 0, z, 0, () => {
          k.box(w, 10, d, 0xebe6da);
          k.hipRoof(w + 0.6, d + 0.6, 5, roof, 0, 10);
        });
    }),
  );
}

/** A house of the town: walls (tinted per instance) under a red hip roof. */
function houseGeometry(): THREE.BufferGeometry {
  const walls = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0).toNonIndexed();
  const roof = new THREE.ConeGeometry(Math.SQRT1_2 * 1.08, 0.45, 4, 1)
    .rotateY(Math.PI / 4)
    .translate(0, 1.225, 0)
    .toNonIndexed();
  const paint = (g: THREE.BufferGeometry, hex: number) => {
    const c = new THREE.Color(hex);
    const n = g.getAttribute('position').count;
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.deleteAttribute('uv');
    return g;
  };
  const out = new THREE.BufferGeometry();
  const parts = [paint(walls, 0xffffff), paint(roof, 0xc0583c)];
  const pos: number[] = [];
  const col: number[] = [];
  for (const p of parts) {
    pos.push(...p.getAttribute('position').array);
    col.push(...p.getAttribute('color').array);
    p.dispose();
  }
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  out.computeVertexNormals();
  return out;
}

/** Is (x, z) somewhere the town's houses may stand? */
export type HouseSite = (x: number, z: number) => boolean;

/**
 * The town's residential fabric: houses on a loose grid in the gaps round the centre (one
 * instanced mesh; no shadows beyond the street).
 */
export function buildHouses(
  terrain: Terrain,
  site: HouseSite,
  seed: number,
): { mesh: THREE.InstancedMesh; taken: (x: number, z: number) => boolean } {
  const rnd = mulberry32(seed);
  const walls = [0xf1e6d2, 0xe9dcc4, 0xf4efe6, 0xe3d6c6, 0xefe2c9, 0xd9d3c8];
  const list: { m: THREE.Matrix4; c: number }[] = [];
  const GRID = 22;
  const cell = (x: number, z: number) =>
    `${Math.round((x + 640) / GRID)},${Math.round((z + 690) / GRID)}`;
  const cells = new Set<string>();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  for (let gx = -640; gx < 940; gx += GRID)
    for (let gz = -690; gz < 880; gz += GRID) {
      const x = gx + (rnd() - 0.5) * 8;
      const z = gz + (rnd() - 0.5) * 8;
      const w = 8 + rnd() * 6;
      const d = 9 + rnd() * 7;
      const h = 6 + rnd() * 7;
      if (rnd() < 0.62 || !site(x, z)) continue;
      // Level ground only: houses do not climb the hills.
      const y = Math.min(
        terrain.heightAt(x - w / 2, z - d / 2),
        terrain.heightAt(x + w / 2, z - d / 2),
        terrain.heightAt(x - w / 2, z + d / 2),
        terrain.heightAt(x + w / 2, z + d / 2),
      );
      if (terrain.heightAt(x, z) - y > 2.5) continue;
      q.setFromAxisAngle(up, Math.round(rnd() * 3) * (Math.PI / 2) + (rnd() - 0.5) * 0.2);
      const m = new THREE.Matrix4().compose(
        new THREE.Vector3(x, y - 0.3, z),
        q,
        new THREE.Vector3(w, h, d),
      );
      list.push({ m, c: walls[Math.floor(rnd() * walls.length)] });
      cells.add(cell(gx, gz));
    }
  // Lambert: far cheaper to shade than the standard material, and these are many, plain walls.
  const im = new THREE.InstancedMesh(
    houseGeometry(),
    new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }),
    Math.max(1, list.length),
  );
  im.count = list.length;
  const c = new THREE.Color();
  list.forEach((h, i) => {
    im.setMatrixAt(i, h.m);
    im.setColorAt(i, c.setHex(h.c));
  });
  // (Neither casting nor receiving shadows: the shadow box barely reaches past the street.)
  im.name = 'houses';
  return { mesh: im, taken: (x, z) => cells.has(cell(x, z)) };
}

/**
 * Petals drifting down from the blossoming trees: a few per tree, each falling from the crown
 * to the ground on a loop, swaying in a light east wind. Visual only; positions are a pure
 * function of time.
 */
export function buildPetals(
  trees: { x: number; y: number; z: number; top: number }[],
  seed: number,
): { points: THREE.Points; update(time: number): void } {
  const rnd = mulberry32(seed);
  const PER = 9;
  const n = trees.length * PER;
  const base = new Float32Array(n * 3);
  const fall = new Float32Array(n);
  const phase = new Float32Array(n);
  trees.forEach((tr, i) => {
    for (let k = 0; k < PER; k++) {
      const j = i * PER + k;
      const a = rnd() * Math.PI * 2;
      const r = rnd() * 2.6;
      base[j * 3] = tr.x + Math.cos(a) * r;
      base[j * 3 + 1] = tr.y + tr.top;
      base[j * 3 + 2] = tr.z + Math.sin(a) * r;
      fall[j] = tr.top - 0.2;
      phase[j] = rnd();
    }
  });
  const pos = new Float32Array(n * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const points = new THREE.Points(
    geo,
    new THREE.PointsMaterial({ color: 0xf9d4e2, size: 0.22, sizeAttenuation: true }),
  );
  points.name = 'petals';
  points.frustumCulled = false;
  const update = (time: number) => {
    for (let j = 0; j < n; j++) {
      const p = (time * 0.12 + phase[j]) % 1;
      const sway = Math.sin(time * 1.7 + phase[j] * 40);
      pos[j * 3] = base[j * 3] + p * 3.2 + sway * 0.5;
      pos[j * 3 + 1] = base[j * 3 + 1] - p * fall[j];
      pos[j * 3 + 2] = base[j * 3 + 2] + Math.cos(time * 1.3 + phase[j] * 30) * 0.5;
    }
    geo.getAttribute('position').needsUpdate = true;
  };
  update(0);
  geo.computeBoundingSphere();
  return { points, update };
}

/**
 * The Świętokrzyskie Mountains on the horizon: long, low, forested ridges in three haze
 * layers, Łysica to the east-south-east and Łysa Góra (with the Święty Krzyż mast) further to
 * the east-north-east, pale rubble fields (gołoborze) on their crests.
 */
export const RIDGE_CENTRE = { cx: 145, cz: 95 };
const LYSICA = 0.3;
const LYSA_GORA = -0.18;

export const RIDGES: Layer[] = (() => {
  const near = ridges(5, 78, 22, 2.5);
  const mid = ridges(17, 112, 30, 2.5);
  const far = ridges(29, 150, 28, 2);
  return [
    { r: 1150, top: 0x3e5a3c, foot: 0x9fb09a, height: (th) => near(th) },
    {
      r: 1330,
      top: 0x56705f,
      foot: 0xb3bfb8,
      height: (th) => mid(th) + peak(th, LYSICA, 75, 0.16),
    },
    {
      r: 1520,
      top: 0x7b8e9c,
      foot: 0xc8d1d6,
      height: (th) => far(th) + peak(th, LYSA_GORA, 70, 0.2),
    },
  ];
})();

export function buildRidges(): THREE.Group {
  return buildPanorama(RIDGE_CENTRE, RIDGES, {
    mist: null,
    sunTheta: Math.atan2(-25, 90), // the morning sun, east
    sunTint: 0xfff0d2,
    // Gołoborze: pale rubble on the crests near Łysica and Łysa Góra.
    crest: (th, layer) => {
      const near = (t0: number) => Math.abs(Math.atan2(Math.sin(th - t0), Math.cos(th - t0)));
      if (layer === 1 && near(LYSICA) < 0.08 && Math.sin(th * 120) > 0) return 0x9d9f94;
      if (layer === 2 && near(LYSA_GORA) < 0.07 && Math.sin(th * 110) > 0) return 0xa9b0b4;
      return null;
    },
    extra: (push, idx) => {
      // The Święty Krzyż mast on Łysa Góra.
      const layer = RIDGES[2];
      mast(
        push,
        idx,
        {
          x: RIDGE_CENTRE.cx + Math.cos(LYSA_GORA) * layer.r,
          y: layer.height(LYSA_GORA),
          z: RIDGE_CENTRE.cz + Math.sin(LYSA_GORA) * layer.r,
        },
        60,
        2.6,
      );
    },
  });
}

export { POND, quarryE };
