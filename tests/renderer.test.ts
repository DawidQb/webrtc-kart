import { describe, expect, it } from 'vitest';
import { ResolutionGovernor } from '../src/game/renderer';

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
    expect(feed(g, 2, 500)).toEqual([]);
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
