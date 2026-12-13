// @vitest-environment jsdom
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { AiDriver } from '../src/game/ai';
import { ItemSystem } from '../src/game/items';
import { bumpKart, createKart, stepKart, type KartState } from '../src/game/kart-physics';
import { SIM_DT } from '../src/game/loop';
import { createProgress, updateProgress } from '../src/game/race';
import { getTrack } from '../src/tracks';
import { buildTrackView } from '../src/tracks/track-mesh';

const t = getTrack('neon');

/** The two passes through the figure-8 crossing: bridge (high) and underpass (low). */
function crossing() {
  let best = { i: 0, j: 0, dist: Infinity };
  for (let i = 0; i < t.n; i++) {
    if (t.py[i] < 6) continue;
    for (let j = 0; j < t.n; j++) {
      if (t.py[j] > 1) continue;
      const dist = Math.hypot(t.px[i] - t.px[j], t.pz[i] - t.pz[j]);
      if (dist < best.dist) best = { i, j, dist };
    }
  }
  return { bridge: best.i, under: best.j, dist: best.dist };
}

describe('Neon City figure-8', () => {
  const c = crossing();

  it('crosses itself with a bridge well above the underpass', () => {
    expect(c.dist).toBeLessThan(2);
    expect(t.py[c.bridge] - t.py[c.under]).toBeGreaterThanOrEqual(6.5);
    expect(t.hasBridge).toBe(true);
    expect(getTrack('coastal').hasBridge).toBe(false);
  });

  it('project() picks the level from the height, with or without a hint', () => {
    const x = t.px[c.under];
    const z = t.pz[c.under];
    for (const hint of [-1, c.under, c.bridge]) {
      // A hint on the other level must not win against the actual height.
      const low = t.project(x, 0.3, z, hint === c.bridge ? -1 : hint);
      const high = t.project(x, t.py[c.bridge] + 0.3, z, hint === c.under ? -1 : hint);
      expect(low.centerY).toBeLessThan(1);
      expect(high.centerY).toBeGreaterThan(6);
    }
  });

  it('karts placed on either level stay on it', () => {
    for (const idx of [c.bridge, c.under]) {
      const p = t.pointAt(t.sAt(idx) - 40, 0);
      const k = createKart(t, p.x, p.z, p.yaw, p.y);
      const ai = new AiDriver(t, 'hard', 3);
      let prevY = k.y;
      for (let i = 0; i < 6 / SIM_DT; i++) {
        stepKart(k, ai.drive(k, SIM_DT, { karts: [k] }), t, SIM_DT);
        expect(Math.abs(k.y - prevY)).toBeLessThan(0.5);
        prevY = k.y;
        const pr = t.project(k.x, k.y, k.z, k.hint);
        expect(Math.abs(k.y - t.groundHeight(pr))).toBeLessThan(1.5);
      }
      // Passed the crossing on the same level it started.
      expect(t.deltaS(k.s, t.sAt(idx))).toBeGreaterThan(20);
    }
  });

  it('karts on different levels do not bump', () => {
    const p = t.pointAt(t.sAt(c.under), 0);
    const low = createKart(t, p.x, p.z, p.yaw, p.y);
    const high = createKart(t, p.x + 0.3, p.z, p.yaw, t.py[c.bridge]);
    expect(high.y).toBeGreaterThan(6);
    expect(bumpKart(low, high.x, high.z, 0, 0, high.y)).toBe(false);
    expect(bumpKart(low, high.x, high.z, 0, 0, low.y)).toBe(true);
  });

  it('a puck on the bridge does not hit a kart in the underpass', () => {
    const sys = new ItemSystem(t, true);
    const pb = t.pointAt(t.sAt(c.bridge) - 15, 0);
    const pu = t.pointAt(t.sAt(c.under), 0);
    const thrower = createKart(t, pb.x, pb.z, pb.yaw, pb.y);
    const below = createKart(t, pu.x, pu.z, pu.yaw, pu.y);
    sys.held.set('a', { kind: 'puck', readyAt: 0 });
    const racers = [
      { id: 'a', kart: thrower, distance: 0, use: true, finished: false },
      { id: 'b', kart: below, distance: -1, use: false, finished: false },
    ];
    for (let i = 0; i < 2 / SIM_DT; i++) {
      sys.step(SIM_DT, i * SIM_DT, racers);
      racers[0].use = false;
    }
    expect(below.spin).toBe(0);
  });

  it('bots on every difficulty complete laps cleanly', () => {
    for (const diff of ['easy', 'normal', 'hard'] as const) {
      const grid = [0, 1].map((i) => t.gridSlot(i));
      const karts: KartState[] = grid.map((p) => createKart(t, p.x, p.z, p.yaw, p.y));
      const ais = karts.map((_, i) => new AiDriver(t, diff, i * 31 + 5));
      const prog = karts.map(() => createProgress());
      let walls = 0;
      for (let step = 0; step < 110 / SIM_DT && !prog.every((p) => p.lap >= 3); step++) {
        karts.forEach((k, i) => {
          const evs = stepKart(k, ais[i].drive(k, SIM_DT, { karts }), t, SIM_DT);
          walls += evs.filter((e) => e.type === 'wall').length;
          updateProgress(prog[i], t, k.s, step * SIM_DT, 3);
        });
      }
      for (const p of prog) {
        expect(p.lap, diff).toBeGreaterThanOrEqual(3); // two full laps done
        for (const lt of p.lapTimes) expect(lt, diff).toBeLessThan(55);
      }
      expect(walls, diff).toBe(0);
    }
  });
});

describe('Neon City scenery', () => {
  const scene = new THREE.Scene();
  const view = buildTrackView(t, scene);
  scene.updateMatrixWorld(true);
  const c = crossing();
  const ray = new THREE.Raycaster();
  const meshes = view.group.children.filter((o) => (o as THREE.Mesh).isMesh);

  it('leaves the underpass open below the bridge', () => {
    // Drive a ray along the underpass at kart-and-camera height through the crossing.
    const a = t.pointAt(t.sAt(c.under) - 30, 0);
    const b = t.pointAt(t.sAt(c.under) + 30, 0);
    for (const h of [0.8, 2.5, 4]) {
      const from = new THREE.Vector3(a.x, a.y + h, a.z);
      const dir = new THREE.Vector3(b.x - a.x, b.y - a.y, b.z - a.z);
      const len = dir.length();
      ray.set(from, dir.normalize());
      ray.far = len;
      expect(ray.intersectObjects(meshes, false), `height ${h}`).toEqual([]);
    }
  });

  it('has a deck under the bridge road', () => {
    const p = t.pointAt(t.sAt(c.bridge), 0);
    ray.set(new THREE.Vector3(p.x, 30, p.z), new THREE.Vector3(0, -1, 0));
    ray.far = 40;
    const ys = ray.intersectObjects(meshes, false).map((h) => h.point.y);
    expect(ys[0]).toBeCloseTo(p.y, 0); // bridge road surface
    expect(ys.some((y) => y < 1)).toBe(true); // underpass road below
    expect(ys.some((y) => y > 2 && y < p.y - 1)).toBe(true); // deck underside
    view.dispose();
  });
});
