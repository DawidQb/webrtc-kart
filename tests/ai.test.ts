import { describe, expect, it } from 'vitest';
import { AI_SKILL, AiDriver, racingLineFor, respawn } from '../src/game/ai';
import {
  bumpKart,
  createKart,
  KART,
  speedOf,
  stepKart,
  type KartState,
} from '../src/game/kart-physics';
import { SIM_DT } from '../src/game/loop';
import { getTrack } from '../src/tracks';
import type { Difficulty } from '../src/settings';

const track = getTrack('coastal');
const line = racingLineFor(track);

function kartAt(s: number, d = 0): KartState {
  const p = track.pointAt(s, d);
  return createKart(track, p.x, p.z, p.yaw);
}

/** Run one bot alone; returns lap times and mini-turbo tiers used. */
function soloLaps(difficulty: Difficulty, laps = 2, seed = 3) {
  const k = kartAt(-8);
  const ai = new AiDriver(track, difficulty, seed);
  const times: number[] = [];
  const tiers: number[] = [];
  let travelled = 0;
  let prev = k.s;
  let t = 0;
  let lapStart = 0;
  let walls = 0;
  while (times.length < laps && t < 200) {
    for (const e of stepKart(k, ai.drive(k, SIM_DT), track, SIM_DT)) {
      if (e.type === 'mini-turbo') tiers.push(e.tier);
      if (e.type === 'wall' && e.impact > 3) walls++;
    }
    travelled += track.deltaS(k.s, prev);
    prev = k.s;
    t += SIM_DT;
    if (travelled >= track.length * (times.length + 1)) {
      times.push(t - lapStart);
      lapStart = t;
    }
  }
  return { times, tiers, walls };
}

describe('racing line', () => {
  it('stays on the road', () => {
    for (let i = 0; i < track.n; i++) {
      expect(Math.abs(line.offset[i])).toBeLessThanOrEqual(track.halfWidth - 1.5);
    }
  });

  it('moves to the inside of tight corners', () => {
    let checked = 0;
    for (let i = 0; i < track.n; i++) {
      if (Math.abs(line.curvature[i]) > 1 / 40) {
        expect(Math.sign(line.offset[i])).toBe(Math.sign(line.curvature[i]));
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(20);
  });

  it('is smooth (no sudden lateral jumps)', () => {
    for (let i = 0; i < track.n; i++) {
      const j = (i + 1) % track.n;
      expect(Math.abs(line.offset[j] - line.offset[i])).toBeLessThan(0.4);
    }
  });

  it('plans slower speeds in corners and leaves room to brake', () => {
    const v = line.speedProfile(16, KART.maxSpeed);
    const ds = track.length / track.n;
    let cornerMin = Infinity;
    for (let i = 0; i < track.n; i++) {
      if (Math.abs(line.curvature[i]) > 1 / 25) cornerMin = Math.min(cornerMin, v[i]);
      const next = v[(i + 1) % track.n];
      // Never asks for more deceleration than the brakes can give.
      expect(v[i] * v[i] - next * next).toBeLessThanOrEqual(2 * 22 * ds + 1e-6);
    }
    expect(cornerMin).toBeLessThan(KART.maxSpeed * 0.9);
    expect(Math.max(...v)).toBeCloseTo(KART.maxSpeed);
  });
});

describe('difficulty', () => {
  const easy = soloLaps('easy');
  const normal = soloLaps('normal');
  const hard = soloLaps('hard');
  const best = (r: { times: number[] }) => Math.min(...r.times);

  it('every difficulty completes laps without hitting walls', () => {
    for (const r of [easy, normal, hard]) {
      expect(r.times).toHaveLength(2);
      expect(r.walls).toBe(0);
    }
  });

  it('harder bots are clearly faster', () => {
    expect(best(normal)).toBeLessThan(best(easy) * 0.95);
    expect(best(hard)).toBeLessThan(best(normal) * 0.97);
  });

  it('lap times fit the 35–60 s design range', () => {
    for (const r of [easy, normal, hard]) {
      expect(best(r)).toBeGreaterThan(35);
      expect(best(r)).toBeLessThan(60);
    }
  });

  it('easy never drifts, normal uses blue mini-turbos, hard reaches orange', () => {
    expect(AI_SKILL.easy.driftTier).toBe(0);
    expect(easy.tiers).toEqual([]);
    expect(normal.tiers.length).toBeGreaterThan(0);
    expect(normal.tiers.every((t) => t === 1)).toBe(true);
    expect(hard.tiers).toContain(2);
  });
});

describe('racing in a pack', () => {
  it('4 bots with bumping all finish 3 laps and never stay stuck', () => {
    const ks = [0, 1, 2, 3].map((i) => {
      const p = track.gridSlot(i);
      return createKart(track, p.x, p.z, p.yaw);
    });
    const ais = ks.map((_, i) => new AiDriver(track, 'normal', i * 7919 + 17));
    const travelled = ks.map(() => 0);
    const prev = ks.map((k) => k.s);
    const stuck = ks.map(() => 0);
    let t = 0;
    while (travelled.some((d) => d < 3 * track.length + 20) && t < 240) {
      ks.forEach((k, i) => stepKart(k, ais[i].drive(k, SIM_DT, { karts: ks }), track, SIM_DT));
      const snap = ks.map((k) => ({ ...k }));
      ks.forEach((k, i) => snap.forEach((o, j) => i !== j && bumpKart(k, o.x, o.z, o.vx, o.vz)));
      ks.forEach((k, i) => {
        travelled[i] += track.deltaS(k.s, prev[i]);
        prev[i] = k.s;
        stuck[i] = speedOf(k) < 2 ? stuck[i] + SIM_DT : 0;
        expect(stuck[i]).toBeLessThan(3);
      });
      t += SIM_DT;
    }
    expect(Math.min(...travelled)).toBeGreaterThanOrEqual(3 * track.length + 20);
  });

  it('steers around a stopped kart instead of ramming it', () => {
    const blocker = kartAt(120, 0);
    const k = kartAt(70, 0);
    k.vx = Math.sin(k.yaw) * 18;
    k.vz = Math.cos(k.yaw) * 18;
    const ai = new AiDriver(track, 'normal', 5);
    let minDist = Infinity;
    for (let i = 0; i < 5 / SIM_DT; i++) {
      stepKart(k, ai.drive(k, SIM_DT, { karts: [k, blocker] }), track, SIM_DT);
      minDist = Math.min(minDist, Math.hypot(k.x - blocker.x, k.z - blocker.z));
    }
    expect(track.deltaS(k.s, blocker.s)).toBeGreaterThan(10);
    expect(minDist).toBeGreaterThan(KART.radius * 2);
  });
});

describe('recovery', () => {
  it('backs off a wall it is stuck against and gets going again', () => {
    const k = kartAt(100, track.wallOffset - KART.radius);
    k.yaw += Math.PI / 2; // nose into the left barrier
    const ai = new AiDriver(track, 'normal', 9);
    const s0 = k.s;
    for (let i = 0; i < 10 / SIM_DT; i++) stepKart(k, ai.drive(k, SIM_DT), track, SIM_DT);
    expect(track.deltaS(k.s, s0)).toBeGreaterThan(40);
  });

  it('respawn puts the kart on the centre line facing forward, at rest', () => {
    const k = kartAt(300, 5);
    k.vx = 10;
    k.yaw += 2;
    respawn(k, track);
    expect(Math.abs(k.d)).toBeLessThan(0.1);
    expect(speedOf(k)).toBe(0);
    expect(Math.abs(track.deltaS(k.s, 300))).toBeLessThan(1);
    expect(k.yaw).toBeCloseTo(track.pointAt(300).yaw, 1);
  });
});

describe('determinism', () => {
  it('same seed, same driving', () => {
    const a = soloLaps('normal', 1, 42);
    const b = soloLaps('normal', 1, 42);
    expect(a.times).toEqual(b.times);
  });
});
