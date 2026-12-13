// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import {
  ghostPose,
  GHOST_HZ,
  GhostRecorder,
  loadRecords,
  recordFor,
  RECORDS_KEY,
  sanitizeRecords,
  saveRecords,
  submitResult,
  type Ghost,
} from '../src/game/time-trial';

beforeEach(() => localStorage.clear());

/** A ghost driving along +x at 10 m/s for `seconds`. */
function straightGhost(seconds: number, lapTime = seconds): Ghost {
  const rec = new GhostRecorder();
  rec.start();
  for (let t = 0; t <= seconds; t += 1 / 60) rec.sample(t, t * 10, 1, 0, Math.PI / 2);
  return rec.finish(lapTime);
}

describe('ghost recording and playback', () => {
  it('samples at GHOST_HZ regardless of the step rate', () => {
    const g = straightGhost(2);
    expect(g.poses.length / 4).toBe(2 * GHOST_HZ + 1);
  });

  it('replays smoothly in sync with lap time (interpolated between samples)', () => {
    const g = straightGhost(3);
    for (const t of [0, 0.01, 0.333, 1.5, 2.71]) {
      const p = ghostPose(g, t)!;
      expect(p.x).toBeCloseTo(t * 10, 1);
      expect(p.y).toBe(1);
      expect(p.yaw).toBeCloseTo(Math.PI / 2);
    }
    // Moves continuously: no jumps bigger than speed * dt.
    let prev = ghostPose(g, 0)!.x;
    for (let t = 1 / 60; t < 2.9; t += 1 / 60) {
      const x = ghostPose(g, t)!.x;
      expect(x - prev).toBeGreaterThan(0);
      expect(x - prev).toBeLessThan(10 / 60 + 0.02);
      prev = x;
    }
  });

  it('has no pose before the lap or after the recording', () => {
    const g = straightGhost(1);
    expect(ghostPose(g, -0.1)).toBeNull();
    expect(ghostPose(g, 1.5)).toBeNull();
    expect(ghostPose({ poses: [], lapTime: 1 }, 0)).toBeNull();
  });

  it('fills gaps so samples stay in step with time', () => {
    const rec = new GhostRecorder();
    rec.start();
    rec.sample(0, 0, 0, 0, 0);
    rec.sample(0.5, 5, 0, 0, 0); // half a second later
    expect(rec.finish(1).poses.length / 4).toBe(0.5 * GHOST_HZ + 1);
  });

  it('interpolates yaw the short way round', () => {
    const g: Ghost = { poses: [0, 0, 0, 3.1, 0, 0, 0, -3.1, 0, 0, 0, -3.1], lapTime: 1 };
    const yaw = ghostPose(g, 0.5 / GHOST_HZ)!.yaw;
    expect(Math.abs(Math.abs(yaw) - Math.PI)).toBeLessThan(0.05);
  });
});

describe('records', () => {
  it('beating the best lap replaces the saved ghost; a slower lap does not', () => {
    const r = loadRecords();
    const g1 = straightGhost(1, 45);
    expect(submitResult(r, 'coastal', { lap: { time: 45, ghost: g1 } }).newLap).toBe(true);
    const g2 = straightGhost(1, 47);
    expect(submitResult(r, 'coastal', { lap: { time: 47, ghost: g2 } }).newLap).toBe(false);
    expect(recordFor('coastal', r).ghost).toBe(g1);
    const g3 = straightGhost(1, 43);
    expect(submitResult(r, 'coastal', { lap: { time: 43, ghost: g3 } }).newLap).toBe(true);
    expect(recordFor('coastal', r)).toMatchObject({ bestLap: 43, ghost: g3 });
  });

  it('tracks best race time separately from the best lap', () => {
    const r = loadRecords();
    expect(submitResult(r, 'coastal', { race: 140 }).newRace).toBe(true);
    expect(submitResult(r, 'coastal', { race: 150 }).newRace).toBe(false);
    expect(recordFor('coastal', r)).toMatchObject({ bestRace: 140, bestLap: null });
  });

  it('keeps records separately per track and survives a reload', () => {
    const r = loadRecords();
    submitResult(r, 'coastal', { lap: { time: 40, ghost: straightGhost(1, 40) }, race: 125 });
    submitResult(r, 'neon', { lap: { time: 55, ghost: straightGhost(1, 55) } });
    saveRecords(r);
    const back = loadRecords();
    expect(recordFor('coastal', back)).toMatchObject({ bestLap: 40, bestRace: 125 });
    expect(recordFor('neon', back)).toMatchObject({ bestLap: 55, bestRace: null });
    expect(recordFor('neon', back).ghost?.poses.length).toBeGreaterThan(0);
  });

  it('ignores corrupt or tampered storage', () => {
    localStorage.setItem(RECORDS_KEY, '{not json');
    expect(loadRecords()).toEqual({});
    expect(
      sanitizeRecords({
        coastal: { bestLap: -3, bestRace: 'fast', ghost: { poses: [1, 2, 3], lapTime: 9 } },
        neon: { bestLap: 50, ghost: { poses: [1, 2, 'x', 4], lapTime: 50 } },
        evil: { bestLap: 1 },
      }),
    ).toEqual({
      coastal: { bestLap: null, bestRace: null, ghost: null },
      neon: { bestLap: 50, bestRace: null, ghost: null },
    });
  });

  it('a stored lap ghost is small enough for localStorage', () => {
    const g = straightGhost(60);
    expect(JSON.stringify(g).length).toBeLessThan(100_000);
  });
});
