import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { makePack } from '../scripts/packs';
import { getTrack } from '../src/tracks';
import { estateTrees } from '../src/tracks/kielce-hd/estate';
import { hostel, HOSTELS, KNOWN, middle, plan } from '../src/tracks/kielce-hd/flats';
import { isNave } from '../src/tracks/kielce-hd/church';
import { HOLE } from '../src/tracks/kielce-hd/korona';
import { HdMasonry } from '../src/tracks/kielce-hd/masonry';
import { FRONT_PICTURES, FRONTS } from '../src/tracks/kielce-hd/front-list';
import { MATERIALS, ROADS } from '../src/tracks/kielce-hd/names';
import { KIELCE_HD } from '../src/tracks/kielce-hd/town';
import { MAP } from '../src/tracks/kielce-real/data';
import { buildTrackView } from '../src/tracks/track-mesh';
import { contains, type P2 } from '../src/tracks/real-town/roof';
import { readPack } from '../src/util/pack';
import { checkTown } from './real-town';

const t = getTrack('kielce-hd');

describe('Kielce High-Res', () => {
  it('is the same lap as the true-scale Kielce, under another sun', () => {
    const real = getTrack('kielce-real');
    expect(t.length).toBe(real.length);
    expect(t.def.boostPads).toBe(real.def.boostPads);
    expect(t.def.itemRows).toBe(real.def.itemRows);
    // The plain one keeps its looks, and needs no pack.
    expect(real.def.pack).toBeUndefined();
    expect(real.def.theme.film).toBeUndefined();
    expect(t.def.theme.film).toBeGreaterThan(0);
  });

  it('names whose photographs it shows', () => {
    for (const who of [
      'OpenStreetMap',
      'Zala',
      'Justynaw14',
      'Niedźwiedzki',
      'Drożdżewski',
      'ceresina',
      'Hałun',
      'Jankiewicz',
      'Kruk',
      'Awoobis',
    ])
      expect(t.def.credits).toContain(who);
    expect(t.def.credits).toContain('CC BY-SA');
  });

  it('finds every picture in its pack', () => {
    const files = [...readPack(makePack('kielce-hd')).keys()];
    const wanted = [...MATERIALS, ...ROADS].flatMap((m) => [`${m}.jpg`, `${m}_n.jpg`]);
    wanted.push(...FRONT_PICTURES.map((f) => `${f}.jpg`));
    wanted.push('leaves.webp', 'pictures.webp', 'sky.jpg', 'sky_env.bin');
    expect(files.sort()).toEqual(wanted.sort());
  });

  it('puts the photographed fronts on real houses', () => {
    const walls = MAP.buildings().flatMap(({ ring }) => {
      const n = ring.length / 2;
      const at = (i: number) => [ring[(i % n) * 2], ring[(i % n) * 2 + 1]];
      return Array.from({ length: n }, (_, i) => [at(i), at(i + 1)]);
    });
    const off = ([x, z]: [number, number]) =>
      Math.min(
        ...walls.map(([[ax, az], [bx, bz]]) => {
          const [dx, dz] = [bx - ax, bz - az];
          const f = ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1);
          const k = Math.max(0, Math.min(1, f));
          return Math.hypot(ax + dx * k - x, az + dz * k - z);
        }),
      );
    for (const { line, parts } of FRONTS) {
      for (const p of line) expect(off(p)).toBeLessThan(0.3);
      expect(parts.at(-1)!.to).toBe(1);
      for (const { holes } of parts)
        for (const [l, o, r, u] of holes) {
          expect(l).toBeLessThan(r);
          expect(o).toBeLessThan(u);
        }
    }
  });

  const blocks = MAP.buildings()
    .filter((b) => b.type === 'block')
    .map(({ ring, angle, floors }) => ({
      ring: Array.from({ length: ring.length / 2 }, (_, i): P2 => [ring[i * 2], ring[i * 2 + 1]]),
      angle,
      floors,
    }));

  it('paints the blocks of Słoneczne Wzgórze as they were photographed', () => {
    for (const [x, z, scheme] of KNOWN) {
      const mine = blocks.filter(({ ring }) => {
        const [a, b] = [0, 1].map((k) => ring.reduce((s, p) => s + p[k], 0) / ring.length);
        return Math.hypot(a - x, b - z) < 9;
      });
      expect(mine, `block at ${x}, ${z}`).toHaveLength(1);
      const [{ ring, angle, floors }] = mine;
      const at: [number, number] = [0, 0];
      const wall = { from: at, to: at, base: 0, top: 30, floor: 2.8, floors, hex: 0xffffff };
      const p = plan({ ring, angle, ...wall });
      expect(p.scheme).toBe(scheme);
      // The loggias look towards the sun.
      expect(p.sun[1] > 0 || p.sun[0] < 0).toBe(true);
    }
  });

  it('has the hostels of the Politechnika, with flat roofs', () => {
    for (const h of HOSTELS) {
      const mine = KIELCE_HD.map.buildings().filter((b) => hostel(middle(b.ring)) === h);
      expect(mine.length, `hostel at ${h[0]}, ${h[1]}`).toBeGreaterThan(0);
      for (const b of mine) expect([b.type, b.roof, b.floors]).toEqual(['block', 'flat', 9]);
    }
  });

  it('plants trees between the blocks, clear of them and of the lap', () => {
    const trees = estateTrees();
    expect(trees.length).toBeGreaterThan(150);
    for (const [x, z] of trees) {
      expect(blocks.some(({ ring }) => contains(ring, [x, z]))).toBe(false);
      const pr = t.project(x, 70, z);
      const c = t.pointAt(pr.s, 0);
      expect(Math.hypot(c.x - x, c.z - z)).toBeGreaterThan(t.wallOffset + 1);
    }
  });

  /** How far the point is from the middle of the lap (m). */
  const offLap = ([x, z]: P2) => {
    const c = t.pointAt(t.project(x, 70, z).s, 0);
    return Math.hypot(c.x - x, c.z - z);
  };

  it('sinks the plaza of Galeria Korona beside the lap, not under a house or a tree', () => {
    for (const p of HOLE) expect(offLap(p)).toBeGreaterThan(t.wallOffset + 3);
    const { count, pos } = KIELCE_HD.map.trees();
    const trees = Array.from({ length: count }, (_, i): P2 => [pos[i * 2], pos[i * 2 + 1]]);
    expect(trees.filter((p) => contains(HOLE, p))).toEqual([]);
    for (const { ring } of KIELCE_HD.map.buildings())
      expect(contains(HOLE, middle(ring))).toBe(false);
  });

  it('has the church of Saint Hedwig once', () => {
    expect(MAP.buildings().filter(isNave)).toHaveLength(1);
    expect(KIELCE_HD.map.buildings().filter(isNave)).toHaveLength(0);
  });

  it('draws walls, trees and cars more simply from afar, and still more so under strain', () => {
    const scene = new THREE.Scene();
    const lamps = vi.spyOn(HdMasonry.prototype, 'standing');
    const view = buildTrackView(t, scene);
    // The lamps of Sienkiewicza stand beside the lap, and in nobody's house.
    const at = lamps.mock.calls;
    expect(at.length).toBeGreaterThan(120);
    const houses = KIELCE_HD.map
      .buildings()
      .filter((b) => b.dist < 40)
      .map(({ ring }) =>
        Array.from({ length: ring.length / 2 }, (_, i): P2 => [ring[i * 2], ring[i * 2 + 1]]),
      );
    for (const p of at) {
      expect(offLap(p)).toBeGreaterThan(t.wallOffset + 0.15);
      expect(houses.some((h) => contains(h, p))).toBe(false);
    }
    lamps.mockRestore();
    const lods: THREE.LOD[] = [];
    const batches: THREE.BatchedMesh[] = [];
    view.group.traverse((o) => {
      if (o instanceof THREE.LOD) lods.push(o);
      if (o instanceof THREE.BatchedMesh) batches.push(o);
    });
    expect(lods.length).toBeGreaterThan(50);
    expect(batches).toHaveLength(1);
    expect(batches[0].instanceCount).toBeGreaterThan(300);
    const near = lods.filter((l) => l.name.startsWith('near '));
    const far = () => Math.max(...near.map((l) => l.levels.at(-1)!.distance));
    const usual = far();
    scene.userData.strain = 3;
    view.update(0);
    expect(far()).toBeLessThan(usual / 2);
    scene.userData.strain = 0;
    view.update(0);
    expect(far()).toBe(usual);
    // What a camera at the start sees of it (without shadows).
    const cam = new THREE.PerspectiveCamera(65, 16 / 9, 0.1, 3000);
    const [a, b] = [t.pointAt(2, 0), t.pointAt(30, 0)];
    cam.position.set(a.x, a.y + 2, a.z);
    cam.lookAt(b.x, b.y + 1, b.z);
    scene.updateMatrixWorld(true);
    cam.updateMatrixWorld();
    const seen = new THREE.Frustum().setFromProjectionMatrix(
      new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse),
    );
    for (const l of lods) l.update(cam);
    let triangles = 0;
    view.group.traverseVisible((o) => {
      if (!(o instanceof THREE.Mesh) || o instanceof THREE.BatchedMesh) return;
      if (!seen.intersectsObject(o)) return;
      const g = o.geometry as THREE.BufferGeometry;
      const n = (g.index ?? g.getAttribute('position')).count / 3;
      triangles += n * (o instanceof THREE.InstancedMesh ? o.count : 1);
    });
    expect(triangles).toBeGreaterThan(300_000);
    expect(triangles).toBeLessThan(1_500_000);
    view.dispose();
  }, 60_000);
});

checkTown('Kielce High-Res', t, KIELCE_HD, {
  title: 'Kielce High-Res Opus 5.6',
  gates: 0,
  trees: 12_000,
  lap: [300, 480],
});
