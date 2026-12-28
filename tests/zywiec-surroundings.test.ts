// @vitest-environment jsdom
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CAMERA_FAR } from '../src/game/renderer';
import { getTrack } from '../src/tracks';
import { mulberry32 } from '../src/util/rng';
import {
  BABIA_THETA,
  buildMountains,
  LAYERS,
  PANORAMA,
  skrzyczneSummit,
  SKRZYCZNE_THETA,
  ZAR_THETA,
} from '../src/tracks/zywiec-mountains';
import { buildForest, buildLandmarks } from '../src/tracks/zywiec-scenery';
import { buildTerrain, lakeE, TERRAIN } from '../src/tracks/zywiec-terrain';
import { buildTown } from '../src/tracks/zywiec-town';

const t = getTrack('zywiec');
const terrain = buildTerrain(t);
const landmarks = buildLandmarks(terrain);
const town = buildTown(t, terrain, { avoid: landmarks.kit.footprints.map((f) => f.box) });
const names = town.kit.footprints.map((f) => f.name);
const count = (prefix: string) => names.filter((n) => n.startsWith(prefix)).length;

/** Distance from (x, z) to the road's centre line. */
const toRoad = (x: number, y: number, z: number) => {
  const c = t.pointAt(t.project(x, y, z).s, 0);
  return Math.hypot(x - c.x, z - c.z);
};

describe('Żywiec town', () => {
  it('has a town: tenements, Beskid houses, chapels, shrines, the dam works — in one mesh', () => {
    expect(town.mesh.isMesh).toBe(true);
    expect(count('tenement')).toBeGreaterThanOrEqual(15);
    expect(count('house')).toBeGreaterThanOrEqual(8);
    expect(count('chapel')).toBeGreaterThanOrEqual(1);
    expect(count('shrine')).toBeGreaterThanOrEqual(1);
    expect(count('jetty')).toBeGreaterThanOrEqual(2);
    expect(count('boat')).toBeGreaterThanOrEqual(3);
    expect(names).toEqual(expect.arrayContaining(['spillway', 'powerStation']));
  });

  it('nothing is built on the road or its shoulders', () => {
    // Every vertex, edge midpoint and face centre of the town's mesh.
    const pos = town.mesh.geometry.toNonIndexed().getAttribute('position');
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    const check = (p: THREE.Vector3) => {
      if (toRoad(p.x, p.y, p.z) < t.wallOffset + 0.5)
        throw new Error(`the town is on the road at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`);
    };
    for (let i = 0; i < pos.count; i += 3) {
      a.fromBufferAttribute(pos, i);
      b.fromBufferAttribute(pos, i + 1);
      c.fromBufferAttribute(pos, i + 2);
      for (const p of [a, b, c]) check(p);
      check(a.clone().add(b).multiplyScalar(0.5));
      check(b.clone().add(c).multiplyScalar(0.5));
      check(c.clone().add(a).multiplyScalar(0.5));
      check(
        a
          .clone()
          .add(b)
          .add(c)
          .multiplyScalar(1 / 3),
      );
    }
  });

  it('houses stand on dry land, clear of the landmarks and of each other', () => {
    const buildings = town.kit.footprints.filter((f) => /^(tenement|house|chapel)/.test(f.name));
    for (const { name, box } of buildings) {
      const cx = (box.min.x + box.max.x) / 2;
      const cz = (box.min.z + box.max.z) / 2;
      expect(lakeE(cx, cz), name).toBeGreaterThan(1.05);
      for (const l of landmarks.kit.footprints) {
        // Axis-aligned boxes of turned buildings are loose: compare the centres.
        const inside = cx > l.box.min.x && cx < l.box.max.x && cz > l.box.min.z && cz < l.box.max.z;
        expect(inside, `${name} inside ${l.name}`).toBe(false);
      }
    }
    // No two buildings share a centre spot.
    const centres = buildings.map(({ box }) => [
      (box.min.x + box.max.x) / 2,
      (box.min.z + box.max.z) / 2,
    ]);
    for (let i = 0; i < centres.length; i++)
      for (let j = i + 1; j < centres.length; j++)
        expect(
          Math.hypot(centres[i][0] - centres[j][0], centres[i][1] - centres[j][1]),
        ).toBeGreaterThan(3);
  });
});

describe('Żywiec forest', () => {
  const taken = [...landmarks.kit.footprints, ...town.kit.footprints].map((f) =>
    f.box.clone().expandByScalar(2),
  );
  const forest = buildForest(t, terrain, mulberry32(1448), taken);

  it('is instanced: spruce, beech and larch, over a thousand trees in autumn colours', () => {
    expect(forest.map((m) => m.name).sort()).toEqual([
      'beech',
      'beech-far',
      'larch',
      'larch-far',
      'spruce',
      'spruce-far',
    ]);
    const total = forest.reduce((n, m) => n + m.count, 0);
    expect(total).toBeGreaterThan(1000);
    for (const m of forest) expect(m.instanceColor).not.toBeNull();
    // Only the trees near the road cast shadows (the far ones are outside the shadow box).
    for (const m of forest) expect(m.castShadow).toBe(!m.name.endsWith('-far'));
    // Spruce is the commonest, larch the rarest.
    const n: Record<string, number> = {};
    for (const m of forest) {
      const kind = m.name.replace('-far', '');
      n[kind] = (n[kind] ?? 0) + m.count;
    }
    expect(n.spruce).toBeGreaterThan(n.beech);
    expect(n.beech).toBeGreaterThan(n.larch);
  });

  it('keeps off the road, the lake and the buildings', () => {
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    for (const im of forest) {
      for (let i = 0; i < im.count; i++) {
        im.getMatrixAt(i, m);
        p.setFromMatrixPosition(m);
        expect(toRoad(p.x, p.y, p.z)).toBeGreaterThan(t.wallOffset + 4);
        expect(lakeE(p.x, p.z)).toBeGreaterThan(1.05);
        for (const b of taken) {
          const inside = p.x > b.min.x && p.x < b.max.x && p.z > b.min.z && p.z < b.max.z;
          expect(inside).toBe(false);
        }
      }
    }
  });
});

describe('Żywiec mountains', () => {
  const lap = Array.from({ length: Math.floor(t.n / 20) }, (_, k) => k * 20);

  it('close the world all round: the nearest ring is beyond the ground and above the horizon', () => {
    const near = LAYERS[0];
    // Every corner of the ground is inside the first ring.
    for (const x of [TERRAIN.minX, TERRAIN.minX + TERRAIN.size])
      for (const z of [TERRAIN.minZ, TERRAIN.minZ + TERRAIN.size])
        expect(Math.hypot(x - PANORAMA.cx, z - PANORAMA.cz)).toBeLessThan(near.r - 20);
    // From anywhere on the lap, in every direction, the ridge stands above eye level.
    const eye = Math.max(...lap.map((i) => t.py[i])) + 3;
    for (let a = 0; a < Math.PI * 2; a += Math.PI / 180) {
      expect(near.height(a)).toBeGreaterThan(eye + 20);
    }
  });

  it('every ring is within the camera’s reach from anywhere on the lap', () => {
    const far = Math.max(...LAYERS.map((l) => l.r));
    for (const i of lap) {
      const d = Math.hypot(t.px[i] - PANORAMA.cx, t.pz[i] - PANORAMA.cz);
      expect(far + d).toBeLessThan(CAMERA_FAR - 20);
    }
  });

  it('further rings are lighter (hazier), and each further one shows over the nearer', () => {
    const lum = (hex: number) => new THREE.Color(hex).getHSL({ h: 0, s: 0, l: 0 }).l;
    for (let k = 1; k < LAYERS.length; k++) {
      expect(lum(LAYERS[k].top)).toBeGreaterThan(lum(LAYERS[k - 1].top));
      expect(LAYERS[k].r).toBeGreaterThan(LAYERS[k - 1].r);
    }
  });

  it('Babia Góra is the highest summit, Skrzyczne carries a mast, Żar rises across the lake', () => {
    // Elevation angle of each ring's crest, seen from the Rynek.
    const elev = (layer: (typeof LAYERS)[number], a: number) => {
      const x = PANORAMA.cx + Math.cos(a) * layer.r;
      const z = PANORAMA.cz + Math.sin(a) * layer.r;
      return Math.atan2(layer.height(a), Math.hypot(x, z));
    };
    let best = { e: -1, a: 0 };
    for (const layer of LAYERS)
      for (let a = 0; a < Math.PI * 2; a += 0.005) {
        const e = elev(layer, a);
        if (e > best.e) best = { e, a };
      }
    let d = Math.abs(best.a - BABIA_THETA);
    d = Math.min(d, Math.PI * 2 - d);
    expect(d).toBeLessThan(0.15);
    // Skrzyczne: a local summit with the mast on top, towards the west-south-west.
    const top = skrzyczneSummit();
    const a = Math.atan2(top.z - PANORAMA.cz, top.x - PANORAMA.cx);
    expect(Math.abs(a - SKRZYCZNE_THETA)).toBeLessThan(0.1);
    const ring = buildMountains().getObjectByName('mountains') as THREE.Mesh;
    const pos = ring.geometry.getAttribute('position');
    let mastTop = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      if (Math.hypot(pos.getX(i) - top.x, pos.getZ(i) - top.z) < 5)
        mastTop = Math.max(mastTop, pos.getY(i));
    }
    expect(mastTop).toBeGreaterThan(top.y + 50);
    // Żar: the near ring rises towards it.
    expect(LAYERS[0].height(ZAR_THETA)).toBeGreaterThan(LAYERS[0].height(ZAR_THETA + 0.8) + 30);
  });

  it('is two draw calls: the rings, and the mist', () => {
    const g = buildMountains();
    expect(g.children.map((c) => c.name)).toEqual(['mountains', 'mist']);
    const mist = g.getObjectByName('mist') as THREE.Mesh;
    expect((mist.material as THREE.Material).transparent).toBe(true);
  });
});
