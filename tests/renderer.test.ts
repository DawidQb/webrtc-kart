import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { governorFor, plainPictures, ResolutionGovernor } from '../src/game/renderer';

const feed = (g: ResolutionGovernor, dt: number, n: number) => {
  const changes: number[] = [];
  for (let i = 0; i < n; i++) {
    const r = g.sample(dt);
    if (r !== null) changes.push(r);
  }
  return changes;
};

describe('ResolutionGovernor', () => {
  it('keeps the resolution while frames are fine (60 fps)', () => {
    expect(feed(new ResolutionGovernor(2), 1 / 60, 1000)).toEqual([]);
  });

  it('steps down while frames are slow, never below the minimum, never back up', () => {
    const g = new ResolutionGovernor(2);
    expect(feed(g, 1 / 30, 1000)).toEqual([1.75, 1.5, 1.25, 1]);
    expect(feed(g, 1 / 120, 1000)).toEqual([]);
    expect(g.ratio).toBe(1);
  });

  it('ignores long gaps (hidden tab, loading) and short hitches', () => {
    const g = new ResolutionGovernor(2);
    for (let i = 0; i < 50; i++) expect([...feed(g, 2, 2), ...feed(g, 1 / 60, 3)]).toEqual([]);
    expect(feed(g, 30, 500)).toEqual([]);
    expect(g.ratio).toBe(2);
    // One hitch among good frames doesn't lower the average past the limit.
    const changes: number[] = [];
    for (let i = 0; i < 900; i++) {
      const r = g.sample(i % 90 === 0 ? 0.3 : 1 / 60);
      if (r !== null) changes.push(r);
    }
    expect(changes).toEqual([]);
  });

  it('adapts quickly even on a very slow machine (5 fps)', () => {
    const g = new ResolutionGovernor(2);
    expect(feed(g, 0.2, 8)).toEqual([1.75]); // after ~1.5 s, not after 90 frames
    // One step didn't help: now several at once.
    expect(feed(g, 0.2, 8)).toEqual([1]);
    feed(g, 0.2, 8);
    expect(g.strain).toBe(3);
  });

  it('notices frames that take longer than half a second, too', () => {
    const g = new ResolutionGovernor(1.5);
    expect(feed(g, 0.8, 2)).toEqual([]);
    expect(feed(g, 0.8, 1)).toEqual([1]);
    expect(g.strain).toBeGreaterThan(0);
  });

  it('takes one step at a time where little is missing', () => {
    expect(feed(new ResolutionGovernor(2), 1 / 40, 1000)).toEqual([1.75, 1.5, 1.25, 1]);
  });

  it('does not judge the first two seconds of a track, when any computer is slow', () => {
    const g = new ResolutionGovernor(2);
    g.begin();
    expect(feed(g, 0.4, 5)).toEqual([]);
    expect(feed(g, 1 / 60, 1000)).toEqual([]);
    // (Nor does the time it takes to build one use them up.)
    g.begin();
    expect(feed(g, 8, 1)).toEqual([]);
    expect(feed(g, 0.3, 5)).toEqual([]);
    // One that stays slow is noticed soon after.
    expect(feed(g, 0.3, 10).at(-1)).toBeLessThan(1.5);
  });

  it('gives up more of the resolution, down to the floor, only once all else is left out', () => {
    const g = new ResolutionGovernor(1.25, 1, 0.25, false, 0.4);
    const seen: [number, number][] = [];
    for (let i = 0; i < 600; i++) if (g.sample(1 / 40) !== null) seen.push([g.ratio, g.strain]);
    expect(seen).toEqual([
      [1, 0],
      [0.75, 3],
      [0.5, 3],
      [0.4, 3],
    ]);
  });

  it('keeps the resolution of a 1x screen', () => {
    expect(feed(new ResolutionGovernor(1, 1), 1 / 20, 1000)).toEqual([]);
  });

  it('reports strain only once the resolution is at its lowest, up to 3', () => {
    const g = new ResolutionGovernor(1.25);
    feed(g, 1 / 30, 50); // 1.5 s
    expect([g.ratio, g.strain]).toEqual([1, 0]);
    feed(g, 1 / 30, 50);
    expect(g.strain).toBe(1);
    feed(g, 1 / 60, 1000);
    expect(g.strain).toBe(1);
    feed(g, 1 / 30, 1000);
    expect(g.strain).toBe(3);
  });

  it('lets a track leave out its extra first, once, before the resolution goes down', () => {
    const g = new ResolutionGovernor(1.25);
    const slow = (n: number) => {
      const changes: (number | null)[] = [];
      for (let i = 0; i < n; i++) changes.push(g.sample(1 / 30, true));
      return changes.filter((r) => r !== null);
    };
    expect(slow(50)).toEqual([]);
    expect([g.spared, g.ratio, g.strain]).toEqual([true, 1.25, 0]);
    expect(slow(50)).toEqual([1]);
    // Without one, it goes straight for the resolution.
    const plain = new ResolutionGovernor(1.25);
    expect(feed(plain, 1 / 30, 50)).toEqual([1]);
    expect(plain.spared).toBe(false);
  });

  it('on a phone, leaves an even 30 fps alone (Low Power Mode), but not an uneven one', () => {
    const phone = () => new ResolutionGovernor(2, 1, 0.25, true);
    expect(feed(phone(), 1 / 30, 1000)).toEqual([]);
    expect(feed(phone(), 1 / 24, 1000)).toEqual([1.75, 1.5, 1.25, 1]);
    expect(feed(phone(), 1 / 40, 1000)).toEqual([1.75, 1.5, 1.25, 1]);
    const g = phone();
    let changes = 0;
    for (let i = 0; i < 300; i++) if (g.sample(i % 2 ? 1 / 60 : 3 / 60) !== null) changes++;
    expect(changes).toBeGreaterThan(0);
  });
});

describe('the graphics chosen in the settings', () => {
  const laptop = [1366, 768];
  const big = [3840, 2160];

  it('full: nothing is ever left out', () => {
    expect(governorFor('full', laptop, 1)).toBeNull();
  });

  it('automatic: starts with everything, and may go down to a coarse picture', () => {
    const g = governorFor('auto', laptop, 1.5)!;
    expect([g.ratio, g.strain, g.spared]).toEqual([1.5, 0, false]);
    feed(g, 0.2, 200);
    expect(g.strain).toBe(3);
    // Still some 960 x 540 dots.
    expect(g.ratio ** 2 * laptop[0] * laptop[1]).toBeCloseTo(960 * 540, -2);
  });

  it('automatic: on a big screen the dots go before the details', () => {
    const g = governorFor('auto', big, 1)!;
    const at: number[] = [];
    for (let i = 0; i < 400 && g.strain === 0; i++) if (g.sample(1 / 40) !== null) at.push(g.ratio);
    expect(at).toEqual([0.75, 0.5]);
  });

  it('light: starts with the least, at once', () => {
    const g = governorFor('light', laptop, 1.5)!;
    expect([g.strain, g.spared]).toEqual([3, true]);
    expect(g.ratio).toBeCloseTo(0.94, 2);
    expect(governorFor('light', big, 1)!.ratio).toBeCloseTo(1 / 3, 2);
  });

  it('a phone keeps one dot for each pixel, and has no extra to begin with', () => {
    const g = governorFor('auto', [852, 393], 2, true)!;
    expect(g.spared).toBe(true);
    feed(g, 0.2, 400);
    expect([g.ratio, g.strain]).toEqual([1, 3]);
  });
});

it('pictures stop being sharp at a slant, on the GPU as well if they are there already', () => {
  const gl = {
    TEXTURE_2D: 1,
    TEXTURE_2D_ARRAY: 2,
    getExtension: () => ({ TEXTURE_MAX_ANISOTROPY_EXT: 3 }),
    texParameterf: vi.fn(),
  };
  const [sent, waiting, stack, plain] = [
    new THREE.Texture(),
    new THREE.Texture(),
    new THREE.DataArrayTexture(),
    new THREE.Texture(),
  ];
  for (const t of [sent, waiting, stack]) t.anisotropy = 8;
  const there = new Map<THREE.Texture, string>([
    [sent, 'flat'],
    [stack, 'stack'],
    [plain, 'plain'],
  ]);
  const bindTexture = vi.fn();
  const renderer = {
    getContext: () => gl,
    properties: { get: (t: THREE.Texture) => ({ __webglTexture: there.get(t) }) },
    state: { bindTexture },
  } as unknown as THREE.WebGLRenderer;
  plainPictures(renderer, [sent, waiting, stack, plain]);
  expect([sent, waiting, stack].map((t) => t.anisotropy)).toEqual([1, 1, 1]);
  expect(bindTexture.mock.calls).toEqual([
    [1, 'flat'],
    [2, 'stack'],
  ]);
  expect(gl.texParameterf.mock.calls).toEqual([
    [1, 3, 1],
    [2, 3, 1],
  ]);
});
