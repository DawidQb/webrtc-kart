import * as THREE from 'three';
import { mulberry32 } from '../util/rng';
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
import {
  buildTerrain,
  LAKE,
  LAKE_Y,
  lakeE,
  TERRAIN,
  VALLEY_Y,
  type Terrain,
} from './zywiec-terrain';

type Disposable = { dispose(): void };

/**
 * Żywiec: the basin's ground, Lake Żywiec, the dam's concrete walls, and simple placeholders
 * for the town, trees and mountains (dressed in later issues).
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

  add(buildLandmarks(terrain).mesh);

  // Placeholder town: blocks round the Rynek (the town is dressed in #44).
  const blocks: [number, number, number, number, number, number][] = [
    // x, z, width, depth, height, colour
    [-60, -62, 26, 14, 10, 0xf1dfb8],
    [66, -20, 14, 30, 10, 0xd7b98e],
    [66, 22, 14, 28, 11, 0xf0e2c4],
    [-70, 10, 14, 34, 10, 0xe2c7a8],
  ];
  for (const [x, z, w, d, hgt, c] of blocks) {
    const y = terrain.heightAt(x, z);
    const m = add(
      new THREE.Mesh(
        new THREE.BoxGeometry(w, hgt, d),
        new THREE.MeshStandardMaterial({ color: c, flatShading: true }),
      ),
    );
    m.position.set(x, y + hgt / 2 - 0.3, z);
    m.castShadow = m.receiveShadow = true;
    const roof = add(
      new THREE.Mesh(
        new THREE.ConeGeometry(Math.hypot(w, d) / 2, 5, 4),
        new THREE.MeshStandardMaterial({ color: 0xa8432c, flatShading: true }),
      ),
    );
    roof.position.set(x, y + hgt + 2.2, z);
    roof.rotation.y = Math.PI / 4;
    roof.scale.set(w / Math.hypot(w, d), 1, d / Math.hypot(w, d));
    roof.castShadow = true;
  }

  // Placeholder trees: spruce and autumn beech on the slopes, clear of the road and the lake.
  const spruce: THREE.Matrix4[] = [];
  const beech: THREE.Matrix4[] = [];
  const q = new THREE.Quaternion();
  let guard = 0;
  while (spruce.length + beech.length < 260 && guard++ < 20000) {
    const x = TERRAIN.minX + 200 + rnd() * (TERRAIN.size - 400);
    const z = TERRAIN.minZ + 200 + rnd() * (TERRAIN.size - 400);
    const y = terrain.heightAt(x, z);
    if (y < LAKE_Y + 0.6 && Math.abs(z + 227) > 30) continue; // not in the lake
    const c = t.pointAt(t.project(x, y, z).s, 0);
    if (Math.hypot(x - c.x, z - c.z) < wall + 6) continue;
    if (Math.hypot(x, z) < 75) continue; // keep the Rynek open
    const sc = 0.8 + rnd() * 0.7;
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y - 0.2, z),
      q.setFromEuler(new THREE.Euler(0, rnd() * Math.PI * 2, 0)),
      new THREE.Vector3(sc, sc, sc),
    );
    (rnd() < 0.45 ? spruce : beech).push(m);
  }
  const forest = (geo: THREE.BufferGeometry, hex: number, list: THREE.Matrix4[]) => {
    const im = new THREE.InstancedMesh(
      geo,
      new THREE.MeshStandardMaterial({ color: hex, flatShading: true }),
      list.length,
    );
    list.forEach((m, k) => im.setMatrixAt(k, m));
    im.castShadow = true;
    add(im);
  };
  forest(new THREE.ConeGeometry(2.2, 9, 6).translate(0, 5, 0), 0x2f4a2c, spruce);
  forest(new THREE.IcosahedronGeometry(2.8, 0).translate(0, 4.5, 0), 0xc9682a, beech);
  forest(new THREE.CylinderGeometry(0.25, 0.35, 2, 5).translate(0, 1, 0), 0x5d4030, [
    ...spruce,
    ...beech,
  ]);

  // Placeholder mountains: hazy ridges all round, beyond the basin.
  const ridges = new THREE.InstancedMesh(
    new THREE.ConeGeometry(1, 1, 7).translate(0, 0.5, 0),
    new THREE.MeshStandardMaterial({ color: 0x6d7b93, flatShading: true }),
    16,
  );
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2 + rnd() * 0.2;
    const r = 760 + rnd() * 120;
    const h = 120 + rnd() * 110;
    const w = 170 + rnd() * 90;
    ridges.setMatrixAt(
      k,
      new THREE.Matrix4().compose(
        new THREE.Vector3(40 + Math.cos(a) * r, 20, -90 + Math.sin(a) * r),
        new THREE.Quaternion(),
        new THREE.Vector3(w, h, w),
      ),
    );
  }
  add(ridges);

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
