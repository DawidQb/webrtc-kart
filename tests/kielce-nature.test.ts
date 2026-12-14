// @vitest-environment jsdom
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CAMERA_FAR } from '../src/game/renderer';
import { getTrack } from '../src/tracks';
import { KIELCE, QUARRY } from '../src/tracks/kielce';
import {
  amphitheatre,
  buildQuarry,
  CLIFF_E,
  cityGarden,
  karczowka,
  rimMonument,
  RIDGE_CENTRE,
  RIDGES,
  rimPoint,
} from '../src/tracks/kielce-nature';
import { Kit } from '../src/tracks/kit';
import {
  buildTerrain,
  GARDEN,
  KARCZOWKA,
  POND,
  quarryE,
  SKALKA,
  TERRAIN,
} from '../src/tracks/kielce-terrain';
import { buildTrackView } from '../src/tracks/track-mesh';

const t = getTrack('kielce');
const terrain = buildTerrain(t);
const L = t.length;

/** Horizontal distance to the road's centre line, and the lap fraction there. */
const road = (x: number, y: number, z: number) => {
  const s = t.project(x, y, z).s;
  const c = t.pointAt(s, 0);
  return { d: Math.hypot(x - c.x, z - c.z), f: s / L };
};

/** Every triangle of `geo` (sampled about every `step` m) is at least `min` from the road. */
function clearOfRoad(geo: THREE.BufferGeometry, min: number, step = 1.5): string | null {
  const pos = geo.index
    ? geo.toNonIndexed().getAttribute('position')
    : geo.getAttribute('position');
  const [a, b, c, p] = [0, 1, 2, 3].map(() => new THREE.Vector3());
  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i);
    b.fromBufferAttribute(pos, i + 1);
    c.fromBufferAttribute(pos, i + 2);
    const n = Math.max(1, Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c)) / step));
    for (let u = 0; u <= n; u++)
      for (let v = 0; u + v <= n; v++) {
        p.set(0, 0, 0)
          .addScaledVector(a, 1 - (u + v) / n)
          .addScaledVector(b, u / n)
          .addScaledVector(c, v / n);
        if (road(p.x, p.y, p.z).d < min) return `${p.x.toFixed(1)}, ${p.z.toFixed(1)}`;
      }
  }
  return null;
}

describe('Kadzielnia', () => {
  const quarry = buildQuarry(t, terrain);
  const pos = quarry.geometry.getAttribute('position');

  it('cliffs ring the quarry, open only where the road comes down and climbs out', () => {
    // Sample the rim: where it is far from the road, a cliff stands; where the road crosses
    // it, the way is open.
    let walled = 0;
    let total = 0;
    const box = new THREE.Box3().setFromBufferAttribute(pos as THREE.BufferAttribute);
    expect(box.min.y).toBeLessThan(QUARRY.floorY);
    expect(box.max.y).toBeGreaterThan(QUARRY.rimY);
    const near = (x: number, z: number) => {
      for (let i = 0; i < pos.count; i++)
        if (Math.hypot(pos.getX(i) - x, pos.getZ(i) - z) < 3) return true;
      return false;
    };
    for (let k = 0; k < 72; k++) {
      const [x, z] = rimPoint((k / 72) * Math.PI * 2, CLIFF_E);
      const open = road(x, 0, z).d < t.wallOffset + 7;
      total++;
      if (!open) {
        expect(near(x, z), `a cliff at ${x.toFixed(0)}, ${z.toFixed(0)}`).toBe(true);
        walled++;
      }
    }
    expect(walled / total).toBeGreaterThan(0.75);
    expect(walled).toBeLessThan(total); // the road gets in
  });

  it('nothing of the quarry (cliffs, Skałka, plants) stands on the road', () => {
    expect(clearOfRoad(quarry.geometry, t.wallOffset + 0.3)).toBeNull();
  });

  it('the cliff faces turn to the quarry floor, which the road crosses', () => {
    // Faces of the cliff ring (not Skałka): their normals point at the quarry's centre.
    const nrm = new THREE.Vector3();
    const [a, b, c] = [0, 1, 2].map(() => new THREE.Vector3());
    let inward = 0;
    let faces = 0;
    for (let i = 0; i < pos.count; i += 3) {
      a.fromBufferAttribute(pos, i);
      b.fromBufferAttribute(pos, i + 1);
      c.fromBufferAttribute(pos, i + 2);
      const cx = (a.x + b.x + c.x) / 3;
      const cz = (a.z + b.z + c.z) / 3;
      if (Math.hypot(cx - SKALKA.cx, cz - SKALKA.cz) < SKALKA.r * 2) continue;
      if (quarryE(cx, cz) < CLIFF_E - 0.04) continue; // plants, caves on the floor
      nrm.subVectors(c, b).cross(new THREE.Vector3().subVectors(a, b)).normalize();
      if (Math.abs(nrm.y) > 0.5) continue; // the lip on top
      faces++;
      if (nrm.x * (QUARRY.cx - cx) + nrm.z * (QUARRY.cz - cz) > 0) inward++;
    }
    expect(faces).toBeGreaterThan(500);
    expect(inward / faces).toBeGreaterThan(0.8);
    // The lap runs down onto the floor and through the quarry.
    const floor = [];
    for (let f = KIELCE.quarry.from; f < KIELCE.quarry.to; f += 0.005) {
      const p = t.pointAt(f * L, 0);
      if (quarryE(p.x, p.z) < 0.9) floor.push(p.y);
    }
    expect(floor.length).toBeGreaterThan(10);
    expect(Math.min(...floor)).toBeLessThan(QUARRY.floorY + 2);
  });

  it('Skałka Geologów stands out of the floor above the rim, beside the road', () => {
    let top = -Infinity;
    for (let i = 0; i < pos.count; i++)
      if (Math.hypot(pos.getX(i) - SKALKA.cx, pos.getZ(i) - SKALKA.cz) < SKALKA.r * 1.6)
        top = Math.max(top, pos.getY(i));
    expect(top).toBeGreaterThan(QUARRY.rimY + 2);
    const r = road(SKALKA.cx, 0, SKALKA.cz);
    expect(r.f).toBeGreaterThan(KIELCE.quarry.from);
    expect(r.f).toBeLessThan(KIELCE.quarry.to);
    // Close enough to be the landmark the road bends round, clear of the walls.
    expect(r.d).toBeLessThan(45);
    expect(r.d).toBeGreaterThan(t.wallOffset + SKALKA.r);
  });

  it('Szmaragdowe pond is emerald green, on the quarry floor', () => {
    const scene = new THREE.Scene();
    const view = buildTrackView(t, scene);
    const pond = view.group.children.find(
      (o) =>
        o instanceof THREE.Mesh &&
        Math.abs(o.position.x - POND.cx) < 1 &&
        Math.abs(o.position.z - POND.cz) < 1,
    ) as THREE.Mesh;
    expect(pond).toBeDefined();
    const c = (pond.material as THREE.MeshStandardMaterial).color;
    const hsl = { h: 0, s: 0, l: 0 };
    c.getHSL(hsl);
    expect(hsl.h).toBeGreaterThan(0.38); // green to cyan-green
    expect(hsl.h).toBeLessThan(0.5);
    expect(hsl.s).toBeGreaterThan(0.4);
    expect(pond.position.y).toBeLessThan(QUARRY.floorY + 1);
    view.dispose();
  });

  it('the amphitheatre, the rim monument, the City Garden and Karczówka stay off the road', () => {
    const k = new Kit();
    const before = 0;
    amphitheatre(k, terrain);
    rimMonument(k, terrain);
    cityGarden(k);
    karczowka(k, terrain);
    const named = k.footprints.slice(before).map((f) => f.name);
    expect(named).toEqual(['amphitheatre', 'rimMonument', 'cityGarden', 'karczowka']);
    const mesh = k.build(new THREE.MeshStandardMaterial());
    for (const m of [mesh, mesh.getObjectByName('detail') as THREE.Mesh])
      if (m) expect(clearOfRoad(m.geometry, t.wallOffset + 0.3, 3)).toBeNull();
    // The amphitheatre is in the quarry; the monument on its rim; Karczówka high over the town.
    const box = (n: string) => k.footprints.find((f) => f.name === n)!.box;
    const amph = box('amphitheatre').getCenter(new THREE.Vector3());
    expect(quarryE(amph.x, amph.z)).toBeLessThan(0.95);
    const mon = box('rimMonument');
    expect(quarryE(mon.min.x, mon.min.z)).toBeGreaterThan(0.98);
    expect(mon.max.y - mon.min.y).toBeGreaterThan(20);
    expect(box('karczowka').min.y).toBeGreaterThan(terrain.heightAt(0, 0) + 30);
    expect(Math.hypot(GARDEN.cx - KARCZOWKA.cx, GARDEN.cz - KARCZOWKA.cz)).toBeGreaterThan(300);
  });
});

describe('spring greenery', () => {
  const scene = new THREE.Scene();
  const view = buildTrackView(t, scene);
  const BLOSSOM = new Set([0xf7f2f4, 0xf4c0d2, 0xeaa0c0, 0xfbe3ec]);
  type Tree = { x: number; y: number; z: number; blossom: boolean };
  const trees: Tree[] = [];
  const m = new THREE.Matrix4();
  const p = new THREE.Vector3();
  const c = new THREE.Color();
  for (const name of ['trees', 'trees-far']) {
    const im = view.group.getObjectByName(name) as THREE.InstancedMesh;
    for (let i = 0; i < im.count; i++) {
      im.getMatrixAt(i, m);
      im.getColorAt(i, c);
      p.setFromMatrixPosition(m);
      trees.push({ x: p.x, y: p.y, z: p.z, blossom: BLOSSOM.has(c.getHex()) });
    }
  }

  it('fruit trees and magnolias blossom on Castle Hill, in the City Garden and round Kadzielnia', () => {
    const blossom = trees.filter((tr) => tr.blossom);
    const castle = blossom.filter((tr) => Math.hypot(tr.x + 150, tr.z + 80) < 150);
    const garden = blossom.filter(
      (tr) => Math.hypot(tr.x - GARDEN.cx, tr.z - GARDEN.cz) < GARDEN.r,
    );
    const quarry = blossom.filter((tr) => quarryE(tr.x, tr.z) < 1.6);
    expect(castle.length).toBeGreaterThan(15);
    expect(garden.length).toBeGreaterThanOrEqual(5);
    expect(quarry.length).toBeGreaterThan(15);
    // But not along Sienkiewicza Street.
    for (const tr of blossom) {
      const r = road(tr.x, tr.y, tr.z);
      const onStreet = r.f > KIELCE.sienkiewicza.from && r.f < KIELCE.sienkiewicza.to;
      expect(onStreet && r.d < 40).toBe(false);
    }
    // Most trees are fresh green.
    expect(blossom.length / trees.length).toBeLessThan(0.4);
  });

  it('petals drift down near the blossoming trees only, and move', () => {
    const petals = view.group.getObjectByName('petals') as THREE.Points;
    expect(petals).toBeDefined();
    const attr = petals.geometry.getAttribute('position');
    expect(attr.count).toBeGreaterThan(100);
    expect(attr.count).toBeLessThan(5000);
    const blossom = trees.filter((tr) => tr.blossom);
    const first = Array.from(attr.array);
    view.update(3.7);
    const after = Array.from(attr.array);
    let moved = 0;
    for (let i = 0; i < attr.count; i++) {
      const [x, y, z] = [after[i * 3], after[i * 3 + 1], after[i * 3 + 2]];
      if (Math.abs(after[i * 3 + 1] - first[i * 3 + 1]) > 0.01) moved++;
      // It falls from one of the blossoming trees beside it, between its crown and the ground.
      const tree = blossom.find(
        (tr) => Math.hypot(tr.x - x, tr.z - z) < 8 && y > tr.y - 0.5 && y < tr.y + 12,
      );
      expect(tree, `petal at ${x.toFixed(0)}, ${y.toFixed(1)}, ${z.toFixed(0)}`).toBeDefined();
    }
    expect(moved / attr.count).toBeGreaterThan(0.9);
  });

  it('the town has houses, none on the road, in the quarry or on Castle Hill', () => {
    const houses = view.group.getObjectByName('houses') as THREE.InstancedMesh;
    expect(houses.count).toBeGreaterThan(300);
    expect(houses.count).toBeLessThan(2000);
    const s = new THREE.Vector3();
    const q = new THREE.Quaternion();
    for (let i = 0; i < houses.count; i++) {
      houses.getMatrixAt(i, m);
      m.decompose(p, q, s);
      const reach = Math.hypot(s.x, s.z) / 2;
      expect(road(p.x, p.y, p.z).d - reach).toBeGreaterThan(t.wallOffset);
      expect(quarryE(p.x, p.z)).toBeGreaterThan(1.2);
      expect(Math.hypot(p.x + 150, p.z + 80)).toBeGreaterThan(80);
    }
  });

  it('the view stays cheap: few draw calls, shadows only near the road', () => {
    let meshes = 0;
    let tris = 0;
    view.group.traverse((o) => {
      if (!(o instanceof THREE.Mesh || o instanceof THREE.Points)) return;
      meshes++;
      const g = o.geometry as THREE.BufferGeometry;
      const n = (g.index ? g.index.count : g.getAttribute('position').count) / 3;
      tris += o instanceof THREE.InstancedMesh ? n * o.count : n;
    });
    expect(meshes).toBeLessThan(120);
    expect(tris).toBeLessThan(400_000);
    expect((view.group.getObjectByName('houses') as THREE.Mesh).castShadow).toBe(false);
    expect((view.group.getObjectByName('trees-far') as THREE.Mesh).castShadow).toBe(false);
    view.dispose();
  });
});

describe('the backdrop', () => {
  it('no edge of the world: every look out from the lap ends on ground or on the ridges', () => {
    const near = RIDGES[0];
    const crest = (x: number, z: number) =>
      near.height(Math.atan2(z - RIDGE_CENTRE.cz, x - RIDGE_CENTRE.cx));
    const inGrid = (x: number, z: number) =>
      x > TERRAIN.minX &&
      x < TERRAIN.minX + TERRAIN.size &&
      z > TERRAIN.minZ &&
      z < TERRAIN.minZ + TERRAIN.size;
    for (let s = 0; s < L; s += 40) {
      const p = t.pointAt(s, 0);
      const eye = { x: p.x, y: p.y + 2, z: p.z };
      for (let a = 0; a < 360; a += 6) {
        const dx = Math.cos((a * Math.PI) / 180);
        const dz = Math.sin((a * Math.PI) / 180);
        for (const pitch of [-0.06, -0.02, 0]) {
          let ended = false;
          for (let d = 10; !ended; d += 10) {
            const x = eye.x + dx * d;
            const z = eye.z + dz * d;
            const y = eye.y + pitch * d;
            if (inGrid(x, z) && terrain.heightAt(x, z) > y)
              ended = true; // ground
            else if (Math.hypot(x - RIDGE_CENTRE.cx, z - RIDGE_CENTRE.cz) > near.r) {
              // The ridges: inside the camera's reach, the line of sight below their crest.
              expect(d, `from ${s} m at ${a}°`).toBeLessThan(CAMERA_FAR * 0.95);
              expect(y, `from ${s} m at ${a}°`).toBeLessThan(crest(x, z));
              expect(y).toBeGreaterThan(-60);
              ended = true;
            }
          }
        }
      }
    }
    // The ridges stand beyond the ground's corners.
    const half = TERRAIN.size / 2;
    expect(near.r).toBeGreaterThan(Math.hypot(half, half));
  });

  it('Karczówka rises over the town, its monastery on top', () => {
    const top = terrain.heightAt(KARCZOWKA.cx, KARCZOWKA.cz);
    expect(top - terrain.heightAt(0, 0)).toBeGreaterThan(35);
    // The highest ground near Karczówka is at its centre.
    for (const [dx, dz] of [
      [60, 0],
      [-60, 0],
      [0, 60],
      [0, -60],
    ])
      expect(terrain.heightAt(KARCZOWKA.cx + dx, KARCZOWKA.cz + dz)).toBeLessThan(top);
  });

  it('the City Garden is level, with its pond, inside the lap below Castle Hill', () => {
    const ys = [0, 1, 2, 3, 4, 5].map((i) => {
      const a = (i / 6) * Math.PI * 2;
      return terrain.heightAt(
        GARDEN.cx + Math.cos(a) * (GARDEN.pond + 8),
        GARDEN.cz + Math.sin(a) * (GARDEN.pond + 8),
      );
    });
    expect(Math.max(...ys) - Math.min(...ys)).toBeLessThan(0.6);
    expect(terrain.heightAt(GARDEN.cx, GARDEN.cz)).toBeLessThan(GARDEN.y - 0.8);
    expect(road(GARDEN.cx, GARDEN.y, GARDEN.cz).d).toBeGreaterThan(GARDEN.r + t.wallOffset);
  });

  it('the track itself is unchanged: the same lap, the same queries', () => {
    expect(L).toBeCloseTo(1631.5, 0);
    const p = t.pointAt(0.5 * L, 0);
    expect([p.x, p.z].map(Math.round)).toEqual([419, 166]);
  });
});
