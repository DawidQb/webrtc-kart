import { describe, expect, it } from 'vitest';
import { getTrack } from '../src/tracks';
import { MAP as KIELCE } from '../src/tracks/kielce-real/data';
import { freeGround } from '../src/tracks/real-town/place';
import { polePlaces } from '../src/tracks/real-town/props';
import { contains, grow, joinRow, planRoof } from '../src/tracks/real-town/roof';
import type { P2, RoofPlan } from '../src/tracks/real-town/roof';
import { MAP as ZYWIEC } from '../src/tracks/zywiec-real/data';
import { ZYWIEC as TOWN } from '../src/tracks/zywiec-real/town';

const box = (x0: number, z0: number, x1: number, z1: number): P2[] => [
  [x0, z0],
  [x1, z0],
  [x1, z1],
  [x0, z1],
];
const ell: P2[] = [
  [0, 0],
  [20, 0],
  [20, 8],
  [9, 8],
  [9, 18],
  [0, 18],
];

/** The parts of the plan that the rain does not get past. */
const covers = (plan: RoofPlan, p: P2) =>
  plan.kind === 'flat' ||
  (plan.kind === 'wings' ? plan.wings.some((w) => contains(w.corners, p)) : contains(plan.ring, p));

/** Points a little inside the outline that no part of the roof is over. */
function holes(ring: P2[], plan: RoofPlan): number {
  const [xs, zs] = [0, 1].map((k) => ring.map((p) => p[k]));
  // (One of the two is the smaller, whichever way round the outline runs.)
  const inner = grow(ring, -0.6);
  const outer = grow(ring, 0.6);
  let bare = 0;
  for (let i = 0; i < 24; i++)
    for (let j = 0; j < 24; j++) {
      const p: P2 = [
        Math.min(...xs) + ((i + 0.5) / 24) * (Math.max(...xs) - Math.min(...xs)),
        Math.min(...zs) + ((j + 0.5) / 24) * (Math.max(...zs) - Math.min(...zs)),
      ];
      if (contains(ring, p) && contains(inner, p) && contains(outer, p) && !covers(plan, p)) bare++;
    }
  return bare / 576;
}

describe('roofs of real footprints', () => {
  it('puts one ridge on a rectangle, along the given direction', () => {
    const plan = planRoof(box(0, 0, 16, 8), 0, false);
    if (plan.kind !== 'wings') throw new Error(plan.kind);
    expect(plan.wings).toHaveLength(1);
    expect(plan.wings[0].half).toBeCloseTo(4);
    expect(plan.wings[0].ends).toEqual(['gable', 'gable']);
  });

  it('gives an L-shaped house a wing that runs into the main roof', () => {
    const plan = planRoof(ell, 0, false);
    if (plan.kind !== 'wings') throw new Error(plan.kind);
    expect(plan.wings).toHaveLength(2);
    expect(plan.wings.flatMap((w) => w.ends).filter((e) => e === 'open')).toHaveLength(1);
    expect(holes(ell, plan)).toBe(0);
  });

  it('never twists the slopes of a tapering house', () => {
    const plan = planRoof(
      [
        [0, 0],
        [14, 3],
        [14, 6],
        [0, 9],
      ],
      0,
      false,
    );
    expect(plan.kind).toBe('tent');
  });

  it('leaves out the eaves only where the next house stands', () => {
    const next = box(16, 0, 30, 8);
    const taken = (p: P2) => contains(next, p);
    const row = joinRow(planRoof(box(0, 0, 16, 8), 0, true), taken);
    if (row.kind !== 'wings') throw new Error(row.kind);
    expect([...row.wings[0].ends].sort()).toEqual(['hip', 'party']);
    const cut: P2[] = [
      [0, 0],
      [16, 0],
      [16, 8],
      [4, 8],
      [0, 4],
    ];
    const tent = joinRow(planRoof(cut, 0, false), taken);
    if (tent.kind !== 'tent') throw new Error(tent.kind);
    expect(tent.party).toEqual([false, true, false, false, false]);
    const outer = grow(cut, 0.5, tent.party);
    expect(Math.max(...outer.map((p) => p[0]))).toBeCloseTo(16);
    expect(Math.min(...outer.map((p) => p[1]))).toBeCloseTo(-0.5);
  });

  it.each([
    ['Kielce', KIELCE],
    ['Żywiec', ZYWIEC],
  ])('covers every house by the road in %s', (_, map) => {
    let n = 0;
    for (const b of map.buildings()) {
      if (b.dist > 60 || b.roof === 'flat') continue;
      const ring = Array.from({ length: b.ring.length / 2 }, (_, i): P2 => [
        b.ring[i * 2],
        b.ring[i * 2 + 1],
      ]);
      const plan = planRoof(ring, b.angle, b.roof === 'hip');
      if (plan.kind === 'wings')
        for (const c of plan.wings.flatMap((w) => w.corners))
          expect(Number.isFinite(c[0] + c[1])).toBe(true);
      const bare = holes(ring, plan);
      if (bare > 0.02) expect.fail(`${Math.round(bare * 100)}% bare at ${ring[0]}`);
      n++;
    }
    expect(n).toBeGreaterThan(50);
  });
});

it('power lines keep off the houses', () => {
  const t = getTrack('zywiec-real');
  const free = freeGround(ZYWIEC);
  let poles = 0;
  for (const [a, b] of TOWN.poles)
    for (const p of polePlaces(t, [a * t.length, b * t.length], free)) {
      poles++;
      expect(free(p.x, p.z, 0.3), `a pole in a house at (${p.x}, ${p.z})`).toBe(true);
    }
  expect(poles).toBeGreaterThan(10);
});
