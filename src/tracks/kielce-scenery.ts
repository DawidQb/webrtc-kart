import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../util/rng';
import { QUARRY, SILNICA } from './kielce';
import { buildTerrain, onBridge, POND, quarryE } from './kielce-terrain';
import { Kit } from './kit';
import { terrainMesh, type Terrain } from './terrain';
import type { Track } from './track';
import { color, edgeAt, ribbon, type Edge } from './track-mesh';

type Disposable = { dispose(): void };

/**
 * Kielce: the city's ground with Castle Hill, the Silnica and the Kadzielnia quarry, and
 * placeholder buildings and trees (the landmarks, the street and the spring greenery come in
 * their own modules).
 */
export function buildKielceScenery(
  t: Track,
  group: THREE.Group,
  disposables: Disposable[],
): { update(time: number): void } {
  const rnd = mulberry32(t.def.seed);
  const add = (o: THREE.Mesh | THREE.InstancedMesh) => {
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

  const blocks = placeholderBuildings(t, terrain);
  add(blocks.build(new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true })));
  for (const m of trees(
    t,
    terrain,
    rnd,
    blocks.footprints.map((f) => f.box),
  ))
    add(m);

  return { update() {} };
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

/** Distance from (x, z) to the road's centre line. */
function toRoad(t: Track, x: number, y: number, z: number): number {
  const c = t.pointAt(t.project(x, y, z).s, 0);
  return Math.hypot(x - c.x, z - c.z);
}

/** Plain stand-ins: the Palace and Cathedral on Castle Hill, the town hall, frontages. */
function placeholderBuildings(t: Track, terrain: Terrain): Kit {
  const k = new Kit();
  const base = (x: number, z: number, hw: number, hd: number) => {
    let y = Infinity;
    for (const a of [-1, 1])
      for (const b of [-1, 1]) y = Math.min(y, terrain.heightAt(x + a * hw, z + b * hd));
    return y - 0.3;
  };
  const block = (
    name: string,
    x: number,
    z: number,
    w: number,
    d: number,
    h: number,
    hex: number,
    ry = 0,
  ) =>
    k.named(name, () => {
      const r = Math.hypot(w, d) / 2;
      k.at(x, base(x, z, r, r), z, ry, () => {
        k.box(w, h, d, hex);
        k.hipRoof(w + 0.6, d + 0.6, Math.min(w, d) * 0.3, 0x8a3b2c, 0, h);
      });
    });
  block('palace', -150, -92, 56, 16, 13, 0xe9dfc8);
  for (const dx of [-26, 26]) block(`palaceTower${dx}`, -150 + dx, -92, 9, 9, 18, 0xe9dfc8);
  block('cathedral', -96, -96, 40, 15, 15, 0xf0ead8);
  block('townHall', -6, -44, 30, 14, 12, 0xf2e6c6);

  // Frontages along Sienkiewicza Street and round the Rynek: a row of 3–4-storey blocks on
  // each side, set back from the road.
  const palette = [0xf2e3c4, 0xe9cfa8, 0xdcd8cf, 0xf0d9cf, 0xe4e0c4];
  let n = 0;
  for (let f = 0.07; f < 0.3; f += 0.012) {
    const s = f * t.length;
    for (const side of [1, -1]) {
      const p = t.pointAt(s, side * (t.wallOffset + 9));
      if (toRoad(t, p.x, p.y, p.z) < t.wallOffset + 6) continue;
      if (Math.abs(p.x - SILNICA.x) < 22) continue; // the river banks stay open
      block(`front${n++}`, p.x, p.z, 16, 10, 11 + (n % 3) * 3, palette[n % palette.length], p.yaw);
    }
  }
  return k;
}

/** Placeholder trees: round green crowns in the parks and round the quarry. */
function trees(
  t: Track,
  terrain: Terrain,
  rnd: () => number,
  avoid: THREE.Box3[],
): THREE.InstancedMesh[] {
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
  crown.dispose();
  trunk.dispose();
  const m = new THREE.Matrix4();
  const greens = [0x7fbf4d, 0x95cf5a, 0x6aa842, 0xa7d46f];
  const placed: { m: THREE.Matrix4; c: number; near: boolean }[] = [];
  for (let tries = 0; tries < 6000 && placed.length < 700; tries++) {
    const x = -300 + rnd() * 880;
    const z = -140 + rnd() * 460;
    const y = terrain.heightAt(x, z);
    const road = toRoad(t, x, y, z);
    if (road < t.wallOffset + 4) continue;
    if (Math.abs(x - SILNICA.x) < 9 && z < 80) continue;
    if (Math.hypot(x - POND.cx, z - POND.cz) < POND.r + 2) continue;
    if (avoid.some((b) => x > b.min.x - 2 && x < b.max.x + 2 && z > b.min.z - 2 && z < b.max.z + 2))
      continue;
    const sc = 0.8 + rnd() * 0.6;
    m.compose(
      new THREE.Vector3(x, y - 0.2, z),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * 6.28),
      new THREE.Vector3(sc, sc, sc),
    );
    placed.push({ m: m.clone(), c: greens[Math.floor(rnd() * greens.length)], near: road < 60 });
  }
  // Trees near the road cast shadows; the rest (mostly outside the shadow box) don't, so the
  // shadow pass skips them.
  const c = new THREE.Color();
  return [true, false].map((near) => {
    const list = placed.filter((p) => p.near === near);
    const im = new THREE.InstancedMesh(
      geo,
      new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, flatShading: true }),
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
}
