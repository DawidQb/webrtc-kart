import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { artistsSquare, pillars } from '../src/tracks/kielce-hd/artists';
import { artistsWall, isArtistsBlock } from '../src/tracks/kielce-hd/artists-block';
import { KIELEK, kielek } from '../src/tracks/kielce-hd/boar';
import { makePack } from '../scripts/packs';
import { getTrack } from '../src/tracks';
import { estateTrees } from '../src/tracks/kielce-hd/estate';
import { hostel, HOSTELS, KNOWN, middle, plan } from '../src/tracks/kielce-hd/flats';
import { DEAL, buildBoards, DESIGNS } from '../src/tracks/kielce-hd/boards';
import { isCampus } from '../src/tracks/kielce-hd/campus';
import { onWheels } from '../src/tracks/kielce-hd/cars';
import { isNave } from '../src/tracks/kielce-hd/church';
import { groundUnder } from '../src/tracks/kielce-hd/footing';
import { Fronts } from '../src/tracks/kielce-hd/fronts';
import { isGate, politechnikaGate, SQUARE } from '../src/tracks/kielce-hd/gate';
import { HOLES } from '../src/tracks/kielce-hd/korona';
import { HdMasonry, type Net } from '../src/tracks/kielce-hd/masonry';
import { FRONT_PICTURES, FRONTS } from '../src/tracks/kielce-hd/front-list';
import { CODE } from '../src/tracks/kielce-hd/materials';
import { FONTS, MATERIALS, ROADS } from '../src/tracks/kielce-hd/names';
import { CROSSINGS } from '../src/tracks/kielce-hd/crossings';
import { buildTraffic } from '../src/tracks/kielce-hd/traffic';
import { sideRoads } from '../src/tracks/real-town/life';
import { Square } from '../src/tracks/real-town/square';
import { crowded } from '../src/tracks/real-town/trees';
import { supporter } from '../src/tracks/kielce-hd/people';
import { Wall, windows } from '../src/tracks/kielce-hd/relief';
import { isCollege } from '../src/tracks/kielce-hd/school';
import { floorAt, isFloor, onFloor } from '../src/tracks/kielce-hd/slabs';
import { inSquare, throughSquare } from '../src/tracks/kielce-hd/square';
import { buildStatues } from '../src/tracks/kielce-hd/statues';
import { KIELCE_HD } from '../src/tracks/kielce-hd/town';
import { MAP, type PlaceName } from '../src/tracks/kielce-real/data';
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
  it('is the lap of the true-scale Kielce under another sun, but for Plac Artystów', () => {
    const real = getTrack('kielce-real');
    // The plain one keeps its looks, its way down Sienkiewicza, and needs no pack.
    expect(real.def.pack).toBeUndefined();
    expect(real.def.theme.film).toBeUndefined();
    expect(real.def.points).toBe(KIELCE.map.lap);
    expect(t.def.theme.film).toBeGreaterThan(0);
    expect(t.length - real.length).toBeGreaterThan(60);
    expect(t.length - real.length).toBeLessThan(110);
    // Whatever lies along the lap is where it was on the ground.
    const same = (a: number, b: number, what: string) => {
      const [p, q] = [real.pointAt(a * real.length, 0), t.pointAt(b * t.length, 0)];
      expect(Math.hypot(p.x - q.x, p.z - q.z), what).toBeLessThan(0.5);
    };
    for (const what of ['boostPads', 'itemRows'] as const) {
      expect(t.def[what]).toHaveLength(real.def[what].length);
      real.def[what].forEach((o, i) => same(o.at, t.def[what][i].at, `${what} ${i}`));
    }
    real.def.paved!.forEach(([, to], i) => same(to, t.def.paved![i][1], `paved ${i}`));
    for (const [name, at] of Object.entries(KIELCE.map.places) as [PlaceName, number][])
      if (name !== 'artystow') same(at, KIELCE_HD.map.places[name], name);
    KIELCE.busStops.forEach(([at], i) => same(at, KIELCE_HD.busStops[i][0], `bus stop ${i}`));
    for (const [name, { from, to }] of Object.entries(KIELCE.bridges)) {
      same(from, KIELCE_HD.bridges[name].from, name);
      same(to, KIELCE_HD.bridges[name].to, name);
    }
  });

  it('turns off Sienkiewicza straight at Kiełek, and passes in front of him', () => {
    const [x, z] = KIELEK;
    const near = Array.from({ length: t.n }, (_, i) => i).filter(
      (i) => Math.hypot(t.px[i] - x, t.pz[i] - z) < 60,
    );
    const away = (i: number) => Math.hypot(t.px[i] - x, t.pz[i] - z);
    const least = Math.min(...near.map(away));
    expect(least).toBeGreaterThan(t.wallOffset + 8);
    expect(least).toBeLessThan(19);
    // The driver has him ahead for a good while.
    const ahead = near.filter(
      (i) => ((x - t.px[i]) * t.tx[i] + (z - t.pz[i]) * t.tz[i]) / away(i) > Math.cos(0.12),
    );
    expect(ahead.length).toBeGreaterThan(15);
    // Nobody stands and nothing is put between them, and the arrows are beside the road.
    const terrain = buildTerrain(t, KIELCE_HD);
    const m = new HdMasonry(t, (px, pz) => terrain.heightAt(px, pz));
    throughSquare(m, t);
    for (const i of ahead) {
      const [ax, az] = [x + ((t.px[i] - x) * 9.5) / away(i), z + ((t.pz[i] - z) * 9.5) / away(i)];
      expect(m.blocked(ax, az, 0)).toBe(true);
    }
    const arrows = m.busy.filter(([, , r]) => r < 1);
    expect(arrows.length).toBeGreaterThan(8);
    for (const [ax, az] of arrows) {
      const d = Math.min(...near.map((i) => Math.hypot(t.px[i] - ax, t.pz[i] - az)));
      expect(d).toBeGreaterThan(t.wallOffset + 0.3);
    }
  });

  it('has the slabs of Plac Artystów all the way through it, and not on Sienkiewicza', () => {
    // From bend to bend, over the whole width of the road; nowhere else on the lap.
    for (const d of [-t.halfWidth, 0, t.halfWidth]) {
      const on = Array.from({ length: Math.floor(t.length) }, (_, s) => s).filter((s) => {
        const p = t.pointAt(s, d);
        return isFloor([p.x, p.z]);
      });
      expect(on.at(-1)! - on[0]).toBe(on.length - 1);
      expect(on[0]).toBeGreaterThan(470);
      expect(on[0]).toBeLessThan(490);
      expect(on.at(-1)).toBeGreaterThan(560);
      expect(on.at(-1)).toBeLessThan(580);
    }
  });

  it('lays the slabs in squares: its floor turns the map, but does not skew it', () => {
    const places: P2[] = [KIELEK, [-260, 47], [-280, 60], [-250, 80]];
    for (const p of places) {
      const [x, z] = floorAt(...onFloor(p));
      expect(Math.hypot(x - p[0], z - p[1])).toBeLessThan(0.01);
      for (const q of places) {
        const [[a, b], [c, d]] = [onFloor(p), onFloor(q)];
        const far = Math.hypot(p[0] - q[0], p[1] - q[1]);
        expect(Math.abs(Math.hypot(a - c, b - d) - far)).toBeLessThan(0.01);
      }
    }
  });

  it('builds the steps, the cascade and the pillars of Plac Artystów clear of the race', () => {
    const terrain = buildTerrain(t, KIELCE_HD);
    const ground = groundUnder(t, KIELCE_HD, terrain);
    const m = new HdMasonry(t, (x, z) => terrain.heightAt(x, z));
    const faces: number[][][] = [];
    vi.spyOn(m, 'standing').mockImplementation(() => ({
      near: (p) => void faces.push(p),
      far: (p) => void faces.push(p),
    }));
    artistsSquare(m, t, ground);
    expect(faces.length).toBeGreaterThan(1000);
    for (const f of faces) {
      for (const [x, y, z] of f) {
        expect(offLap([x, z])).toBeGreaterThan(t.wallOffset + 0.4);
        expect(y).toBeLessThan(ground(x, z) + 3.6);
      }
      // What lies flat is seen from above: none of it is inside out. (Posters have an underside.)
      const [p, q, r] = f;
      const [ux, uy, uz] = q.map((v, i) => v - p[i]);
      const [vx, vy, vz] = r.map((v, i) => v - p[i]);
      const up = uz * vx - ux * vz;
      const size = Math.hypot(uy * vz - uz * vy, up, ux * vy - uy * vx);
      if (size > 0.03 && Math.abs(up) / size > 0.3) expect(up).toBeGreaterThan(0);
    }
    // The pillars stand in a row before the block, not in it.
    const block = MAP.buildings()
      .map(({ ring }) =>
        Array.from({ length: ring.length / 2 }, (_, i): P2 => [ring[i * 2], ring[i * 2 + 1]]),
      )
      .filter(isArtistsBlock);
    expect(block.length).toBe(1);
    expect(pillars().length).toBe(7);
    for (const [x, z] of pillars()) {
      for (const [dx, dz] of [
        [0, 0],
        [0.8, 0],
        [-0.8, 0],
        [0, 0.8],
        [0, -0.8],
      ])
        expect(contains(block[0], [x + dx, z + dz])).toBe(false);
      const foot = faces.flat().filter((p) => Math.hypot(p[0] - x, p[2] - z) < 0.9);
      expect(Math.min(...foot.map((p) => p[1]))).toBeLessThan(ground(x, z) - 0.1);
      expect(m.blocked(x, z, 0)).toBe(true);
    }
  });

  it('gives the block on Plac Artystów balconies towards the square, and shops under them', () => {
    const wall = (from: P2, to: P2) => {
      const seen: { y: number[]; out: number; hex: number }[] = [];
      const [ex, ez] = [to[0] - from[0], to[1] - from[1]];
      const l = Math.hypot(ex, ez);
      const put = (p: number[][], _uv: unknown, _code: number, hex: number) =>
        void seen.push({
          y: p.map((v) => v[1]),
          out: Math.max(...p.map(([x, , z]) => (-(x - from[0]) * ez + (z - from[1]) * ex) / l)),
          hex,
        });
      artistsWall(
        { ring: [], angle: 0, hex: 0, from, to, base: 0, top: 13.2, floor: 2.8, floors: 4.7 },
        () => ({ near: put, far: () => {} }),
      );
      return seen;
    };
    // (Seen from outside a wall runs from the left to the right.)
    const front = wall(inSquare(16.4, 48), inSquare(16.4, 19.5));
    const back = wall(inSquare(28, 19.5), inSquare(28, 48));
    expect(Math.max(...front.map((f) => f.out))).toBeGreaterThan(0.8);
    expect(Math.max(...front.map((f) => f.out))).toBeLessThan(1.3);
    expect(Math.max(...back.map((f) => f.out))).toBeLessThan(0.5);
    for (const f of [...front, ...back]) {
      expect(Math.min(...f.y)).toBeGreaterThan(-0.5);
      expect(Math.max(...f.y)).toBeLessThan(13.7);
    }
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
      parts.reduce((from, { to }) => (expect(to).toBeGreaterThan(from), to), 0);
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
    for (const p of HOLES.flat()) expect(offLap(p)).toBeGreaterThan(t.wallOffset + 3);
    const { count, pos } = KIELCE_HD.map.trees();
    const trees = Array.from({ length: count }, (_, i): P2 => [pos[i * 2], pos[i * 2 + 1]]);
    // South of the bridge and north of it.
    expect(HOLES).toHaveLength(2);
    for (const hole of HOLES) {
      expect(trees.filter((p) => contains(hole, p))).toEqual([]);
      for (const { ring } of KIELCE_HD.map.buildings())
        expect(contains(hole, middle(ring))).toBe(false);
    }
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
    const shops = shopPlaces(t, { on: [0, 1], names }, fronts, free, signs, DEAL);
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
    // The pavilions on Sienkiewicza have rows of shops too, all of them at the street.
    expect(m.parades.length).toBeGreaterThan(5);
    const rows = m.parades.map(({ a, b, y }) => {
      const [x, z] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const away = Array.from({ length: t.n }, (_, i) => Math.hypot(t.px[i] - x, t.pz[i] - z));
      expect(Math.min(...away)).toBeLessThan(26);
      return { a, b, y, s: t.project(x, y, z).s };
    });
    const { mesh } = buildBoards(m, t, KIELCE_HD, fronts, rows, free);
    const p = mesh.geometry.getAttribute('position');
    const spots = new Set<string>();
    for (let i = 0; i < p.count; i++) spots.add(`${p.getX(i).toFixed(1)},${p.getZ(i).toFixed(1)}`);
    const nearest = Math.min(...[...spots].map((v) => offLap(v.split(',').map(Number) as P2)));
    expect(nearest).toBeGreaterThan(t.wallOffset - 0.2);
  }, 60_000);

  /** Between the rings of a body: positive if its faces look outwards. */
  const volume = (rows: number[][][]) => {
    const n = rows[0].length;
    const m = rows.flat().reduce((s, p) => s.map((v, i) => v + p[i]), [0, 0, 0]);
    const at = (i: number, j: number) =>
      new THREE.Vector3(...(rows[i][j % n].map((v, q) => v - m[q] / (rows.length * n)) as P3));
    let sum = 0;
    for (let i = 0; i + 1 < rows.length; i++)
      for (let j = 0; j < n; j++) {
        const [a, b, c, d] = [at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j)];
        sum += a.dot(b.clone().cross(c)) + a.dot(c.clone().cross(d));
      }
    return sum;
  };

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
          volumes.push(volume(rows));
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

  it('knows the ground beside the lap: pavement, verge, and the river bank below a bridge', () => {
    const terrain = buildTerrain(t, KIELCE_HD);
    const ground = groundUnder(t, KIELCE_HD, terrain);
    const step = (name: string, own: number) => {
      const { from, to } = KIELCE_HD.sections.find((s) => s.name === name)!;
      const p = t.pointAt(((from + to) / 2) * t.length, t.wallOffset + own);
      return ground(p.x, p.z) - p.y;
    };
    expect(step('sienkiewicza', 1)).toBeCloseTo(0.058);
    expect(step('szydlowek', 1)).toBeCloseTo(-0.03);
    expect(step('silnica', 0.1)).toBeCloseTo(0.08);
    expect(step('silnica', 1)).toBeLessThan(-0.35);
    expect(step('most', 1)).toBeLessThan(-1);
  });

  it('stands a car on all its wheels, also on a slope', () => {
    const slope = (x: number, z: number) => 5 + 0.08 * x - 0.05 * z;
    for (const a of [0, 1, 2.5, -2]) {
      const m = onWheels(new THREE.Matrix4(), [3, 9, 4], a, slope);
      expect(m.determinant()).toBeCloseTo(1);
      for (const [u, v] of [
        [1.3, 0.7],
        [1.3, -0.7],
        [-1.3, 0.7],
        [-1.3, -0.7],
      ]) {
        const p = new THREE.Vector3(u, 0, v).applyMatrix4(m);
        expect(Math.abs(p.y - slope(p.x, p.z))).toBeLessThan(0.02);
      }
      // Its nose still points along `a`.
      const nose = new THREE.Vector3(1, 0, 0).transformDirection(m);
      expect(nose.x * Math.cos(a) + nose.z * Math.sin(a)).toBeGreaterThan(0.99);
    }
    // (Half on a wall it stays level.)
    const wall = onWheels(new THREE.Matrix4(), [0, 9, 0], 0, (x) => (x > 0 ? 9 : 4));
    expect(new THREE.Vector3(1, 0, 0).applyMatrix4(wall).y).toBe(9);
  });

  it('stands the boar, the coach, the flags and the fountain on the ground, clear of the race', () => {
    const terrain = buildTerrain(t, KIELCE_HD);
    const m = new HdMasonry(t, (x, z) => terrain.heightAt(x, z));
    /** The lowest point of what stands within three metres of a place. */
    const feet = new Map<string, number>();
    const volumes: number[] = [];
    const seen = (which: string, x: number, z: number, rows: number[][][]) => {
      const key = `${which} ${Math.round(x / 6)},${Math.round(z / 6)}`;
      const low = Math.min(...rows.flat().map((p) => p[1] - terrain.heightAt(p[0], p[2])));
      feet.set(key, Math.min(feet.get(key) ?? 99, low));
    };
    const rounded = vi.spyOn(m, 'rounded').mockImplementation((x, z) => {
      expect(offLap([x, z])).toBeGreaterThan(t.wallOffset + 2);
      const net =
        (which: string): Net =>
        (rows, _hex, { open }) => {
          seen(which, x, z, rows);
          if (!open && rows.length > 2) volumes.push(volume(rows));
        };
      return { near: net('near'), far: net('far') };
    });
    buildStatues(m, terrain);
    expect(rounded.mock.calls.length).toBeGreaterThan(20);
    expect(volumes.length).toBeGreaterThan(150);
    expect(Math.min(...volumes)).toBeGreaterThan(0);
    // From close by and from afar: nothing hangs in the air (the coach is on a wall, and so are
    // its passengers).
    for (const [key, low] of feet) expect(low, key).toBeLessThan(1.6);
    const at = (x: number, z: number, which = 'near') =>
      feet.get(`${which} ${Math.round(x / 6)},${Math.round(z / 6)}`)!;
    for (const which of ['near', 'far']) {
      expect(at(...KIELEK, which)).toBeLessThan(0.2);
      expect(at(22, 4, which)).toBeLessThan(0.02);
      expect(at(-724, -404, which)).toBeLessThan(0.02);
    }
  });

  it('has Kiełek in the round place where the map has him, looking down the square', () => {
    // OpenStreetMap: 50.87070 N, 20.62753 E.
    const [lat0, lon0] = [50.8716, 20.6312];
    const x = (20.62753 - lon0) * Math.cos((lat0 * Math.PI) / 180) * 111320;
    const z = (lat0 - 50.8707) * 111200;
    expect(Math.hypot(KIELEK[0] - x, KIELEK[1] - z)).toBeLessThan(0.5);
    const terrain = buildTerrain(t, KIELCE_HD);
    const m = new HdMasonry(t, (px, pz) => terrain.heightAt(px, pz));
    const points: number[][] = [];
    vi.spyOn(m, 'rounded').mockImplementation(() => {
      const near: Net = (rows, _hex, { code }) => {
        if (code === CODE.carved) points.push(...rows.flat());
      };
      return { near, far: () => {} };
    });
    kielek(m, terrain);
    const about = points.filter((p) => Math.hypot(p[0] - KIELEK[0], p[2] - KIELEK[1]) < 1.1);
    const ground = terrain.heightAt(...KIELEK);
    // 2.2 m of stone over the cobbles in their frame.
    const top = Math.max(...about.map((p) => p[1])) - ground;
    expect(top).toBeGreaterThan(2.35);
    expect(top).toBeLessThan(2.55);
    // His snout is on the side of Sienkiewicza, his rump on that of the gallery.
    const body = about.filter((p) => p[1] - ground > 1.6);
    const north = KIELEK[1] - Math.min(...body.map((p) => p[2]));
    const south = Math.max(...body.map((p) => p[2])) - KIELEK[1];
    expect(north).toBeGreaterThan(south);
    expect(north).toBeGreaterThan(0.8);
  });

  it('names the start on both sides of its gantry', () => {
    const [a, b] = KIELCE_HD.letters!.filter((l) => l.text.startsWith('START'));
    const beam = t.pointAt(0, 0);
    for (const l of [a, b]) {
      expect(l.up).toBeGreaterThan(5.4);
      expect(l.up + l.h / 2).toBeLessThan(6.6);
      expect(l.w).toBeLessThan(2 * t.halfWidth + 3);
      // Just before the beam's face, which is 0.15 m from its middle.
      const off = (l.x - beam.x) * l.face![0] + (l.z - beam.z) * l.face![1];
      expect(off).toBeGreaterThan(0.155);
      expect(off).toBeLessThan(0.2);
    }
    expect(a.face![0]).toBeCloseTo(-b.face![0]);
    expect(KIELCE.letters!.some((l) => l.text.startsWith('START'))).toBe(false);
  });

  it('leaves out windows where the wall has no room, and stalls before the shops', () => {
    const codes = new Set<number>();
    const put = (_: number[][], __: number[][], code: number) => void codes.add(code);
    const wall = new Wall(put, [0, 0, 0], [0.9, 0], 7, 0xddccaa);
    windows(wall, 'public', 0, 2, [0, 0], 0.4);
    expect(Math.max(...codes)).toBeLessThan(64);
    const front: P2 = [-555, -126];
    const at = (town: typeof KIELCE) =>
      town.map.buildings().filter(({ ring }) =>
        contains(
          Array.from({ length: ring.length / 2 }, (_, i): P2 => [ring[i * 2], ring[i * 2 + 1]]),
          front,
        ),
      );
    expect(at(KIELCE)).toHaveLength(1);
    expect(at(KIELCE_HD)).toHaveLength(0);
  });

  it('has a door behind every balcony of a town house, not a window with a sill', () => {
    for (const layer of ['tenement', 'tenementArch'] as const) {
      // The lowest glass of each of three bays, 3 m wide, on both storeys.
      const glass = new Map<string, number>();
      const put = (p: number[][], _: number[][], code: number) => {
        if (code < 64) return;
        const [x, y] = [0, 1].map((k) => Math.min(...p.map((v) => v[k])));
        const key = `${Math.floor(x / 3)} ${Math.floor(y / 3.4)}`;
        glass.set(key, Math.min(glass.get(key) ?? 99, y % 3.4));
      };
      windows(new Wall(put, [0, 0, 0], [9, 0], 6.8, 0xddccaa), layer, 3, 2, [0, 1], 0.4, [1]);
      expect(glass.size).toBe(6);
      for (const [key, y] of glass)
        if (key.startsWith('1')) expect(y).toBeLessThan(0.3);
        else expect(y).toBeGreaterThan(0.7);
    }
  });

  it('has one cornice on a photographed house, not a board through it', () => {
    const fronts = new Fronts();
    const [a, b] = FRONTS[1].line;
    const quad = (y0: number, y1: number, out: number) => {
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const [nx, nz] = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l].map((v) => v * out);
      const at = (p: P2, y: number) => [p[0] + nx, y, p[1] + nz];
      return [at(a, y0), at(b, y0), at(b, y1), at(a, y1)];
    };
    expect(fronts.hidesBoard(quad(26, 26.24, 0.4))).toBe(false);
    expect(fronts.take(quad(18, 26.5, 0), 'tenement')).toBe(true);
    expect(fronts.hidesBoard(quad(26, 26.24, 0.4))).toBe(true);
    // The one at the back, and a lower one, stay.
    expect(fronts.hidesBoard(quad(26, 26.24, -9))).toBe(false);
    expect(fronts.hidesBoard(quad(20, 20.24, 0.4))).toBe(false);
  });

  it('has its crossings, signs and lights where they are, beside the race', () => {
    // Each crossing of the lap is painted on it once.
    expect(KIELCE_HD.zebras).toHaveLength(CROSSINGS.length);
    const sorted = [...KIELCE_HD.zebras].sort((a, b) => a - b);
    sorted.slice(1).forEach((v, i) => expect((v - sorted[i]) * t.length).toBeGreaterThan(6));
    const terrain = buildTerrain(t, KIELCE_HD);
    const m = new HdMasonry(t, (x, z) => terrain.heightAt(x, z));
    const free = freeGround(KIELCE_HD.map);
    const ground = groundUnder(t, KIELCE_HD, terrain);
    const street = sideRoads(KIELCE_HD, t);
    const { meshes, clear } = buildTraffic(m, t, KIELCE_HD, free, ground, street);
    // Two signs at nearly every crossing, and all that stands does so off the road.
    expect(clear.length).toBeGreaterThan(CROSSINGS.length * 2);
    for (const { x, z } of clear) expect(offLap([x, z])).toBeGreaterThan(t.wallOffset + 0.2);
    // Lamps, noise barriers, petrol stations and fences leave the lap free as well.
    expect(m.busy.length).toBeGreaterThan(900);
    for (const [x, z] of m.busy) expect(offLap([x, z])).toBeGreaterThan(t.wallOffset + 0.2);
    expect(m.cars.length).toBeGreaterThan(5);
    const p = new THREE.Vector3();
    for (const { geometry, name } of meshes) {
      const at = geometry.getAttribute('position');
      let low = 0;
      for (let i = 0; i < at.count; i += 3) {
        p.fromBufferAttribute(at, i);
        // Over the road only the arms of the traffic lights.
        const { s, d } = t.project(p.x, p.y, p.z);
        const road = t.pointAt(s, d);
        const over = p.y - road.y;
        if (Math.hypot(road.x - p.x, road.z - p.z) > 1) continue;
        if (Math.abs(d) < t.halfWidth && Math.abs(over) < 4.6) low++;
      }
      expect(low, name).toBe(0);
    }
  }, 60_000);

  it('leaves the taller of two trees that stand in one another', () => {
    const tree = (x: number, high: number, r = 3) => ({ x, z: 0, r, high, conifer: false });
    const [big, inside, beside, far] = [tree(0, 12), tree(0.8, 6), tree(7, 11), tree(30, 5)];
    expect(crowded([inside, far, big, beside])).toEqual(new Set([inside]));
  });

  it('shows cells of the map in full close by, simply further off, and as one from afar', () => {
    const cells = [-60, 60].map((x) => {
      const lod = new THREE.LOD();
      lod.position.set(100 + x, 0, 0);
      return lod.addLevel(new THREE.Object3D(), 0).addLevel(new THREE.Object3D(), 1);
    });
    const far = new THREE.Object3D();
    const square = new Square(cells, far, 120);
    square.updateMatrixWorld(true);
    const cam = new THREE.PerspectiveCamera();
    const seen = (x: number) => {
      cam.position.set(x, 0, 0);
      cam.updateMatrixWorld();
      square.update(cam);
      for (const c of cells) c.update(cam);
      return [far.visible, ...cells.map((c) => c.levels[0].object.visible)];
    };
    expect(cells[1].getWorldPosition(new THREE.Vector3()).x).toBeCloseTo(160);
    expect(far.getWorldPosition(new THREE.Vector3()).x).toBeCloseTo(0);
    expect(seen(100)).toEqual([false, true, true]);
    expect(seen(200)).toEqual([false, false, true]);
    // Nowhere does the whole of it get simple while one of its cells is not yet.
    for (let x = 200; x < 400; x += 5) {
      const [all, , near] = seen(x);
      expect(all && near).toBe(false);
    }
    expect(seen(400)[0]).toBe(true);
    square.until(30);
    expect(seen(240)[0]).toBe(true);
  });

  it('draws walls, trees and cars more simply from afar, and still more so under strain', () => {
    const scene = new THREE.Scene();
    const lamps = vi.spyOn(HdMasonry.prototype, 'standing');
    const people = vi.spyOn(HdMasonry.prototype, 'rounded');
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
      // (In the row of the barrier where the houses leave no room behind it.)
      expect(offLap(p)).toBeGreaterThan(t.wallOffset);
      expect(houses.some((h) => contains(h, p))).toBe(false);
    }
    // The balconies and cornices of the photographed fronts leave no long stretch without them.
    for (const side of [1, -1]) {
      const row = at
        .map(([x, z]) => t.project(x, 0, z))
        .filter(({ s, d }) => d * side > 0 && s > 320 && s < 430)
        .map(({ s }) => s)
        .sort((a, b) => a - b);
      const gaps = [320, ...row].map((s, i) => (row[i] ?? 430) - s);
      expect(Math.max(...gaps)).toBeLessThan(32);
    }
    lamps.mockRestore();
    // Nobody hangs in the air beyond the railing of a bridge (the statues are further off).
    const ground = groundUnder(t, KIELCE_HD, buildTerrain(t, KIELCE_HD));
    expect(people.mock.calls.length).toBeGreaterThan(300);
    for (const [x, z] of people.mock.calls) {
      const { s, d } = t.project(x, ground(x, z), z);
      if (offLap([x, z]) < 16) expect(t.pointAt(s, d).y - ground(x, z)).toBeLessThan(0.7);
    }
    people.mockRestore();
    const lods: THREE.LOD[] = [];
    const batches: THREE.BatchedMesh[] = [];
    view.group.traverse((o) => {
      if (o instanceof THREE.LOD) lods.push(o);
      if (o instanceof THREE.BatchedMesh) batches.push(o);
    });
    expect(lods.length).toBeGreaterThan(50);
    expect(batches).toHaveLength(1);
    expect(batches[0].instanceCount).toBeGreaterThan(300);
    // (Their bodies have no floor: the sun must not shine through the roof.)
    expect((batches[0].material as THREE.Material).shadowSide).toBe(THREE.DoubleSide);
    // Every wheel is on the ground, but for a few cars that stand across a step.
    const place = new THREE.Matrix4();
    let adrift = 0;
    for (let i = 0; i < batches[0].instanceCount; i++) {
      batches[0].getMatrixAt(i, place);
      const gaps = [-1.3, 1.3].flatMap((u) =>
        [-0.7, 0.7].map((v) => {
          const p = new THREE.Vector3(u, 0, v).applyMatrix4(place);
          return p.y - ground(p.x, p.z);
        }),
      );
      if (Math.max(...gaps) > 0.08) adrift++;
    }
    expect(adrift).toBeLessThan(batches[0].instanceCount * 0.01);
    const near = lods.filter((l) => l.name.startsWith('near '));
    const far = () => Math.max(...near.map((l) => l.levels.at(-1)!.distance));
    const usual = far();
    scene.userData.strain = 3;
    view.update(0);
    expect(far()).toBeLessThan(usual / 2);
    scene.userData.strain = 0;
    view.update(0);
    expect(far()).toBe(usual);
    // What belongs to a square of the map lies there: the small things of one are left out as soon
    // as it is far away, wherever they are.
    const strays: string[] = [];
    view.group.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || !/^(town|relief|walls) /.test(o.name)) return;
      const g = o.geometry as THREE.BufferGeometry;
      if (!g.boundingSphere) g.computeBoundingSphere();
      if (g.boundingSphere!.radius > 260) strays.push(o.name);
    });
    expect(strays).toEqual([]);
    // Railings and signs are cut out of whole sheets by their pictures: these darken no nooks.
    const shut = new THREE.Layers();
    shut.set(7);
    const cutOut: string[] = [];
    let casts = 0;
    view.group.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || !o.layers.test(shut)) return;
      casts++;
      for (const m of [o.material].flat() as THREE.Material[])
        if (m.transparent || m.alphaTest > 0) cutOut.push(o.name);
    });
    expect(cutOut).toEqual([]);
    expect(casts).toBeGreaterThan(1000);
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
