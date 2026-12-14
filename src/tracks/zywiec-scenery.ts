import * as THREE from 'three';
import { mulberry32 } from '../util/rng';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Kit } from './kit';
import type { Track } from './track';
import { color, edgeAt, ribbon, runsWhere, type Edge } from './track-mesh';
import {
  bellTower,
  chineseHouse,
  coCathedral,
  florianFountain,
  lamp,
  newCastle,
  oldCastle,
  townHall,
} from './zywiec-landmarks';
import { buildMountains } from './zywiec-mountains';
import { buildTown } from './zywiec-town';
import { buildTerrain, LAKE, LAKE_Y, lakeE, VALLEY_Y, type Terrain } from './zywiec-terrain';

type Disposable = { dispose(): void };

/**
 * Żywiec: the basin's ground, Lake Żywiec and the dam, the landmarks and the town round them,
 * the autumn forest, and the Beskid mountains all round.
 */
export function buildZywiecScenery(
  t: Track,
  group: THREE.Group,
  disposables: Disposable[],
): { update(time: number): void } {
  const rnd = mulberry32(t.def.seed);
  const add = (o: THREE.Mesh | THREE.InstancedMesh, ...ds: Disposable[]) => {
    group.add(o);
    disposables.push(o.geometry, ...ds);
    if (!Array.isArray(o.material)) disposables.push(o.material);
    return o;
  };

  const terrain = buildTerrain(t);
  add(terrainMesh(terrain));

  // Lake Żywiec: a still surface at the reservoir level, warm with the low sun.
  const lakeShape = new THREE.Shape();
  for (let k = 0; k <= 96; k++) {
    const a = (k / 96) * Math.PI * 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    // Superellipse (power 4), slightly larger than the shore so it meets rising ground.
    const x = LAKE.cx + 1.03 * LAKE.rx * Math.sign(c) * Math.sqrt(Math.abs(c));
    const z = LAKE.cz + 1.03 * LAKE.rz * Math.sign(s) * Math.sqrt(Math.abs(s));
    if (k === 0) lakeShape.moveTo(x, -z);
    else lakeShape.lineTo(x, -z);
  }
  const lake = add(
    new THREE.Mesh(
      new THREE.ShapeGeometry(lakeShape, 4),
      new THREE.MeshStandardMaterial({ color: 0x5a9cb8, roughness: 0.25, metalness: 0.05 }),
    ),
  );
  lake.rotation.x = -Math.PI / 2;
  lake.position.y = LAKE_Y;
  lake.receiveShadow = true;

  // The river below the dam.
  const river = add(
    new THREE.Mesh(
      new THREE.PlaneGeometry(26, 300),
      new THREE.MeshStandardMaterial({ color: 0x4d8199, roughness: 0.3 }),
    ),
  );
  river.rotation.x = -Math.PI / 2;
  river.position.set(60, VALLEY_Y + 0.3, -395);

  // Walls under the road edges: tall concrete faces on the dam, short skirts elsewhere
  // (hidden in the ground, they close any gap between the road and the terrain).
  const concrete = color(0xbdb7aa);
  const wall = t.wallOffset;
  for (const side of [1, -1]) {
    const top = edgeAt(t, side * wall, -0.4);
    const bottom: Edge = (i) => {
      const [x, y, z] = top(i);
      return [x, terrain.isDam(i) ? VALLEY_Y - 2 : y - 3, z];
    };
    add(
      new THREE.Mesh(
        ribbon(t, top, bottom, () => concrete),
        flatSide(),
      ),
    );
  }
  // The dam crest: a parapet along the top of each face.
  for (const [from, to] of runsWhere(t.n, terrain.isDam, 0)) {
    for (const side of [1, -1]) {
      add(
        new THREE.Mesh(
          ribbon(
            t,
            edgeAt(t, side * (wall + 0.6), 0.2),
            edgeAt(t, side * wall, 0.2),
            () => concrete,
            1,
            from,
            to,
            false,
          ),
          flatSide(),
        ),
      );
    }
  }

  const landmarks = buildLandmarks(terrain);
  add(landmarks.mesh);
  const town = buildTown(t, terrain, { avoid: landmarks.kit.footprints.map((f) => f.box) });
  add(town.mesh);

  // The forest: spruce, beech and larch in autumn colours, on the slopes round the basin.
  const taken = [...landmarks.kit.footprints, ...town.kit.footprints].map((f) =>
    f.box.clone().expandByScalar(2),
  );
  for (const m of buildForest(t, terrain, rnd, taken)) add(m);

  // The Beskid panorama: hazy mountain rings and mist beyond the basin.
  const mountains = buildMountains();
  for (const m of mountains.children as THREE.Mesh[]) add(m);

  return { update() {} };
}

/** Where each landmark stands: world position, turn, footprint half-sizes (for the ground). */
export const LANDMARKS = {
  townHall: { x: 0, z: 1, ry: 0, hw: 15, hd: 9 },
  fountain: { x: 15, z: -13, ry: 0, hw: 3.5, hd: 3.5 },
  bellTower: { x: 30, z: -53, ry: 0, hw: 4.5, hd: 4.5 },
  coCathedral: { x: -2, z: -66, ry: 0, hw: 27, hd: 9 },
  oldCastle: { x: -6, z: 64.5, ry: Math.PI / 2, hw: 15, hd: 16 },
  chineseHouse: { x: 40, z: 70, ry: 0.3, hw: 5.5, hd: 5.5 },
  newCastle: { x: 40, z: 136, ry: 0, hw: 30, hd: 10 },
} as const;

const LAMPS: [number, number][] = [
  [-18, -12],
  [18, -12],
  [-18, 13],
  [18, 13],
  [-6, -13],
  [6, -13],
  [-6, 14],
  [6, 14],
];

/** The landmarks, merged into one mesh, each standing on the lowest ground under it. */
export function buildLandmarks(terrain: Terrain): { mesh: THREE.Mesh; kit: Kit } {
  const k = new Kit();
  const ground = (x: number, z: number, hw: number, hd: number) => {
    let y = Infinity;
    for (const a of [-1, 0, 1])
      for (const b of [-1, 0, 1]) y = Math.min(y, terrain.heightAt(x + a * hw, z + b * hd));
    return y;
  };
  const builders: Record<keyof typeof LANDMARKS, (k: Kit) => void> = {
    townHall,
    fountain: florianFountain,
    bellTower,
    coCathedral,
    oldCastle,
    chineseHouse,
    newCastle,
  };
  for (const [name, p] of Object.entries(LANDMARKS)) {
    const build = builders[name as keyof typeof LANDMARKS];
    k.named(name, () => k.at(p.x, ground(p.x, p.z, p.hw, p.hd) - 0.15, p.z, p.ry, () => build(k)));
  }
  LAMPS.forEach(([x, z], i) =>
    k.named(`lamp${i}`, () => k.at(x, terrain.heightAt(x, z) - 0.1, z, 0, () => lamp(k))),
  );
  const mesh = k.build(
    new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.85 }),
  );
  return { mesh, kit: k };
}

/** Trees closer than this (m) to the road cast shadows. */
const NEAR_TREES = 150;

/** Species of the forest: instanced meshes (near and far), coloured per tree. */
const SPECIES = {
  spruce: { share: 0.5, colours: [0x2c4a2e, 0x2f5233, 0x263f2a, 0x34563a] },
  beech: { share: 0.32, colours: [0xc9682a, 0xb5482a, 0xd98a2f, 0xa8562a, 0xc77a3a] },
  larch: { share: 0.18, colours: [0xd9a63c, 0xc8922f, 0xe0b550] },
} as const;

function spruceGeometry(): THREE.BufferGeometry {
  // Two stacked cones: a layered spruce.
  const lower = new THREE.ConeGeometry(2.4, 6, 7).translate(0, 4.2, 0);
  const upper = new THREE.ConeGeometry(1.7, 5, 7).translate(0, 7.6, 0);
  const trunk = new THREE.CylinderGeometry(0.25, 0.35, 1.6, 5).translate(0, 0.8, 0);
  return mergeGeometries([lower, upper, trunk].map((g) => g.toNonIndexed()))!;
}

/**
 * Trees in patches on the slopes and in the castle park, clear of the road, the lake, the
 * buildings and the Rynek. Denser on the hills, thinning out into the fog.
 */
export function buildForest(
  t: Track,
  terrain: Terrain,
  rnd: () => number,
  taken: THREE.Box3[],
  count = 1500,
): THREE.InstancedMesh[] {
  const wall = t.wallOffset;
  type Tree = { m: THREE.Matrix4; c: number; near: boolean };
  const lists: Record<keyof typeof SPECIES, Tree[]> = { spruce: [], beech: [], larch: [] };
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const patch = (x: number, z: number) =>
    Math.sin(x * 0.013 + 1.7) * Math.sin(z * 0.011 - 0.4) + Math.sin((x - z) * 0.007) * 0.6;
  const inPark = (x: number, z: number) => x > 5 && x < 80 && z > 75 && z < 150;
  let guard = 0;
  let total = 0;
  while (total < count && guard++ < 60000) {
    const park = rnd() < 0.03;
    const r = park ? 0 : 90 + rnd() * 640;
    const a = rnd() * Math.PI * 2;
    const x = park ? 8 + rnd() * 70 : 40 + Math.cos(a) * r;
    const z = park ? 78 + rnd() * 70 : -90 + Math.sin(a) * r;
    const y = terrain.heightAt(x, z);
    if (lakeE(x, z) < 1.08 || y < VALLEY_Y + 1) continue; // not in the lake or the river
    if (!park && !inPark(x, z)) {
      // Patches: dense on the hills, scattered on the valley floor.
      const hill = Math.min(1, Math.max(0, (y - 3) / 20));
      if (patch(x, z) + hill * 1.2 < 0.2 + rnd() * 0.6) continue;
    }
    if (Math.hypot(x, z) < 70) continue; // keep the Rynek open
    const c = t.pointAt(t.project(x, y, z).s, 0);
    const toRoad = Math.hypot(x - c.x, z - c.z);
    if (toRoad < wall + 5) continue;
    if (taken.some((b) => x > b.min.x && x < b.max.x && z > b.min.z && z < b.max.z)) continue;
    const roll = rnd();
    const kind: keyof typeof SPECIES = park
      ? 'beech'
      : roll < SPECIES.spruce.share + Math.min(0.25, Math.max(0, (y - 15) / 80))
        ? 'spruce'
        : roll < 0.84
          ? 'beech'
          : 'larch';
    const sc = 0.75 + rnd() * 0.65;
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y - 0.25, z),
      q.setFromEuler(e.set(0, rnd() * Math.PI * 2, 0)),
      new THREE.Vector3(sc, sc * (0.9 + rnd() * 0.3), sc),
    );
    const colours = SPECIES[kind].colours;
    lists[kind].push({
      m,
      c: colours[Math.floor(rnd() * colours.length)],
      near: toRoad < NEAR_TREES,
    });
    total++;
  }
  const beechGeo = mergeGeometries(
    [
      new THREE.IcosahedronGeometry(2.8, 0).translate(0, 4.6, 0),
      new THREE.IcosahedronGeometry(1.9, 0).translate(0.9, 6.4, 0.4),
      new THREE.CylinderGeometry(0.25, 0.35, 2.6, 5).translate(0, 1.3, 0),
    ].map((g) => g.toNonIndexed()),
  )!;
  const larchGeo = mergeGeometries(
    [
      new THREE.ConeGeometry(1.6, 9, 6).translate(0, 5.6, 0),
      new THREE.CylinderGeometry(0.2, 0.3, 1.4, 5).translate(0, 0.7, 0),
    ].map((g) => g.toNonIndexed()),
  )!;
  const geos = { spruce: spruceGeometry(), beech: beechGeo, larch: larchGeo };
  // Far away (a few pixels tall, in the haze) a tree is one simple shape.
  const farGeos = {
    spruce: new THREE.ConeGeometry(2.3, 10, 5).translate(0, 5, 0),
    beech: new THREE.IcosahedronGeometry(3, 0).translate(0, 4.8, 0),
    larch: new THREE.ConeGeometry(1.6, 9, 4).translate(0, 5, 0),
  };
  const out: THREE.InstancedMesh[] = [];
  const col = new THREE.Color();
  for (const kind of Object.keys(lists) as (keyof typeof SPECIES)[]) {
    // Trees near the road cast shadows; far ones (outside the shadow box anyway) don't, so
    // the shadow pass skips them.
    for (const near of [true, false]) {
      const list = lists[kind].filter((tr) => tr.near === near);
      const im = new THREE.InstancedMesh(
        near ? geos[kind] : farGeos[kind],
        new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true }),
        Math.max(1, list.length),
      );
      im.count = list.length;
      list.forEach(({ m, c }, i) => {
        im.setMatrixAt(i, m);
        im.setColorAt(i, col.setHex(c));
      });
      im.name = near ? kind : `${kind}-far`;
      im.castShadow = near;
      out.push(im);
    }
  }
  return out;
}

function flatSide(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    side: THREE.DoubleSide,
  });
}

/** The basin's ground: one mesh, coloured by height (shore, meadow, autumn slopes). */
function terrainMesh(terrain: Terrain): THREE.Mesh {
  const { xs, zs, heights } = terrain;
  const n = xs.length;
  const nz = zs.length;
  const pos = new Float32Array(n * nz * 3);
  const col = new Float32Array(n * nz * 3);
  const meadow = color(0x8a9a4b);
  const shore = color(0xb9a77a);
  const autumn = color(0xa2632f);
  const bed = color(0x55684f);
  const high = color(0x6e5a3e);
  const c = new THREE.Color();
  for (let a = 0; a < nz; a++) {
    for (let b = 0; b < n; b++) {
      const v = a * n + b;
      const y = heights[v];
      pos.set([xs[b], y, zs[a]], v * 3);
      const e = lakeE(xs[b], zs[a]);
      if (e < 0.97) c.copy(bed);
      else if (e < 1.12 && y < LAKE_Y + 1.2) c.copy(shore);
      else c.copy(meadow).lerp(autumn, Math.min(1, Math.max(0, (y - 4) / 18)));
      if (y > 40) c.lerp(high, Math.min(1, (y - 40) / 30));
      // A little variation, so the slopes are not flat colour.
      const j = (Math.sin(v * 12.9898) * 43758.5453) % 1;
      c.offsetHSL(0, 0, j * 0.03);
      col.set([c.r, c.g, c.b], v * 3);
    }
  }
  const idx: number[] = [];
  for (let a = 0; a < nz - 1; a++) {
    for (let b = 0; b < n - 1; b++) {
      const v00 = a * n + b;
      const v10 = v00 + 1;
      const v01 = v00 + n;
      const v11 = v01 + 1;
      // Split along v10–v01 (as Terrain.heightAt assumes); faces point up.
      idx.push(v00, v01, v10, v10, v01, v11);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true }),
  );
  mesh.receiveShadow = true;
  return mesh;
}
