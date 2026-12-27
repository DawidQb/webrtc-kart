import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { makePack } from '../scripts/packs';
import { getTrack } from '../src/tracks';
import { estateTrees } from '../src/tracks/kielce-hd/estate';
import { hostel, HOSTELS, KNOWN, middle, plan } from '../src/tracks/kielce-hd/flats';
import { buildBoards, DESIGNS } from '../src/tracks/kielce-hd/boards';
import { isCampus } from '../src/tracks/kielce-hd/campus';
import { isNave } from '../src/tracks/kielce-hd/church';
import { isGate, politechnikaGate, SQUARE } from '../src/tracks/kielce-hd/gate';
import { HOLE } from '../src/tracks/kielce-hd/korona';
import { HdMasonry, type Net } from '../src/tracks/kielce-hd/masonry';
import { FRONT_PICTURES, FRONTS } from '../src/tracks/kielce-hd/front-list';
import { FONTS, MATERIALS, ROADS } from '../src/tracks/kielce-hd/names';
import { supporter } from '../src/tracks/kielce-hd/people';
import { isCollege } from '../src/tracks/kielce-hd/school';
import { KIELCE_HD } from '../src/tracks/kielce-hd/town';
import { MAP } from '../src/tracks/kielce-real/data';
import { KIELCE } from '../src/tracks/kielce-real/town';
import { buildTrackView } from '../src/tracks/track-mesh';
import { contains, type P2 } from '../src/tracks/real-town/roof';
import { freeGround } from '../src/tracks/real-town/place';
import { shopPlaces, signPlace } from '../src/tracks/real-town/props';
import { buildTerrain, type RealTerrain } from '../src/tracks/real-town/terrain';
import { buildTown } from '../src/tracks/real-town/town';
import { readPack } from '../src/util/pack';
import { mulberry32 } from '../src/util/rng';
import { checkTown } from './real-town';

type P3 = [number, number, number];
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
      'inwestycje.kielce.pl',
      'Lobster',
    ])
      expect(t.def.credits).toContain(who);
    expect(t.def.credits).toContain('CC BY-SA');
  });

  it('finds every picture in its pack', () => {
    const files = [...readPack(makePack('kielce-hd')).keys()];
    const wanted = [...MATERIALS, ...ROADS].flatMap((m) => [`${m}.jpg`, `${m}_n.jpg`]);
    wanted.push(...FRONT_PICTURES.map((f) => `${f}.jpg`));
    wanted.push('leaves.webp', 'pictures.webp', 'sky.jpg', 'sky_env.bin');
    wanted.push('fonts.txt', ...FONTS.flatMap((f) => [`font-${f}.woff2`, `font-${f}-ext.woff2`]));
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

  const blocks = KIELCE_HD.map
    .buildings()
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

  it('builds the gate and the wings of the Politechnika, and the college, in place of the map’s', () => {
    for (const [name, is, n] of [
      ['gate', isGate, 2],
      ['campus', isCampus, 4],
      ['college', isCollege, 1],
    ] as const) {
      expect(MAP.buildings().filter(is), name).toHaveLength(n);
      expect(KIELCE_HD.map.buildings().filter(is), name).toHaveLength(0);
    }
    // What the map lacks stands clear of the lap, and nothing on the gate's square.
    const old = new Set(MAP.buildings().map((b) => middle(b.ring).join()));
    const added = KIELCE_HD.map.buildings().filter((b) => !old.has(middle(b.ring).join()));
    expect(added.length).toBeGreaterThan(8);
    for (const { ring } of added)
      for (let i = 0; i < ring.length; i += 2)
        expect(offLap([ring[i], ring[i + 1]])).toBeGreaterThan(t.wallOffset + 2);
    for (const { ring } of KIELCE_HD.map.buildings())
      expect(contains(SQUARE, middle(ring))).toBe(false);
  });

  it('splits the pyramid into two halves whose sides all look outwards', () => {
    let sides = 0;
    const standing = (x: number, z: number) => ({
      near: () => {},
      far: (p: P3[]) => {
        if (p.length !== 3) return;
        const [a, b, c] = p.map((v) => new THREE.Vector3(...v));
        const n = b.clone().sub(a).cross(c.clone().sub(a));
        const out = a.clone().add(b).add(c).divideScalar(3);
        expect((out.x - x) * n.x + (out.z - z) * n.z).toBeGreaterThan(0);
        sides++;
      },
    });
    politechnikaGate(
      { goto() {}, busy: [], standing } as unknown as HdMasonry,
      { heightAt: () => 0 } as unknown as RealTerrain,
    );
    expect(sides).toBe(6);
  });

  it('has blocks as high as they are round the bend of Orzeszkowej, and its own railings', () => {
    const floors = (x: number, z: number) =>
      KIELCE_HD.map
        .buildings()
        .filter(({ ring }) => {
          const [a, b] = middle(ring);
          return Math.hypot(a - x, b - z) < 4;
        })
        .map((b) => b.floors);
    expect(floors(1659, -1598)).toEqual([8]);
    // One outline on the map, a lower and a higher house in the street.
    expect(floors(1711, -1831)).toEqual([9]);
    expect(floors(1757, -1818)).toEqual([11]);
    // The gym stands apart from its school.
    expect(floors(1654, -1775)).toEqual([4]);
    const own = KIELCE_HD.sections.filter((s) => s.left === 'own' || s.right === 'own');
    expect(own).toHaveLength(1);
    KIELCE_HD.sections.forEach((s, i) => {
      if (i) expect(s.from).toBe(KIELCE_HD.sections[i - 1].to);
    });
  });

  it('hangs a different sign over every trade, clear of the race', () => {
    expect(new Set(DESIGNS.map((d) => d.font))).toEqual(new Set(FONTS));
    expect(new Set(DESIGNS.map((d) => d.kind)).size).toBe(4);
    const looks = DESIGNS.map((d) => [d.font, d.kind, d.bg, d.fg].join());
    expect(new Set(looks).size).toBe(DESIGNS.length);

    const terrain = buildTerrain(t, KIELCE_HD);
    const m = new HdMasonry(t, (x, z) => terrain.heightAt(x, z));
    const free = freeGround(KIELCE_HD.map);
    const fronts = buildTown(m, t, KIELCE_HD, terrain);
    const names = DESIGNS.map((d): [string, string, string] => ['', '', d.trade]);
    const signs = KIELCE_HD.signs.map((s) => signPlace(t, s, free));
    const shops = shopPlaces(t, { on: [0, 1], names }, fronts, free, signs, 97);
    expect(shops.length).toBeGreaterThan(150);
    expect(new Set(shops.map((s) => s.name)).size).toBe(DESIGNS.length);
    // Two of a trade are never in sight of each other.
    shops.forEach((a, i) =>
      shops.slice(0, i).forEach((b) => {
        if (DESIGNS[a.name].trade !== DESIGNS[b.name].trade) return;
        const [p, q] = [a.at(0, 1.6, 0), b.at(0, 1.6, 0)];
        expect(Math.hypot(p[0] - q[0], p[2] - q[2])).toBeGreaterThan(59);
      }),
    );
    // Nothing of it hangs over the road.
    const { mesh } = buildBoards(m, t, KIELCE_HD, fronts, free);
    const p = mesh.geometry.getAttribute('position');
    const spots = new Set<string>();
    for (let i = 0; i < p.count; i++) spots.add(`${p.getX(i).toFixed(1)},${p.getZ(i).toFixed(1)}`);
    const nearest = Math.min(...[...spots].map((v) => offLap(v.split(',').map(Number) as P2)));
    expect(nearest).toBeGreaterThan(t.wallOffset - 0.2);
  }, 60_000);

  it('has more spectators than the true-scale Kielce, each a whole body', () => {
    KIELCE.people!.forEach(([, , every], i) =>
      expect(KIELCE_HD.people![i][2]).toBeLessThan(every * 0.7),
    );
    const rnd = mulberry32(7);
    const heights: number[] = [];
    const seen = new Set<string>();
    for (let k = 0; k < 150; k++) {
      const count = { near: 0, far: 0 };
      const volumes: number[] = [];
      let top = 0;
      const net =
        (which: 'near' | 'far'): Net =>
        (rows, hex, { open }) => {
          const n = rows[0].length;
          expect(rows.every((row) => row.length === n)).toBe(true);
          count[which] += (rows.length - 1) * (open ? n - 1 : n) * 2;
          const points = rows.flat();
          expect(Math.max(...points.map(([x, , z]) => Math.hypot(x - 10, z + 20)))).toBeLessThan(1);
          expect(Math.min(...points.map((p) => p[1]))).toBeGreaterThan(4.99);
          expect(Math.max(...points.map((p) => p[1]))).toBeLessThan(5 + 2.8);
          if (which === 'near') top = Math.max(top, ...rows.flat().map((p) => p[1]));
          seen.add(hex(0, 0).toString(16));
          if (open || rows.length < 3) return;
          // Its faces look outwards: the volume between them is positive.
          const m = rows.flat().reduce((s, p) => s.map((v, i) => v + p[i]), [0, 0, 0]);
          const at = (i: number, j: number) =>
            new THREE.Vector3(
              ...(rows[i][j % n].map((v, q) => v - m[q] / (rows.length * n)) as P3),
            );
          let volume = 0;
          for (let i = 0; i + 1 < rows.length; i++)
            for (let j = 0; j < n; j++) {
              const [a, b, c, d] = [at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j)];
              volume += a.dot(b.clone().cross(c)) + a.dot(c.clone().cross(d));
            }
          volumes.push(volume);
        };
      const m = { rounded: () => ({ near: net('near'), far: net('far') }) };
      const chance = [rnd(), rnd(), rnd(), rnd()] as [number, number, number, number];
      supporter(m as unknown as HdMasonry, [10, 5, -20], rnd() * 7, chance);
      expect(Math.min(...volumes)).toBeGreaterThan(0);
      expect(count.near).toBeGreaterThan(900);
      expect(count.near).toBeLessThan(2000);
      expect(count.far).toBeLessThan(170);
      heights.push(top - 5);
    }
    // Children too, and not all in one colour.
    expect(Math.min(...heights)).toBeLessThan(1.5);
    expect(seen.size).toBeGreaterThan(25);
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
