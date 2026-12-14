// @vitest-environment jsdom
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { getTrack } from '../src/tracks';
import { KIELCE } from '../src/tracks/kielce';
import { buildTerrain } from '../src/tracks/kielce-terrain';
import { buildStreet, OPENINGS, STREET } from '../src/tracks/kielce-street';
import { buildTrackView } from '../src/tracks/track-mesh';

const t = getTrack('kielce');
const terrain = buildTerrain(t);
const street = buildStreet(t, terrain);
const prints = street.kit.footprints;
const byName = (name: string) => prints.find((f) => f.name === name)!;
const count = (prefix: string) => prints.filter((f) => f.name.startsWith(prefix)).length;
const mesh = street.kit.build(new THREE.MeshStandardMaterial({ vertexColors: true }));
const detail = mesh.getObjectByName('detail') as THREE.Mesh;
/** Both meshes' triangles, as one position list. */
const all = [mesh, detail].flatMap((m) => Array.from(m.geometry.getAttribute('position').array));
const pos = new THREE.BufferAttribute(new Float32Array(all), 3);

/** Distance from (x, z) to the road's centre line, and the lap fraction there. */
const road = (x: number, y: number, z: number) => {
  const s = t.project(x, y, z).s;
  const c = t.pointAt(s, 0);
  return { d: Math.hypot(x - c.x, z - c.z), f: s / t.length };
};
const centre = (b: THREE.Box3) => b.getCenter(new THREE.Vector3());

/**
 * Is (x, z) clear of the road: beyond the walls, or (for a lamp's head, high up) beyond the
 * tarmac, overhanging only the shoulder?
 */
const centreLine: [number, number][] = [];
for (let s = 0; s < t.length; s += 1) {
  const c = t.pointAt(s, 0);
  centreLine.push([c.x, c.z]);
}
const CELL = 10;
const cells = new Map<string, [number, number][]>();
for (const q of centreLine) {
  const key = `${Math.floor(q[0] / CELL)},${Math.floor(q[1] / CELL)}`;
  if (!cells.has(key)) cells.set(key, []);
  cells.get(key)!.push(q);
}
const clear = (x: number, z: number, high = false) => {
  const r = (high ? t.halfWidth : t.wallOffset) + 0.3;
  const cx = Math.floor(x / CELL);
  const cz = Math.floor(z / CELL);
  // (A cell is wider than the clearance, so the neighbouring cells hold every close point.)
  for (let i = cx - 1; i <= cx + 1; i++)
    for (let j = cz - 1; j <= cz + 1; j++)
      for (const [qx, qz] of cells.get(`${i},${j}`) ?? [])
        if ((x - qx) ** 2 + (z - qz) ** 2 < r * r) return false;
  return true;
};

describe('Kielce landmarks', () => {
  it('has the landmarks of Castle Hill, the Rynek and Sienkiewicza Street, in one mesh', () => {
    for (const name of [
      'palace',
      'cathedral',
      'belfry',
      'townHall',
      'pump',
      'pillory',
      'rynekSquare',
      'sienkiewiczMonument',
      'moniuszkiSquare',
      'postOffice',
      'hotelBristol',
      'zeromskiTheatre',
      'artystowPlaza',
      'laszczynskiMonument',
      'crossing',
    ])
      expect(byName(name), name).toBeDefined();
    expect(count('portrait')).toBe(4);
    expect(count('obelisk')).toBeGreaterThanOrEqual(10);
    expect(count('terrace')).toBe(4);
    expect(count('footbridge')).toBe(2);
    expect(count('lamp')).toBeGreaterThanOrEqual(40);
    expect(count('planter')).toBeGreaterThanOrEqual(30);
    expect(count('front')).toBeGreaterThanOrEqual(20);
    expect(mesh.isMesh).toBe(true);
    const tris = pos.count / 3;
    // Window frames and mouldings cast no shadow: only the massing goes through the shadow pass.
    expect(mesh.castShadow).toBe(true);
    expect(detail.castShadow).toBe(false);
    expect(detail.geometry.getAttribute('position').count).toBeGreaterThan(
      mesh.geometry.getAttribute('position').count,
    );
    expect(tris).toBeGreaterThan(20_000);
    expect(tris).toBeLessThan(250_000);
  });

  it('nothing stands on the road or its shoulders (the crossing is paving, laid on it)', () => {
    // Every triangle of the merged mesh, sampled about every metre, is clear of the walls.
    const crossing = byName('crossing').box.clone().expandByScalar(0.01);
    const [a, b, c, p] = [0, 1, 2, 3].map(() => new THREE.Vector3());
    for (let i = 0; i < pos.count; i += 3) {
      a.fromBufferAttribute(pos, i);
      b.fromBufferAttribute(pos, i + 1);
      c.fromBufferAttribute(pos, i + 2);
      const n = Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)));
      for (let u = 0; u <= n; u++)
        for (let v = 0; u + v <= n; v++) {
          p.set(0, 0, 0)
            .addScaledVector(a, 1 - (u + v) / n)
            .addScaledVector(b, u / n)
            .addScaledVector(c, v / n);
          if (crossing.containsPoint(p)) continue;
          if (clear(p.x, p.z, p.y > terrain.heightAt(p.x, p.z) + 3)) continue;
          const owner = prints.find(({ box }) => box.containsPoint(p))?.name;
          throw new Error(
            `${owner} is on the road at ${p.x.toFixed(1)}, ${p.y.toFixed(2)}, ${p.z.toFixed(1)} tri ${[
              a,
              b,
              c,
            ]
              .map((v) =>
                v
                  .toArray()
                  .map((q) => q.toFixed(1))
                  .join(' '),
              )
              .join(' | ')}`,
          );
        }
    }
    // The crossing lies flat on the road, a few centimetres up.
    const cb = byName('crossing').box;
    const at = t.pointAt(STREET.paderewskiego * t.length, 0);
    expect(cb.min.y).toBeGreaterThan(at.y);
    expect(cb.max.y).toBeLessThan(at.y + 0.2);
  }, 30_000);

  it('Sienkiewicza Street runs in its real order, inside the street section', () => {
    const order = [
      STREET.moniuszki,
      STREET.portraits[0],
      STREET.bristol,
      STREET.theatre,
      STREET.artystow.from,
      STREET.silnica.from,
      STREET.paderewskiego,
    ];
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(order[0]).toBeGreaterThan(KIELCE.sienkiewicza.from);
    expect(order.at(-1)!).toBeLessThan(KIELCE.sienkiewicza.to);
    // Each landmark stands beside the road where the plan puts it.
    const near = (name: string, f: number) => {
      const c = centre(byName(name).box);
      const r = road(c.x, c.y, c.z);
      expect(Math.abs(r.f - f), name).toBeLessThan(0.012);
      expect(r.d, name).toBeLessThan(t.wallOffset + 25);
    };
    near('sienkiewiczMonument', STREET.moniuszki);
    near('postOffice', STREET.postOffice);
    near('hotelBristol', STREET.bristol);
    near('zeromskiTheatre', STREET.theatre);
    near('laszczynskiMonument', STREET.paderewskiego);
    // The Silnica's banks are open: no frontage stands on them.
    for (const f of prints.filter((p) => p.name.startsWith('front'))) {
      const c = centre(f.box);
      const r = road(c.x, c.y, c.z);
      expect(r.f < STREET.silnica.from || r.f > STREET.silnica.to, f.name).toBe(true);
    }
  });

  it('the street is lined with frontages on both sides, apart from its squares and crossings', () => {
    const fronts = prints.filter((p) =>
      /^(front|portrait|postOffice|hotelBristol|zeromskiTheatre)/.test(p.name),
    );
    let covered = 0;
    let total = 0;
    const { from, to } = KIELCE.sienkiewicza;
    for (let f = from + 0.01; f < to - 0.01; f += 0.004) {
      for (const side of [1, -1]) {
        if (OPENINGS.some(([a, b, s]) => f > a && f < b && (s === 0 || s === side))) continue;
        const p = t.pointAt(f * t.length, side * (t.wallOffset + 8));
        total++;
        if (
          fronts.some(
            ({ box: b }) =>
              p.x > b.min.x - 1 && p.x < b.max.x + 1 && p.z > b.min.z - 1 && p.z < b.max.z + 1,
          )
        )
          covered++;
      }
    }
    expect(covered / total).toBeGreaterThan(0.85);
  });

  it('Castle Hill: the belfry is the tallest, the palace towers rise over its roof', () => {
    const top = (name: string) => byName(name).box.max.y;
    const groundAt = (name: string) => byName(name).box.min.y;
    const belfry = top('belfry') - groundAt('belfry');
    expect(belfry).toBeGreaterThan(38);
    for (const name of ['palace', 'cathedral', 'townHall'])
      expect(top('belfry')).toBeGreaterThan(top(name));
    // The palace's towers (its highest points) stand above the main roof's ridge.
    const palace = byName('palace');
    expect(palace.box.max.y - palace.box.min.y).toBeGreaterThan(26);
    // The town hall is three storeys under a hip roof: lower than the palace.
    expect(top('townHall') - groundAt('townHall')).toBeLessThan(top('palace') - groundAt('palace'));
  });

  it('buildings sit on the ground or on a paved square: none floats', () => {
    const squares = ['rynekSquare', 'moniuszkiSquare', 'artystowPlaza'].map((n) => byName(n).box);
    // (The footbridges span the Silnica; the crossing lies on the road.)
    for (const { name, box } of prints.filter((p) => !/^(footbridge|crossing)/.test(p.name))) {
      const c = centre(box);
      const on = squares.find(
        (b) => b !== box && c.x > b.min.x && c.x < b.max.x && c.z > b.min.z && c.z < b.max.z,
      );
      const ground = Math.max(terrain.heightAt(c.x, c.z), on ? on.max.y : -Infinity);
      expect(box.min.y, name).toBeLessThanOrEqual(ground + 0.1);
    }
  });

  it('the floor fountains play: their jets rise and fall', () => {
    const { mesh: jets, update } = street.jets;
    expect(jets.count).toBeGreaterThanOrEqual(10);
    const height = (i: number) => {
      const m = new THREE.Matrix4();
      jets.getMatrixAt(i, m);
      return new THREE.Vector3().setFromMatrixScale(m).y;
    };
    update(0);
    const a = height(0);
    update(1.3);
    expect(height(0)).not.toBeCloseTo(a, 2);
    for (let i = 0; i < jets.count; i++) {
      expect(height(i)).toBeGreaterThan(0.3);
      expect(height(i)).toBeLessThan(2.1);
    }
  });
});

describe('Kielce view', () => {
  it('the squares are open: no trees on the Rynek, plac Moniuszki or Plac Artystów', () => {
    const scene = new THREE.Scene();
    const view = buildTrackView(t, scene);
    const squares = ['rynekSquare', 'moniuszkiSquare', 'artystowPlaza'].map((n) => byName(n).box);
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    for (const name of ['trees', 'trees-far']) {
      const im = view.group.getObjectByName(name) as THREE.InstancedMesh;
      for (let i = 0; i < im.count; i++) {
        im.getMatrixAt(i, m);
        p.setFromMatrixPosition(m);
        for (const b of squares)
          expect(p.x > b.min.x && p.x < b.max.x && p.z > b.min.z && p.z < b.max.z).toBe(false);
      }
    }
    // The jets animate with the view.
    expect(view.group.getObjectByName('jets')).toBeDefined();
    view.update(2);
    view.dispose();
  });
});
