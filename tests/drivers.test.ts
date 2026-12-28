import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { buildDriver } from '../src/game/driver-model';
import { DRIVER_IDS, pickDrivers } from '../src/game/drivers';
import { mulberry32 } from '../src/util/rng';

describe('driver models', () => {
  it.each(DRIVER_IDS)('%s fits the kart and stays cheap to draw', (id) => {
    const { object, disposables } = buildDriver(id);
    const box = new THREE.Box3().setFromObject(object);
    // Seated, no wider than the wheels allow, and below the chase camera (2.6 m), so the road shows.
    expect(box.min.y).toBeGreaterThan(0.4);
    expect(box.max.y).toBeLessThan(2.6);
    expect(Math.max(-box.min.x, box.max.x)).toBeLessThan(1.2);
    expect(box.min.z).toBeGreaterThan(-1.8);
    expect(box.max.z).toBeLessThan(0.6);
    let meshes = 0;
    let triangles = 0;
    object.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      meshes++;
      const { attributes, index } = o.geometry as THREE.BufferGeometry;
      const pos = attributes.position;
      triangles += index!.count / 3;
      expect([...pos.array].every(Number.isFinite)).toBe(true);
    });
    expect(meshes).toBeLessThanOrEqual(2);
    expect(triangles).toBeLessThan(9000);
    for (const d of disposables) d.dispose();
  });
});

describe('pickDrivers', () => {
  it('picks different drivers, never a taken one', () => {
    for (let seed = 0; seed < 50; seed++) {
      const picked = pickDrivers(3, ['witch'], mulberry32(seed));
      expect(new Set([...picked, 'witch']).size).toBe(4);
    }
  });

  it('gives everyone a turn', () => {
    const random = mulberry32(1);
    const seen = new Set(Array.from({ length: 100 }, () => pickDrivers(3, [], random)).flat());
    expect(seen.size).toBe(DRIVER_IDS.length);
  });
});
