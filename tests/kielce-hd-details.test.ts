import * as THREE from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { getTrack } from '../src/tracks';
import { PLACES, SIZE } from '../src/tracks/kielce-hd/decals';
import { buildDomes } from '../src/tracks/kielce-hd/domes';
import { FRONTS } from '../src/tracks/kielce-hd/front-list';
import { Fronts } from '../src/tracks/kielce-hd/fronts';
import { HdMasonry } from '../src/tracks/kielce-hd/masonry';
import { CODE } from '../src/tracks/kielce-hd/materials';
import { PICTURES } from '../src/tracks/kielce-hd/pictures';
import { pierced, Wall, type Opening, type Put, type Rain } from '../src/tracks/kielce-hd/relief';
import { buildRoofs } from '../src/tracks/kielce-hd/roofs';
import { drawRuns, RUNS } from '../src/tracks/kielce-hd/runs';
import { Nooks } from '../src/tracks/kielce-hd/shade';
import { tiles } from '../src/tracks/kielce-hd/tiles';
import { KIELCE_HD } from '../src/tracks/kielce-hd/town';
import type { LayerName } from '../src/tracks/real-town/masonry';
import { contains, type P2 } from '../src/tracks/real-town/roof';
import { buildTerrain } from '../src/tracks/real-town/terrain';
import { buildTown } from '../src/tracks/real-town/town';

const t = getTrack('kielce-hd');

describe('the photographed fronts of Kielce High-Res', () => {
  it('cuts each hole out of the wall once, below the eaves', () => {
    for (const [picture, front] of Object.entries(PICTURES)) {
      const { holes, joints = [], patches = [], top = 0, gables = [] } = front;
      holes.forEach(([l, o, r, u], i) => {
        expect(l, picture).toBeLessThan(r);
        expect(o, picture).toBeLessThan(u);
        expect(Math.min(l, o), picture).toBeGreaterThanOrEqual(0);
        expect(Math.max(r, u), picture).toBeLessThanOrEqual(100);
        expect(u, picture).toBeGreaterThan(top);
        for (const [l2, o2, r2, u2] of holes.slice(0, i))
          expect(l < r2 && l2 < r && o < u2 && o2 < u, `${picture} ${[l, o, r, u]}`).toBe(false);
      });
      for (const [l, r, y] of joints) {
        expect(l, picture).toBeLessThan(r);
        expect(y, picture).toBeGreaterThan(top);
        expect(y, picture).toBeLessThan(100);
      }
      for (const [[l, o, r, u], from] of patches) {
        expect(l, picture).toBeLessThan(r);
        expect(o, picture).toBeLessThan(u);
        expect(Math.min(...from), picture).toBeGreaterThanOrEqual(0);
        expect(Math.max(...from), picture).toBeLessThanOrEqual(100);
      }
      // A gable begins and ends at the eaves, and goes from left to right.
      for (const { line } of gables) {
        expect([line[0][1], line.at(-1)![1]], picture).toEqual([top, top]);
        line.forEach(([x, y], i) => {
          expect(y, picture).toBeLessThanOrEqual(top);
          if (i) expect(x, picture).toBeGreaterThanOrEqual(line[i - 1][0]);
        });
      }
    }
  });

  /** All that is built of one front on a wall from y = 0 to 10, close by and from afar. */
  const built = (picture: string) => {
    const fronts = new Fronts();
    const { line, parts } = FRONTS.find((f) => f.parts.some((p) => p.picture === picture))!;
    line.slice(1).forEach(([bx, bz], i) => {
      const [ax, az] = line[i];
      const wall = [
        [ax, 0, az],
        [bx, 0, bz],
        [bx, 10, bz],
        [ax, 10, az],
      ];
      expect(fronts.take(wall, 'tenement')).toBe(true);
    });
    type Level = 'near' | 'far' | 'fine';
    const quads: Record<Level, { p: number[][]; uv: number[][]; code: number }[]> = {
      near: [],
      far: [],
      fine: [],
    };
    const into =
      (to: Level): (() => Put) =>
      () =>
      (p, uv, code) =>
        quads[to].push({ p, uv, code });
    fronts.build(into('near'), into('far'), into('fine'));
    return { ...quads, line, parts };
  };

  it('builds the gables above the eaves, close by and from afar', () => {
    for (const [picture, high] of [
      ['sienkiewicza40', 11],
      ['bank', 13],
    ] as const) {
      const { near, far } = built(picture);
      for (const quads of [near, far]) {
        const top = Math.max(...quads.flatMap((q) => q.p.map((v) => v[1])));
        expect(top, picture).toBeGreaterThan(high);
        expect(top, picture).toBeLessThan(16);
      }
    }
    expect(Math.max(...built('versal').near.flatMap((q) => q.p.map((v) => v[1])))).toBeCloseTo(10);
  });

  it('carves every front, and not too finely', () => {
    const triangles = (quads: { p: number[][] }[]) => quads.reduce((s, q) => s + q.p.length - 2, 0);
    for (const { parts } of FRONTS) {
      const { near, fine } = built(parts[0].picture);
      const name = parts.map((p) => p.picture).join();
      // (The theatre has the most, for it is three pictures wide.)
      expect(triangles(near), name).toBeGreaterThan(800);
      expect(triangles(near), name).toBeLessThan(parts.length > 2 ? 26_000 : 12_000);
      expect(triangles(fine), name).toBeLessThan(13_000);
    }
  });

  it('draws the eaves back behind a front with gables only', () => {
    const wall = (picture: string) => {
      const [[ax, az], [bx, bz]] = FRONTS.find((f) => f.parts[0].picture === picture)!.line;
      return [
        [ax, 0, az],
        [bx, 0, bz],
        [bx, 10, bz],
        [ax, 10, az],
      ];
    };
    const fronts = new Fronts();
    for (const picture of ['bank', 'versal']) {
      const [a, b] = wall(picture);
      fronts.take(wall(picture), 'tenement');
      const l = Math.hypot(b[0] - a[0], b[2] - a[2]);
      const [ex, ez] = [(b[0] - a[0]) / l, (b[2] - a[2]) / l];
      const over = (out: number) => [
        (a[0] + b[0]) / 2 - ez * out,
        10,
        (a[2] + b[2]) / 2 + ex * out,
      ];
      const eaves = [over(0.4), over(0), over(-2)];
      const at = fronts.tuck(eaves);
      const out = ([x, , z]: number[]) => (z - a[2]) * ex - (x - a[0]) * ez;
      if (picture === 'bank') {
        expect(out(at[0])).toBeCloseTo(-0.12);
        expect(out(at[1])).toBeCloseTo(-0.12);
        expect(at[2]).toEqual(eaves[2]);
      } else expect(at).toEqual(eaves);
    }
  });

  it('stays within the pictures, and mirrors the right wing of the theatre', () => {
    for (const { parts } of FRONTS) {
      const { near, fine } = built(parts[0].picture);
      const all = [...near, ...fine].flatMap(({ uv }) => uv.flat());
      const [low, high] = [Math.min, Math.max].map((f) => all.reduce((a, b) => f(a, b)));
      expect(low, parts[0].picture).toBeGreaterThan(-0.01);
      expect(high, parts[0].picture).toBeLessThan(1.01);
    }
    const { far, line } = built('teatr');
    expect(far).toHaveLength(3);
    const from = ({ p }: { p: number[][] }) =>
      Math.hypot(p[0][0] - line[0][0], p[0][2] - line[0][1]);
    const [left, middle, right] = [...far].sort((a, b) => from(a) - from(b));
    expect(left.code).toBe(right.code);
    expect(left.code).not.toBe(middle.code);
    expect(left.uv.map(([u]) => u)).toEqual([0, 1, 1, 0]);
    expect(right.uv.map(([u]) => Math.round(u))).toEqual([1, 0, 0, 1]);
  });
});

describe('the small things of Kielce High-Res', () => {
  let m: HdMasonry;
  let walls: [number[][], LayerName][];
  beforeAll(() => {
    const take = vi.spyOn(Fronts.prototype, 'take');
    const terrain = buildTerrain(t, KIELCE_HD);
    m = new HdMasonry(t, (x, z) => terrain.heightAt(x, z));
    m.common = true;
    buildTown(m, t, KIELCE_HD, terrain);
    m.common = false;
    walls = take.mock.calls.filter((_, i) => take.mock.results[i].value);
    take.mockRestore();
  }, 60_000);

  it('keeps the photographed fronts clear of the barrier along the race', () => {
    const fronts = new Fronts();
    for (const wall of walls) expect(fronts.take(...wall)).toBe(true);
    const near: string[] = [];
    let n = 0;
    const put = (): Put => (p) => {
      for (const [x, y, z] of p) {
        const { s, d } = t.project(x, y, z);
        const over = y - t.pointAt(s, 0).y;
        // (Balconies, lanterns and awnings may reach out over it.)
        if (over < 0 || over > 2) continue;
        n++;
        if (Math.abs(d) < t.wallOffset) near.push(`${s}: ${d}, ${over} up`);
      }
    };
    fronts.build(put, () => () => {}, put);
    expect(n).toBeGreaterThan(10_000);
    expect(near).toEqual([]);
  }, 60_000);

  it('gives every picture for walls and streets a place of its own', () => {
    const all = [...PLACES];
    all.forEach(([name, [x, y, w, h]], i) => {
      expect(Math.min(x, y), name).toBeGreaterThanOrEqual(0);
      expect(Math.max(x + w, y + h), name).toBeLessThanOrEqual(SIZE);
      for (const [other, [x2, y2, w2, h2]] of all.slice(0, i))
        expect(x < x2 + w2 && x2 < x + w && y < y2 + h2 && y2 < y + h, `${name} ${other}`).toBe(
          false,
        );
    });
  });

  it('puts chimneys and domes on roofs, not beside the houses', () => {
    const aloft = vi.spyOn(HdMasonry.prototype, 'aloft');
    const rings = m.roofs.map((r) => r.ring);
    const inside = (p: P2) => rings.some((r) => contains(r, p));
    buildRoofs(m);
    expect(aloft.mock.calls.length).toBeGreaterThan(1000);
    expect(aloft.mock.calls.filter((p) => !inside(p))).toEqual([]);
    aloft.mockClear();
    buildDomes(m);
    // Hotel Versal and Sienkiewicza 19.
    expect(aloft.mock.calls).toHaveLength(2);
    expect(aloft.mock.calls.every(inside)).toBe(true);
    aloft.mockRestore();
  }, 60_000);

  it('knows which walls are bare, and that a garage has a door', () => {
    expect(m.blank.length).toBeGreaterThan(200);
    for (const { from, to, high } of m.blank) {
      expect(high).toBeGreaterThan(2);
      expect(Math.hypot(to[0] - from[0], to[1] - from[2])).toBeGreaterThan(2);
    }
    // (Garages along Pocieszka: one of their fronts is all doors.)
    const doors = m.holes.filter((h) => h.r > 1 && h.y1 - h.y0 > 1.8);
    expect(doors.length).toBeGreaterThan(50);
  });
});

describe('Nooks', () => {
  const shader = (material: THREE.Material) => {
    const s = {
      uniforms: {} as Record<string, THREE.IUniform>,
      vertexShader: '',
      fragmentShader: '#include <common>\nvoid main() {\n#include <aomap_fragment>\n}',
    };
    material.onBeforeCompile(s as THREE.WebGLProgramParametersWithUniforms, null!);
    return s;
  };

  it('shades a material once, and keeps programs apart', () => {
    const nooks = new Nooks(new THREE.Group());
    const [a, b, c] = [0, 1, 2].map(() => new THREE.MeshStandardMaterial());
    a.onBeforeCompile = (s) => void (s.uniforms.mine = { value: 1 });
    b.customProgramCacheKey = () => 'its own';
    for (const m of [a, a, b, c]) nooks.on(m);
    const s = shader(a);
    expect(s.uniforms.mine.value).toBe(1);
    expect(s.fragmentShader.split('uniform sampler2D nooks;')).toHaveLength(2);
    expect(s.fragmentShader).toContain('indirectDiffuse *= open');
    expect(new Set([a, b, c].map((m) => m.customProgramCacheKey())).size).toBe(3);
    // One look for all: the uniforms are the same objects.
    expect(shader(b).uniforms.nooks).toBe(s.uniforms.nooks);
    nooks.dispose();
  });

  it('works only while the computer keeps up, and leaves the renderer as it was', () => {
    const nooks = new Nooks(new THREE.Group());
    const material = new THREE.MeshStandardMaterial();
    nooks.on(material);
    const { nookShade } = shader(material).uniforms;
    const canvas = null;
    let target: THREE.WebGLRenderTarget | null = canvas;
    const drawn: (THREE.WebGLRenderTarget | null)[] = [];
    const renderer = {
      autoClear: true,
      shadowMap: { autoUpdate: true },
      info: { autoReset: true },
      getCurrentViewport: (v: THREE.Vector4) => v.set(0, 0, 1280, 720),
      getRenderTarget: () => target,
      setRenderTarget: (to: THREE.WebGLRenderTarget | null) => void (target = to),
      render: () => {
        expect(renderer.shadowMap.autoUpdate).toBe(false);
        drawn.push(target);
      },
    };
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.1, 2000);
    const frame = () =>
      nooks.mesh.onBeforeRender(
        renderer as unknown as THREE.WebGLRenderer,
        scene,
        camera,
        null!,
        null!,
        null!,
      );
    frame();
    expect(drawn).toHaveLength(3);
    expect(drawn.every((d) => d!.width === 640 && d!.height === 360)).toBe(true);
    expect(nookShade.value).toBe(1);
    expect(scene.userData.extra).toBe(true);
    expect([target, renderer.autoClear, renderer.shadowMap.autoUpdate]).toEqual([null, true, true]);
    for (const slow of [{ spared: true }, { spared: false, strain: 1 }]) {
      Object.assign(scene.userData, slow);
      frame();
      expect(drawn).toHaveLength(3);
      expect(nookShade.value).toBe(0);
    }
    nooks.dispose();
    expect(scene.userData.extra).toBe(false);
  });
});

it('cuts the ground into squares, without losing or doubling any of it', () => {
  const plane = new THREE.PlaneGeometry(100, 60, 10, 6).rotateX(-Math.PI / 2);
  const whole = new THREE.Mesh(plane, new THREE.MeshStandardMaterial());
  whole.name = 'ground';
  whole.receiveShadow = true;
  const cut = tiles(whole, 30);
  expect(cut).toHaveLength(8);
  const corners = (m: THREE.Mesh) => {
    const all = [...m.geometry.index!.array];
    return all.flatMap((_, i) => (i % 3 ? [] : [all.slice(i, i + 3).join()]));
  };
  expect(cut.flatMap(corners).sort()).toEqual(corners(whole).sort());
  for (const m of cut) {
    expect([m.name, m.receiveShadow, m.material]).toEqual(['ground', true, whole.material]);
    expect(m.geometry.getAttribute('position')).toBe(plane.getAttribute('position'));
    expect(m.geometry.boundingSphere!.radius).toBeLessThan(30);
  }
});

it('draws of the walls only what a shadow map, or the look for nooks, has a use for', () => {
  const m = new HdMasonry(t, () => 0);
  const p = t.pointAt(1000, 12);
  const { near } = m.standing(p.x, p.z);
  // Upright boards of these widths (m), each looking both ways.
  for (const w of [0.03, 0.1, 0.3, 2])
    for (const side of [1, -1]) {
      const [a, b] = [p.x - (w / 2) * side, p.x + (w / 2) * side];
      const board = [
        [a, 0, p.z],
        [b, 0, p.z],
        [b, 3, p.z],
        [a, 3, p.z],
      ];
      near(board, [[0, 0], [1, 0], [1, 1], [0, 1]], CODE.paint, 0xffffff, 1); // prettier-ignore
    }
  const { meshes } = m.buildNear(new THREE.MeshStandardMaterial());
  const relief = meshes.find((o) => o.name.startsWith('relief'))!;
  const { drawRange, index } = relief.geometry;
  const at = relief.geometry.getAttribute('position');
  /** The widths of what is drawn, and the whole of it afterwards. */
  const drawn = (before: () => void, after: () => void) => {
    before();
    const { start } = relief.geometry.drawRange;
    const count = Math.min(relief.geometry.drawRange.count, index!.count);
    const widths = new Set<number>();
    for (let i = start; i < start + count; i += 3) {
      const xs = [0, 1, 2].map((k) => at.getX(index!.getX(i + k)));
      widths.add(Math.round((Math.max(...xs) - Math.min(...xs)) * 100));
    }
    after();
    expect(relief.geometry.drawRange).toEqual({ start: 0, count: Infinity });
    return { widths: [...widths].sort((a, b) => a - b), count };
  };
  expect(drawRange).toEqual({ start: 0, count: Infinity });
  const sun = (half: number) => {
    const c = new THREE.OrthographicCamera(-half, half, half, -half);
    const rest = [null!, null!, null!, c, relief.geometry, null!, null!] as const;
    return drawn(
      () => relief.onBeforeShadow(...rest),
      () => relief.onAfterShadow(...rest),
    );
  };
  // (In its shadow only the sides towards the sun, and sheets from both sides.)
  expect(sun(34)).toEqual({ widths: [10, 30, 200], count: 24 });
  expect(sun(220)).toEqual({ widths: [30, 200], count: 18 });
  const eye = (layer: number) => {
    const c = new THREE.PerspectiveCamera();
    c.layers.set(layer);
    const rest = [null!, null!, c, relief.geometry, null!, null!] as const;
    return drawn(
      () => relief.onBeforeRender(...rest),
      () => relief.onAfterRender(...rest),
    );
  };
  expect(eye(7)).toEqual({ widths: [10, 30, 200], count: 36 });
  expect(eye(0)).toEqual({ widths: [3, 10, 30, 200], count: 48 });
});

describe('what rain leaves on plaster', () => {
  it('runs down in many ways, always the same ones', () => {
    const data = drawRuns(7);
    expect(drawRuns(7)).toEqual(data);
    const size = data.length / 4 / RUNS;
    const [wide, high] = [160, 320];
    expect(size).toBe(wide * high);
    for (const c of [0, 1, 2]) {
      const seen = new Set<string>();
      for (let k = 0; k < RUNS; k++) {
        const at = (x: number, y: number) => data[(k * size + y * wide + x) * 4 + c];
        const row = (y: number) => Array.from({ length: wide }, (_, x) => at(x, y));
        const sum = (y: number) => row(y).reduce((a, b) => a + b, 0);
        seen.add(row(12).join());
        // Dirtiest right below the sill, and nothing left at the foot of the picture.
        expect(sum(6)).toBeGreaterThan(2 * sum(high / 2));
        expect(sum(high - 1)).toBe(0);
        // Those that stand alone end before the picture does.
        if (c < 2) for (let y = 0; y < high; y++) expect(at(0, y) + at(wide - 1, y)).toBe(0);
        // Something runs there, but the wall is still to be seen between it.
        const dirty = row(6).filter((v) => v > 40).length;
        expect(Math.max(...row(6))).toBeGreaterThan(c === 2 ? 5 : 40);
        expect(dirty).toBeLessThan(wide * 0.8);
      }
      expect(seen.size).toBe(RUNS);
    }
  });

  const windows = Array.from({ length: 12 }, (_, k): Opening => ({
    u: 1.5 + 3 * k,
    w: 1.2,
    y0: 0.9,
    y1: 2.3,
    window: 'lace',
  }));
  /** The faces of a storey 36 m long by what they are made of, and how large they are. */
  const wall = (rain?: Rain, height = 3) => {
    const faces: { code: number; p: number[][]; uv: number[][] }[] = [];
    const w = new Wall((p, uv, code) => faces.push({ p, uv, code }), [5, 0, 9], [41, 9], height, 1);
    pierced(w, 0, 3, windows, undefined, rain);
    return faces;
  };
  const area = (all: { p: number[][] }[]) =>
    all.reduce((s, { p }) => s + (p[1][0] - p[0][0]) * (p[2][1] - p[1][1]), 0);
  const front = (all: ReturnType<typeof wall>) =>
    all.filter(({ code, p }) => p.every((v) => v[2] === 9) && code < CODE.window(0));

  it('leaves a house alone that has just been painted', () => {
    const codes = wall({ dirt: 0 }).map((f) => f.code);
    expect(codes).not.toContain(CODE.stained);
    expect(codes).not.toContain(CODE.leaking);
  });

  it('is never the same under two windows, and covers the wall once', () => {
    const clean = front(wall({ dirt: 0 }));
    for (const rain of [{ dirt: 1 }, { dirt: 0.5 }, { dirt: 1, above: windows }]) {
      const faces = front(wall(rain, 'above' in rain ? 6 : 3));
      // (They lap over each other by a hair.)
      expect(Math.abs(area(faces) - area(clean))).toBeLessThan(0.02 * area(clean));
      const runs = faces.filter((f) => f.code === CODE.stained && f.p[0][1] < 0.1);
      expect(runs.length).toBeGreaterThan(4);
      const ids = runs.map(({ uv }) => Math.round(uv[0][0] / 64));
      expect(new Set(ids).size).toBeGreaterThan(ids.length * 0.7);
      for (const { p, uv } of runs) {
        const id = Math.round(uv[0][0] / 64);
        expect(id).toBeGreaterThanOrEqual(RUNS);
        expect(id).toBeLessThan(8 * RUNS);
        // The end of the sill is where the number says 0, and what runs from it begins below it.
        const zero = windows.some(({ u, w }) =>
          [-1, 1].some((side) =>
            [0, 1].every((k) => {
              const end = 5 + u + side * (w / 2 + 0.06);
              return Math.abs(side * (end - p[k][0]) - (uv[k][0] - 64 * id)) < 1e-6;
            }),
          ),
        );
        expect(zero).toBe(true);
        expect(uv[2][1]).toBeCloseTo(0.9 - p[2][1], 6);
      }
      // Some sills stay clean at one end or both.
      expect(runs.length).toBeLessThan(24);
    }
  });
});

it('has codes for the materials that do not collide', () => {
  const fixed = [CODE.stained, CODE.leaking, CODE.carved, CODE.paint];
  expect(new Set(fixed).size).toBe(fixed.length);
  expect(CODE.stained).toBeLessThan(CODE.front(0));
});
