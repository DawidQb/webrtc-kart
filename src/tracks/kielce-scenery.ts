import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../util/rng';
import { KIELCE, QUARRY, SILNICA } from './kielce';
import {
  amphitheatre,
  buildHouses,
  buildPetals,
  buildQuarry,
  buildRidges,
  cityGarden,
  karczowka,
  rimMonument,
} from './kielce-nature';
import { buildTerrain, GARDEN, KARCZOWKA, onBridge, POND, quarryE } from './kielce-terrain';
import { buildStreet } from './kielce-street';
import { terrainMesh, type Terrain } from './terrain';
import type { Track } from './track';
import { color, edgeAt, ribbon, type Edge } from './track-mesh';

type Disposable = { dispose(): void };

/**
 * Kielce: the city's ground with Castle Hill, the Silnica and the Kadzielnia quarry; the
 * landmarks and Sienkiewicza Street; the quarry's cliffs, the parks in blossom, the town's
 * houses, Karczówka and the Świętokrzyskie ridges round it all.
 */
export function buildKielceScenery(
  t: Track,
  group: THREE.Group,
  disposables: Disposable[],
): { update(time: number): void } {
  const rnd = mulberry32(t.def.seed);
  const add = <T extends THREE.Mesh | THREE.Points>(o: T): T => {
    group.add(o);
    disposables.push(o.geometry);
    if (!Array.isArray(o.material)) disposables.push(o.material);
    return o;
  };

  const terrain = buildTerrain(t);
  add(groundMesh(terrain));

  // The Silnica in its channel, and the Szmaragdowe pond on the quarry floor.
  const river = add(
    new THREE.Mesh(
      new THREE.PlaneGeometry(13, 380),
      new THREE.MeshStandardMaterial({ color: 0x5b8a8f, roughness: 0.3 }),
    ),
  );
  river.rotation.x = -Math.PI / 2;
  river.position.set(SILNICA.x, SILNICA.y, 80 - 190);
  const pond = add(
    new THREE.Mesh(
      new THREE.CircleGeometry(POND.r, 32),
      new THREE.MeshStandardMaterial({ color: 0x2fa58a, roughness: 0.2 }),
    ),
  );
  pond.rotation.x = -Math.PI / 2;
  pond.position.set(POND.cx, POND.y, POND.cz);
  const gardenPond = add(
    new THREE.Mesh(
      new THREE.CircleGeometry(GARDEN.pond, 28),
      new THREE.MeshStandardMaterial({ color: 0x6f9fa3, roughness: 0.25 }),
    ),
  );
  gardenPond.rotation.x = -Math.PI / 2;
  gardenPond.position.set(GARDEN.cx, GARDEN.y - 0.35, GARDEN.cz);
  add(buildQuarry(t, terrain));
  for (const o of buildRidges().children) add(o as THREE.Mesh);

  // Walls under the road edges: short skirts hidden in the ground, and the bridge's sides
  // down to the river.
  const stone = color(0xb9b2a5);
  for (const side of [1, -1]) {
    const top = edgeAt(t, side * t.wallOffset, -0.4);
    const bottom: Edge = (i) => {
      const [x, y, z] = top(i);
      return [x, onBridge(t, i) ? SILNICA.y - 2 : y - 3, z];
    };
    add(
      new THREE.Mesh(
        ribbon(t, top, bottom, () => stone),
        sides(),
      ),
    );
  }

  // The landmarks and Sienkiewicza Street: one merged mesh, plus the fountain jets.
  // (The amphitheatre, the monument, the garden and Karczówka share the street's mesh.)
  const street = buildStreet(t, terrain);
  amphitheatre(street.kit, terrain);
  rimMonument(street.kit, terrain);
  cityGarden(street.kit);
  karczowka(street.kit, terrain);
  const footprints = street.kit.footprints.map((f) => f.box);
  add(street.kit.build(new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true })));
  add(street.jets.mesh);
  const houses = buildHouses(
    terrain,
    (x, z) => houseSite(t, terrain, footprints, x, z),
    t.def.seed,
  );
  add(houses.mesh);
  const forest = trees(t, terrain, rnd, footprints, houses.taken);
  for (const m of forest.meshes) add(m);
  const petals = buildPetals(forest.blossoms, t.def.seed + 7);
  add(petals.points);

  return {
    update: (time) => {
      street.jets.update(time);
      petals.update(time);
    },
  };
}

function sides(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    side: THREE.DoubleSide,
  });
}

/** Fresh May green; pale limestone on the quarry walls and floor; a river bed. */
function groundMesh(terrain: Terrain): THREE.Mesh {
  const lawn = color(0x86b85e);
  const meadow = color(0x9cc46a);
  const rock = color(0xd8d3c4);
  const floor = color(0xb8b29c);
  const hills = color(0x4f6e3d);
  const bed = color(0x6f7a5e);
  return terrainMesh(terrain, (x, y, z, c) => {
    const e = quarryE(x, z);
    if (e < 1.02 && y < QUARRY.rimY - 0.5) c.copy(y < QUARRY.floorY + 0.6 ? floor : rock);
    else if (Math.abs(x - SILNICA.x) < 7 && z < 80 && y < SILNICA.y) c.copy(bed);
    else c.copy(lawn).lerp(meadow, 0.5 + 0.5 * Math.sin(x * 0.05) * Math.cos(z * 0.04));
    if (y > 16) c.lerp(hills, Math.min(1, (y - 16) / 20));
  });
}

/** Distance from (x, z) to the road's centre line, and the lap fraction there. */
function toRoad(t: Track, x: number, y: number, z: number): { d: number; f: number } {
  const s = t.project(x, y, z).s;
  const c = t.pointAt(s, 0);
  return { d: Math.hypot(x - c.x, z - c.z), f: s / t.length };
}

/** Castle Hill's top (the palace and the cathedral). */
const CASTLE = { x: -150, z: -80 };

/** May the town's houses stand at (x, z)? Not on the road, the landmarks, parks or hills. */
function houseSite(t: Track, terrain: Terrain, avoid: THREE.Box3[], x: number, z: number) {
  const r = Math.hypot(x - 145, z - 95);
  if (r > 520) return false;
  if (quarryE(x, z) < 1.3) return false;
  if (Math.abs(x - SILNICA.x) < 24 && z < 110) return false;
  if (Math.hypot(x - GARDEN.cx, z - GARDEN.cz) < GARDEN.r + 12) return false;
  if (Math.hypot(x - CASTLE.x, z - CASTLE.z) < 95) return false;
  if (Math.hypot(x - KARCZOWKA.cx, z - KARCZOWKA.cz) < KARCZOWKA.r * 1.6) return false;
  if (terrain.heightAt(x, z) > 24) return false;
  if (avoid.some((b) => x > b.min.x - 9 && x < b.max.x + 9 && z > b.min.z - 9 && z < b.max.z + 9))
    return false;
  return toRoad(t, x, terrain.heightAt(x, z), z).d > t.wallOffset + 14;
}

/** Blossom: white and pink fruit trees and magnolias. */
const BLOSSOM = [0xf7f2f4, 0xf4c0d2, 0xeaa0c0, 0xfbe3ec];
/** Fresh May greens, and the darker firs of Karczówka. */
const GREENS = [0x7fbf4d, 0x95cf5a, 0x6aa842, 0xa7d46f];
const FIRS = [0x3f6a3a, 0x4d7a3f, 0x365c33];

/** Where trees blossom: Castle Hill's slopes, the City Garden, round Kadzielnia. */
function blossomZone(x: number, z: number, f: number): boolean {
  // Not on Sienkiewicza Street (its trees are the street's own).
  if (f > KIELCE.sienkiewicza.from && f < KIELCE.sienkiewicza.to) return false;
  if (Math.hypot(x - CASTLE.x, z - CASTLE.z) < 150) return true;
  if (Math.hypot(x - GARDEN.cx, z - GARDEN.cz) < GARDEN.r + 10) return true;
  const e = quarryE(x, z);
  return e > 0.45 && e < 1.6;
}

/**
 * Trees: fresh green and, in the parks and round the quarry, in blossom; a forest on
 * Karczówka; scattered trees out to the hills. Those near the road cast shadows.
 */
function trees(
  t: Track,
  terrain: Terrain,
  rnd: () => number,
  avoid: THREE.Box3[],
  taken: (x: number, z: number) => boolean,
): {
  meshes: THREE.InstancedMesh[];
  /** Blossoming trees near the road (for the petals). */
  blossoms: { x: number; y: number; z: number; top: number }[];
} {
  // A crown on a trunk, coloured per tree (the trunk stays dark: its vertex colour is brown).
  const crown = new THREE.IcosahedronGeometry(2.6, 0).translate(0, 4.6, 0);
  const trunk = new THREE.CylinderGeometry(0.22, 0.3, 2.6, 5).translate(0, 1.3, 0);
  const paint = (g: THREE.BufferGeometry, hex: number) => {
    const c = new THREE.Color(hex);
    const n = g.getAttribute('position').count;
    g.setAttribute(
      'color',
      new THREE.Float32BufferAttribute(
        Array.from({ length: n * 3 }, (_, i) => [c.r, c.g, c.b][i % 3]),
        3,
      ),
    );
    return g.index ? g.toNonIndexed() : g;
  };
  const geo = mergeGeometries([paint(crown, 0xffffff), paint(trunk, 0x3a2c22)])!;
  // Far away, a simpler tree: an octahedron on a three-sided trunk.
  const farCrown = new THREE.OctahedronGeometry(2.7, 0).scale(1, 0.9, 1).translate(0, 4.6, 0);
  const farTrunk = new THREE.CylinderGeometry(0.22, 0.3, 2.6, 3, 1, true).translate(0, 1.3, 0);
  const farGeo = mergeGeometries([paint(farCrown, 0xffffff), paint(farTrunk, 0x3a2c22)])!;
  for (const g of [crown, trunk, farCrown, farTrunk]) g.dispose();
  const placed: { m: THREE.Matrix4; c: number; near: boolean }[] = [];
  const blossoms: { x: number; y: number; z: number; top: number }[] = [];
  const pick = (list: number[]) => list[Math.floor(rnd() * list.length)];
  const plant = (x: number, z: number, scale: number, colour: (f: number, d: number) => number) => {
    const y = terrain.heightAt(x, z);
    const road = toRoad(t, x, y, z);
    if (road.d < t.wallOffset + 4) return;
    if (Math.abs(x - SILNICA.x) < 9 && z < 80) return;
    if (Math.hypot(x - POND.cx, z - POND.cz) < POND.r + 2) return;
    if (Math.hypot(x - GARDEN.cx, z - GARDEN.cz) < GARDEN.pond + 5) return;
    if (taken(x, z)) return;
    if (avoid.some((b) => x > b.min.x - 2 && x < b.max.x + 2 && z > b.min.z - 2 && z < b.max.z + 2))
      return;
    const sc = scale * (0.8 + rnd() * 0.6);
    const c = colour(road.f, road.d);
    placed.push({
      m: new THREE.Matrix4().compose(
        new THREE.Vector3(x, y - 0.2, z),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * 6.28),
        new THREE.Vector3(sc, sc, sc),
      ),
      c,
      near: road.d < 60,
    });
    if (BLOSSOM.includes(c) && road.d < 90) blossoms.push({ x, y, z, top: 6.5 * sc });
  };
  // Round the lap: green, blossoming in the parks and round the quarry.
  for (let n = 0; n < 6000 && placed.length < 750; n++) {
    const x = -300 + rnd() * 880;
    const z = -140 + rnd() * 460;
    plant(x, z, 1, (f) => (blossomZone(x, z, f) && rnd() < 0.55 ? pick(BLOSSOM) : pick(GREENS)));
  }
  // The City Garden: a ring of trees round its lawn.
  for (let n = 0; n < 40; n++) {
    const a = rnd() * Math.PI * 2;
    const r = GARDEN.pond + 9 + rnd() * (GARDEN.r - GARDEN.pond - 6);
    plant(GARDEN.cx + Math.cos(a) * r, GARDEN.cz + Math.sin(a) * r, 1, () =>
      rnd() < 0.6 ? pick(BLOSSOM) : pick(GREENS),
    );
  }
  // Karczówka's forest.
  for (let n = 0; n < 260; n++) {
    const a = rnd() * Math.PI * 2;
    const r = Math.sqrt(rnd()) * KARCZOWKA.r * 1.5;
    const x = KARCZOWKA.cx + Math.cos(a) * r;
    const z = KARCZOWKA.cz + Math.sin(a) * r;
    if (r < 32) continue; // the monastery's clearing
    plant(x, z, 1.6, () => pick(FIRS));
  }
  // Scattered trees and copses out to the hills.
  for (let n = 0; n < 5000 && placed.length < 1350; n++) {
    const a = rnd() * Math.PI * 2;
    const r = 420 + rnd() * 330;
    const x = 145 + Math.cos(a) * r;
    const z = 95 + Math.sin(a) * r;
    if (Math.sin(x * 0.02) * Math.sin(z * 0.017) < 0.1) continue;
    plant(x, z, 1.5, () => pick(rnd() < 0.4 ? FIRS : GREENS));
  }
  // Trees near the road cast shadows; the rest (mostly outside the shadow box) don't, so the
  // shadow pass skips them.
  const c = new THREE.Color();
  const meshes = [true, false].map((near) => {
    const list = placed.filter((p) => p.near === near);
    const im = new THREE.InstancedMesh(
      near ? geo : farGeo,
      near
        ? new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, flatShading: true })
        : new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, flatShading: true }),
      Math.max(1, list.length),
    );
    im.count = list.length;
    list.forEach((p, k) => {
      im.setMatrixAt(k, p.m);
      im.setColorAt(k, c.setHex(p.c));
    });
    im.castShadow = near;
    im.name = near ? 'trees' : 'trees-far';
    return im;
  });
  return { meshes, blossoms };
}
