import { describe, expect, it } from 'vitest';
import {
  Carver,
  courses,
  row,
  spread,
  straighten,
  type Patch,
  type Skew,
} from '../src/tracks/kielce-hd/carver';

interface Quad {
  p: number[][];
  uv: number[][];
  code: number;
  small?: boolean;
  normals?: number[][];
}

/** A front of 10 m x 10 m along x, whose outside is towards +z, and what is made on it. */
function front({
  patches,
  skew,
  mirror = false,
}: { patches?: Patch[]; skew?: Skew; mirror?: boolean } = {}) {
  const made: Quad[] = [];
  const c = new Carver(
    {
      mx: 0.1,
      my: 0.1,
      bottom: 100,
      y0: 0,
      code: 1,
      glass: 2,
      mirror,
      spot: (x) => ({ p: [mirror ? 10 - x : x, 0], e: [mirror ? -1 : 1, 0], n: [0, 1] }),
      put: (_x, small) => (p, uv, code, _hex, _open, normals) =>
        void made.push({ p, uv, code, small, normals }),
    },
    patches,
    [],
    skew,
  );
  return { c, made };
}

/** Which way a polygon faces, as long as twice its area. */
const facing = (p: number[][]) =>
  p.reduce(
    ([x, y, z], [ax, ay, az], i) => {
      const [bx, by, bz] = p[(i + 1) % p.length];
      return [x + ay * bz - az * by, y + az * bx - ax * bz, z + ax * by - ay * bx];
    },
    [0, 0, 0],
  );
const dot = (a: number[], b: number[]) => a.reduce((s, v, i) => s + v * b[i], 0);
const range = (v: number[]) => [Math.min(...v), Math.max(...v)];

describe('Carver', () => {
  it('leaves out the holes, and sets glass into them', () => {
    const { c, made } = front();
    c.wall(0, [[20, 20, 40, 60, { deep: 0.3 }]]);
    const area = (quads: Quad[]) => quads.reduce((s, q) => s + facing(q.p)[2] / 2, 0);
    const [wall, glass] = [made.filter((q) => q.code === 1), made.filter((q) => q.code === 2)];
    const flat = wall.filter((q) => q.p.every((v) => Math.abs(v[2]) < 1e-6));
    expect(area(flat)).toBeCloseTo(100 - 8);
    expect(area(glass)).toBeCloseTo(8);
    for (const { p } of glass) for (const v of p) expect(v[2]).toBeCloseTo(-0.3);
  });

  it('makes bodies that face outwards, in a mirror as well', () => {
    for (const mirror of [false, true]) {
      const { c, made } = front({ mirror });
      c.block([40, 40, 60, 60], 0.5);
      expect(made).toHaveLength(5);
      const middle = [5, 5, 0.25];
      for (const { p } of made)
        expect(
          dot(
            facing(p),
            p[0].map((v, k) => v - middle[k]),
          ),
        ).toBeGreaterThan(0);
      made.length = 0;
      // Round things, too: with a normal of their own at each corner.
      c.boss([40, 40, 60, 60], 0.5);
      c.turned(
        20,
        [20, 60],
        [
          [0, 0.3],
          [1, 0.4],
        ],
        0.4,
        { n: 8 },
      );
      for (const { p, normals } of made) {
        const out = facing(p);
        expect(Math.hypot(...out)).toBeGreaterThan(0);
        for (const n of normals ?? []) expect(dot(out, n)).toBeGreaterThan(0);
      }
    }
  });

  it('gives a thing the colours of its own place', () => {
    const { c, made } = front();
    c.block([40, 40, 60, 50], 0.5);
    const face = made.find((q) => facing(q.p)[2] > 1e-6)!;
    const uv = face.uv.flat();
    expect(range(uv.filter((_, i) => i % 2 === 0))).toEqual([0.4, 0.6]);
    expect(range(uv.filter((_, i) => i % 2 === 1))).toEqual([0.4, 0.5]);
    made.length = 0;
    c.dyed([5, 7], () => c.block([40, 40, 60, 50], 0.5));
    for (const q of made) for (const at of q.uv) expect(at).toEqual([0.05, 0.07]);
  });

  it('shows another part of the picture where it is patched, to the line', () => {
    const { c, made } = front({
      patches: [
        [
          [40, 0, 60, 100],
          [10, 0, 30, 100],
        ],
      ],
    });
    c.wall(0, []);
    c.block([30, 40, 70, 60], 0.2);
    for (const { p, uv } of made)
      p.forEach(([x], i) => {
        const mid = p.reduce((s, v) => s + v[0], 0) / p.length;
        const want = mid > 4 && mid < 6 ? x / 10 - 0.3 : x / 10;
        expect(uv[i][0]).toBeCloseTo(want);
      });
    made.length = 0;
    c.own(() => c.block([42, 40, 50, 60], 0.2));
    for (const { p, uv } of made) p.forEach(([x], i) => expect(uv[i][0]).toBeCloseTo(x / 10));
  });

  it('keeps the little things apart', () => {
    const { c, made } = front();
    c.small(() => c.block([10, 10, 12, 12], 0.05));
    c.block([20, 10, 30, 12], 0.05);
    expect(made.filter((q) => q.small)).toHaveLength(5);
    expect(made.filter((q) => !q.small)).toHaveLength(5);
  });

  it('stands things on one another', () => {
    const { c, made } = front();
    c.on(0.5, () => c.on(0.2, () => c.block([10, 10, 20, 20], 0.1)));
    c.block([10, 10, 20, 20], 0.1);
    expect(range(made.slice(0, 5).flatMap((q) => q.p.map((v) => v[2])))[1]).toBeCloseTo(0.8);
    expect(range(made.slice(5).flatMap((q) => q.p.map((v) => v[2])))[1]).toBeCloseTo(0.1);
  });

  it('makes a balustrade within its box, open between its posts', () => {
    const { c, made } = front();
    c.balustrade([20, 50, 60, 60], 1, { n: 6 });
    const at = made.flatMap((q) => q.p);
    const [[l, r], [b, t], [, out]] = [0, 1, 2].map((k) => range(at.map((v) => v[k])));
    expect(l).toBeGreaterThan(1.8);
    expect(r).toBeLessThan(6.2);
    expect(b).toBeGreaterThan(3.9);
    expect(t).toBeLessThan(5.1);
    expect(out).toBeLessThan(1.2);
    expect(made.some((q) => q.small)).toBe(true);
  });
});

describe('straighten', () => {
  it('finds a place of the house in a picture that is askew', () => {
    const at = straighten({
      upright: [
        [
          50,
          [
            [40, 0],
            [60, 100],
          ],
        ],
      ],
      level: [
        [
          50,
          [
            [0, 40],
            [100, 60],
          ],
        ],
      ],
    });
    const near = (p: number[], q: number[]) => p.forEach((v, i) => expect(v).toBeCloseTo(q[i]));
    near(at([0, 0]), [0, 0]);
    near(at([100, 100]), [100, 100]);
    near(at([50, 50]), [50, 50]);
    near(at([50, 0]), [40, 0]);
    near(at([50, 100]), [60, 100]);
    near(at([0, 50]), [0, 40]);
    near(at([25, 0]), [20, 0]);
  });

  it('cuts a wall where its picture bends', () => {
    const skew: Skew = {
      level: [
        [
          50,
          [
            [0, 50],
            [50, 40],
            [100, 50],
          ],
        ],
      ],
    };
    const { c, made } = front({ skew });
    c.wall(0, [[20, 48, 30, 52]]);
    const straight = front();
    straight.c.wall(0, [[20, 48, 30, 52]]);
    expect(made.length).toBeGreaterThan(straight.made.length);
  });
});

it('sets out rows', () => {
  expect(spread(3, 10, 20)).toEqual([10, 15, 20]);
  expect(row(1, 2, { deep: 0.1 }, [3, 4], [5, 6])).toEqual([
    [3, 1, 4, 2, { deep: 0.1 }],
    [5, 1, 6, 2, { deep: 0.1 }],
  ]);
  expect(courses(1, 9, 20, 30)).toEqual([
    [1, 9, 20],
    [1, 9, 30],
  ]);
});
