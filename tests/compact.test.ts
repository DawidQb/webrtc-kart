import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getTrack } from '../src/tracks';
import { Kit } from '../src/tracks/kit';
import { buildTownScenery, lighter } from '../src/tracks/real-town/scenery';
import { KIELCE } from '../src/tracks/kielce-real/town';
import { laneTable } from '../src/tracks/soup';
import { compact, squeeze } from '../src/util/compact';

/** Every triangle's corners, with all that is known of each. */
const corners = (g: THREE.BufferGeometry) => {
  const n = g.index?.count ?? g.getAttribute('position').count;
  return Array.from({ length: n }, (_, i) => {
    const v = g.index ? g.index.getX(i) : i;
    return Object.fromEntries(
      Object.entries(g.attributes).map(([name, a]) => [
        name,
        Array.from({ length: Math.min(3, a.itemSize) }, (_, k) => a.getComponent(v, k)),
      ]),
    );
  });
};

describe('compact', () => {
  const painted = () => {
    const g = new THREE.SphereGeometry(2, 24, 16).toNonIndexed().deleteAttribute('uv');
    const n = g.getAttribute('position').count;
    const c = new THREE.Color(0x0d1524);
    g.setAttribute(
      'color',
      new THREE.BufferAttribute(
        new Float32Array(n * 3).map((_, i) => [c.r, c.g, c.b][i % 3]),
        3,
      ),
    );
    g.setAttribute(
      'aFx',
      new THREE.BufferAttribute(
        new Float32Array(n * 2).map((_, i) => -(i % 2) / 3),
        2,
      ),
    );
    return g;
  };

  it('keeps every triangle, in far less room', () => {
    const before = corners(painted());
    const g = compact(painted());
    const after = corners(g);
    expect(after).toHaveLength(before.length);
    after.forEach((v, i) => {
      expect(v.position).toEqual(before[i].position);
      expect(v.aFx).toEqual(before[i].aFx);
      v.normal.forEach((x, k) => expect(Math.abs(x - before[i].normal[k])).toBeLessThan(0.005));
      expect(new THREE.Color(...v.color).getHex()).toBe(0x0d1524);
    });
    expect(g.getAttribute('position').count).toBeLessThan(before.length / 4);
    expect(g.index!.array).toBeInstanceOf(Uint16Array);
  });

  it('leaves alone what has nothing in it, or an index already', () => {
    const box = new THREE.BoxGeometry();
    expect(compact(box)).toBe(box);
    const none = new THREE.BufferGeometry();
    expect(compact(none)).toBe(none);
  });

  it('keeps faces flat that are meant to be', () => {
    const k = new Kit();
    k.box(1, 2, 3, 0xff8800);
    const g = k.build(new THREE.MeshBasicMaterial()).geometry;
    expect(g.getAttribute('position').count).toBe(24);
    expect(g.index!.count).toBe(36);
  });
});

describe('squeeze', () => {
  const at = (m: THREE.Mesh, i: number) =>
    new THREE.Vector3()
      .fromBufferAttribute(m.geometry.getAttribute('position') as THREE.BufferAttribute, i)
      .applyMatrix4(m.matrixWorld);

  it('leaves everything where it was, within a millimetre', () => {
    const make = () => {
      const m = new THREE.Mesh(new THREE.TorusGeometry(20, 3).translate(900, 14, -700));
      m.position.set(-900, 5, 700);
      const child = new THREE.Group();
      child.position.set(910, 3, -705);
      const g = new THREE.BoxGeometry(4, 5, 6).translate(3, 2, 1);
      const small = new THREE.Mesh(g);
      child.add(small);
      m.add(child);
      return [m, small];
    };
    const [m, small] = make();
    const before = make();
    // (Whichever comes first.)
    for (const o of [m, small]) squeeze(o);
    for (const o of [m, before[0]]) o.updateMatrixWorld();
    [m, small].forEach((o, j) => {
      const { count, itemSize, array } = o.geometry.getAttribute('position');
      expect(array).toBeInstanceOf(Int16Array);
      expect(itemSize).toBe(4);
      for (let i = 0; i < count; i++)
        expect(at(o, i).distanceTo(at(before[j], i))).toBeLessThan(0.001);
      o.geometry.computeBoundingSphere();
      const { center, radius } = o.geometry.boundingSphere!.clone().applyMatrix4(o.matrixWorld);
      for (let i = 0; i < count; i++)
        expect(at(before[j], i).distanceTo(center)).toBeLessThan(radius + 0.001);
    });
  });

  it('spares what is so large that the steps would show', () => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(200, 5, 5));
    squeeze(m);
    expect(m.scale.x).toBe(1);
    expect(m.geometry.getAttribute('position').array).toBeInstanceOf(Float32Array);
  });
});

describe('laneTable', () => {
  it('finds the nearest sample of any lane, or of one', () => {
    const [a, b] = [getTrack('baltic'), getTrack('baltic').detour!];
    const near = laneTable([a, b], 30);
    for (const lane of [a, b])
      for (let i = 0; i < lane.n; i += 97) {
        const [x, z] = [lane.px[i] + 1, lane.pz[i] - 2];
        const least = (l: typeof lane) =>
          Math.min(...Array.from(l.px, (px, k) => Math.hypot(px - x, l.pz[k] - z)));
        expect(near(x, z).d).toBeCloseTo(Math.min(least(a), least(b)), 5);
        const own = near(x, z, lane);
        expect(own.lane).toBe(lane);
        expect(own.d).toBeCloseTo(least(lane), 5);
        expect(Math.hypot(lane.px[own.i] - x, lane.pz[own.i] - z)).toBeCloseTo(own.d, 9);
      }
    expect(near(1e6, 1e6)).toEqual({ d: Infinity, lane: null, i: 0 });
  });
});

describe('a real town on a phone', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('paints its map half as wide, and lets go of what the GPU has', () => {
    const small = lighter(KIELCE);
    expect(small.paint).toEqual({ ...KIELCE.paint, px: KIELCE.paint.px / 2 });
    expect(small.map).toBe(KIELCE.map);
    const spent = (phone: boolean) => {
      vi.stubGlobal('matchMedia', () => ({ matches: phone }));
      const group = new THREE.Group();
      buildTownScenery(KIELCE, getTrack('kielce-real'), group, []);
      const walls: THREE.Mesh[] = [];
      group.traverse((o) => /^town/.test(o.name) && walls.push(o as THREE.Mesh));
      for (const m of walls)
        for (const a of Object.values(m.geometry.attributes))
          (a as THREE.BufferAttribute).onUploadCallback();
      return walls.map((m) => m.userData.spent === true);
    };
    expect(new Set(spent(true))).toEqual(new Set([true]));
    expect(new Set(spent(false))).toEqual(new Set([false]));
  }, 60_000);
});
