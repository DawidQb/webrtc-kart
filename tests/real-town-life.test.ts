import { describe, expect, it } from 'vitest';
import { getTrack } from '../src/tracks';
import { KIELCE } from '../src/tracks/kielce-real/town';
import { NEUKOELLN } from '../src/tracks/neukoelln-real/town';
import { sideRoads, standPeople } from '../src/tracks/real-town/life';
import { Masonry } from '../src/tracks/real-town/masonry';
import { freeGround } from '../src/tracks/real-town/place';
import { busStopPlace, signPlace } from '../src/tracks/real-town/props';
import { split } from '../src/tracks/real-town/road';
import { coverOf, planRoof, shown } from '../src/tracks/real-town/roof';
import type { P2, Wing } from '../src/tracks/real-town/roof';
import { buildTerrain } from '../src/tracks/real-town/terrain';
import { thickness } from '../src/tracks/real-town/town';
import { parkCars } from '../src/tracks/real-town/vehicles';
import { ZYWIEC } from '../src/tracks/zywiec-real/town';

describe('roof wings', () => {
  const wing: Wing = {
    corners: [
      [0, 0],
      [10, 0],
      [10, 6],
      [0, 6],
    ],
    ends: ['gable', 'hip'],
    half: 3,
  };

  it('knows how deep under the slopes a point is', () => {
    expect(coverOf(wing, [5, 3])).toBeCloseTo(3);
    expect(coverOf(wing, [5, 1])).toBeCloseTo(1);
    expect(coverOf(wing, [0.5, 3])).toBeCloseTo(3); // under a gable: the full height
    expect(coverOf(wing, [9.5, 3])).toBeCloseTo(0.5); // under a hip: near its eaves
    expect(coverOf(wing, [12, 3])).toBeLessThan(0);
  });

  it('draws a wall only where no other wing hides it', () => {
    const along =
      (z: number) =>
      (f: number): P2 => [f * 20, z];
    const flat = () => 0;
    expect(shown([], along(3), flat)).toEqual([[0, 1]]);
    const parts = shown([wing], along(3), flat);
    expect(parts).toHaveLength(1);
    expect(parts[0][0]).toBeCloseTo(0.5, 1);
    expect(parts[0][1]).toBe(1);
  });

  it('keeps to the walls of a house that is not quite square', () => {
    const ring: P2[] = [
      [0, 0],
      [14, 0.5],
      [14, 8],
      [0, 8.4],
    ];
    const plan = planRoof(ring, 0, false);
    if (plan.kind !== 'wings') throw new Error(plan.kind);
    for (const [x, z] of ring)
      expect(
        Math.min(...plan.wings[0].corners.map((c) => Math.hypot(c[0] - x, c[1] - z))),
      ).toBeLessThan(0.01);
  });

  it('measures an outline across its narrowest way', () => {
    const c = Math.SQRT1_2;
    const turned = (
      [
        [0, 0],
        [12, 0],
        [12, 3],
        [0, 3],
      ] as P2[]
    ).map(([x, z]): P2 => [x * c - z * c, x * c + z * c]);
    expect(thickness(turned)).toBeCloseTo(3);
  });
});

it('closes the short gaps in the garden fences, and leaves the long ones', () => {
  const gaps = (from: number, to: number) => (i: number) => i >= from && i < to;
  expect(split(0, 50, gaps(10, 18))).toEqual([
    [[10, 18]],
    [
      [0, 10],
      [18, 50],
    ],
  ]);
  expect(split(0, 50, gaps(10, 40))).toEqual([[], [[0, 50]]]);
  expect(split(0, 50, () => false)).toEqual([[], [[0, 50]]]);
});

it('nothing stands where something stands already', () => {
  const m = new Masonry();
  m.busy.push([10, 10, 0.5]);
  expect(m.blocked(10.6, 10, 0.25)).toBe(true);
  expect(m.blocked(10.9, 10, 0.25)).toBe(false);
});

describe.each([
  ['Kielce', 'kielce-real', KIELCE],
  ['Żywiec', 'zywiec-real', ZYWIEC],
  ['Neukölln', 'neukoelln-real', NEUKOELLN],
] as const)('street life of true-scale %s', (_, id, town) => {
  const t = getTrack(id);
  const free = freeGround(town.map);
  const terrain = buildTerrain(t, town);

  it('has room for its bus shelters and signs', () => {
    for (const [at, sd] of town.busStops)
      expect(busStopPlace(t, at * t.length, sd, free), `the stop at ${at}`).toBeDefined();
    for (const s of town.signs) {
      const p = signPlace(t, s, free);
      expect(free(p.x, p.z, 0.1), `the sign at ${s.at}`).toBe(true);
    }
  });

  it('parks cars and stands people clear of the race, the houses and each other', () => {
    const m = new Masonry();
    const spots: P2[] = [];
    const goto = m.goto.bind(m);
    m.goto = (x, z, fine) => {
      spots.push([x, z]);
      goto(x, z, fine);
    };
    parkCars(m, t, town, free);
    const cars = spots.splice(0);
    expect(cars.length).toBeGreaterThan(15);
    const streets = sideRoads(town, t);
    standPeople(m, t, town, terrain, free, streets);
    if (town.people) expect(spots.length).toBeGreaterThan(40);
    const off = ([x, z]: P2) => {
      const c = t.pointAt(t.project(x, terrain.heightAt(x, z), z).s, 0);
      return Math.hypot(x - c.x, z - c.z);
    };
    for (const p of cars) {
      expect(free(p[0], p[1], 1)).toBe(true);
      expect(off(p)).toBeGreaterThan(t.wallOffset + 1);
    }
    for (const p of spots) {
      expect(free(p[0], p[1], 0.4)).toBe(true);
      expect(off(p)).toBeGreaterThan(t.wallOffset + 0.3);
      expect(streets(p, 0), `a person on a side road at (${p})`).toBe(false);
    }
    const gap = (a: P2[], b: P2[], r: number) => {
      for (const p of a)
        for (const q of b)
          if (p !== q && Math.hypot(p[0] - q[0], p[1] - q[1]) < r)
            expect.fail(`too close at (${p}) and (${q})`);
    };
    gap(cars, cars, 4);
    gap(spots, spots, 0.45);
    gap(spots, cars, 1);
  });
});
