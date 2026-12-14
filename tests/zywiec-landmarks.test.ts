// @vitest-environment jsdom
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { getTrack } from '../src/tracks';
import { buildLandmarks, LANDMARKS } from '../src/tracks/zywiec-scenery';
import { buildTerrain } from '../src/tracks/zywiec-terrain';

const t = getTrack('zywiec');
const terrain = buildTerrain(t);
const { mesh, kit } = buildLandmarks(terrain);
const box = (name: string) => kit.footprints.find((f) => f.name === name)!.box;

describe('Żywiec landmarks', () => {
  it('are all there, in one mesh (one draw call)', () => {
    expect(mesh.isMesh).toBe(true);
    expect(kit.footprints.map((f) => f.name)).toEqual(
      expect.arrayContaining(Object.keys(LANDMARKS)),
    );
    const tris = mesh.geometry.getAttribute('position').count / 3;
    expect(tris).toBeGreaterThan(5_000); // detailed...
    expect(tris).toBeLessThan(120_000); // ...but not heavy
  });

  it('nothing stands on the road or its shoulders', () => {
    for (const { name, parts } of kit.footprints) {
      for (const b of parts)
        for (let x = b.min.x; x <= b.max.x + 0.5; x += 0.5) {
          for (let z = b.min.z; z <= b.max.z + 0.5; z += 0.5) {
            const p = t.project(x, b.min.y, z);
            const c = t.pointAt(p.s, 0);
            const dist = Math.hypot(x - c.x, z - c.z);
            if (dist < t.wallOffset + 0.5) throw new Error(`${name} is on the road at ${x}, ${z}`);
          }
        }
    }
  });

  it('stand on the ground (not floating, not sunk)', () => {
    for (const { name, box: b } of kit.footprints) {
      const cx = (b.min.x + b.max.x) / 2;
      const cz = (b.min.z + b.max.z) / 2;
      const g = terrain.heightAt(cx, cz);
      expect(b.min.y, name).toBeLessThanOrEqual(g + 0.05);
      expect(b.min.y, name).toBeGreaterThan(g - 3);
    }
  });

  it('the co-cathedral clock tower dominates the skyline; the town hall has no tower', () => {
    const height = (n: string) => box(n).max.y - box(n).min.y;
    expect(height('coCathedral')).toBeGreaterThan(50);
    for (const { name } of kit.footprints) {
      if (name !== 'coCathedral')
        expect(height(name) + 15, name).toBeLessThan(height('coCathedral'));
    }
    expect(height('townHall')).toBeLessThan(22);
    // The bell tower is squat next to the cathedral tower, but taller than the town hall.
    expect(height('bellTower')).toBeGreaterThan(height('townHall'));
  });

  it('the Old Castle courtyard can be seen through the gate', () => {
    const c = LANDMARKS.oldCastle;
    const y = box('oldCastle').min.y + 2.5;
    // The gate faces west (the road): look east through it.
    const ray = new THREE.Raycaster(
      new THREE.Vector3(c.x - 24, y, c.z),
      new THREE.Vector3(1, 0, 0),
    );
    const hits = ray.intersectObject(mesh);
    expect(hits.length).toBeGreaterThan(0);
    const wingOuter = c.x - 14; // the front wing's outer face
    // The first thing hit is beyond the front wing and its gallery: across the courtyard.
    expect(hits[0].point.x).toBeGreaterThan(wingOuter + 6.5 + 2.4 + 5);
    // ...while a little to the side of the gate there is solid wall.
    const wall = new THREE.Raycaster(
      new THREE.Vector3(c.x - 24, y, c.z + 6),
      new THREE.Vector3(1, 0, 0),
    ).intersectObject(mesh);
    expect(wall[0].point.x).toBeLessThan(wingOuter + 0.5);
  });
});
