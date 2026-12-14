// @vitest-environment jsdom
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { AiDriver } from '../src/game/ai';
import { createKart, stepKart } from '../src/game/kart-physics';
import { SIM_DT } from '../src/game/loop';
import { createProgress, updateProgress } from '../src/game/race';
import { recordFor, sanitizeRecords, saveRecords } from '../src/game/time-trial';
import { decodeEvent, encodeEvent } from '../src/net/protocol';
import { sanitize } from '../src/settings';
import { getTrack, TRACK_IDS } from '../src/tracks';
import { buildTrackView } from '../src/tracks/track-mesh';
import { DAM_Y, LAKE_Y, ZYWIEC_DAM } from '../src/tracks/zywiec';
import { buildTerrain, lakeE, TERRAIN } from '../src/tracks/zywiec-terrain';

const t = getTrack('zywiec');
const terrain = buildTerrain(t);
const damS = [ZYWIEC_DAM.from * t.length, ZYWIEC_DAM.to * t.length] as const;
const onDam = (i: number) => terrain.isDam(i);

describe('Żywiec track', () => {
  it('is the third track, a closed lap of about 1.2 km', () => {
    expect(TRACK_IDS.slice(0, 3)).toEqual(['coastal', 'neon', 'zywiec']);
    expect(t.length).toBeGreaterThan(1100);
    expect(t.length).toBeLessThan(1300);
    expect(t.hasBridge).toBe(false);
    // The start is on the cobbled Rynek.
    expect(t.def.paved!.some(([a, b]) => a <= 0 && b > 0.05)).toBe(true);
  });

  it('crosses the dam on a long, level, straight crest: the high point of the lap', () => {
    const dam = Array.from({ length: t.n }, (_, i) => i).filter(onDam);
    expect(damS[1] - damS[0]).toBeGreaterThan(125);
    // Straight: within 0.5 m of the line between its ends.
    const [a, b] = [dam[0], dam.at(-1)!];
    const len = Math.hypot(t.px[b] - t.px[a], t.pz[b] - t.pz[a]);
    for (const i of dam) {
      expect(t.py[i]).toBeCloseTo(DAM_Y, 1);
      const off =
        ((t.px[b] - t.px[a]) * (t.pz[i] - t.pz[a]) - (t.pz[b] - t.pz[a]) * (t.px[i] - t.px[a])) /
        len;
      expect(Math.abs(off)).toBeLessThan(0.5);
    }
    expect(Math.max(...t.py)).toBeCloseTo(DAM_Y, 1);
    // A boost pad leads onto it.
    expect(
      t.def.boostPads.some((b) => b.at < ZYWIEC_DAM.from && b.at > ZYWIEC_DAM.from - 0.04),
    ).toBe(true);
  });

  it('progress and height queries on the dam', () => {
    const mid = (damS[0] + damS[1]) / 2;
    for (const d of [-t.wallOffset + 0.5, -3, 0, 3, t.wallOffset - 0.5]) {
      const p = t.pointAt(mid, d);
      const pr = t.project(p.x, DAM_Y + 0.3, p.z);
      expect(pr.s).toBeCloseTo(mid, 0);
      expect(pr.d).toBeCloseTo(d, 1);
      expect(t.groundHeight(pr)).toBeCloseTo(DAM_Y, 1);
    }
    // Checkpoints run on across the dam (no gap in progress).
    const cps = new Set<number>();
    for (let s = damS[0]; s <= damS[1]; s += 5) cps.add(t.checkpointAt(s));
    expect(cps.size).toBeGreaterThanOrEqual(2);
  });

  it('has 2 boost pads, 2 item rows (Rynek and lakeshore) and a start grid for 4', () => {
    expect(t.def.boostPads).toHaveLength(2);
    expect(t.def.itemRows.map((r) => r.at)).toEqual([0.06, 0.47]);
    expect(t.itemBoxes()).toHaveLength(8);
    const slots = [0, 1, 2, 3].map((i) => t.gridSlot(i));
    for (const s of slots) expect(Math.abs(t.project(s.x, s.y, s.z).d)).toBeLessThan(t.halfWidth);
  });
});

describe('Żywiec scenery stays out of the way', () => {
  it('the ground never rises through the road (or the shoulders)', () => {
    for (let i = 0; i < t.n; i++) {
      for (let d = -t.wallOffset; d <= t.wallOffset; d += 1) {
        const p = t.pointAt(t.sAt(i), d);
        expect(terrain.heightAt(p.x, p.z)).toBeLessThanOrEqual(t.py[i] + 0.05);
      }
    }
  });

  it('the lake never floods the road', () => {
    for (let i = 0; i < t.n; i++) {
      for (let d = -t.wallOffset - 3; d <= t.wallOffset + 3; d += 1) {
        const p = t.pointAt(t.sAt(i), d);
        if (lakeE(p.x, p.z) < 1.03) expect(t.py[i]).toBeGreaterThan(LAKE_Y + 1);
      }
    }
  });

  it('on the dam: open water on the lake side, a drop to the valley on the other', () => {
    for (let i = 0; i < t.n; i++) {
      // The dam, apart from its ends where it meets the hillsides.
      if (t.sAt(i) < damS[0] + 15 || t.sAt(i) > damS[1] - 15) continue;
      // Lake on the driver's left (heading west, the lake is to the south).
      const lake = t.pointAt(t.sAt(i), t.wallOffset + 3);
      expect(lakeE(lake.x, lake.z)).toBeLessThan(1);
      expect(terrain.heightAt(lake.x, lake.z)).toBeLessThan(LAKE_Y);
      const drop = t.pointAt(t.sAt(i), -t.wallOffset - 3);
      expect(lakeE(drop.x, drop.z)).toBeGreaterThan(1);
      // At least 10 m down to the valley floor.
      expect(terrain.heightAt(drop.x, drop.z)).toBeLessThan(DAM_Y - 10);
    }
  });

  it('builds its view (one terrain mesh, instanced trees) and disposes it', () => {
    const scene = new THREE.Scene();
    const view = buildTrackView(t, scene);
    let meshes = 0;
    view.group.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) meshes++;
    });
    // Draw calls in the same ballpark as the other tracks (Neon City has 174).
    expect(meshes).toBeLessThan(120);
    view.update(1);
    view.dispose();
    expect(scene.children).not.toContain(view.group);
  });

  it('the ground is a light mesh: fine round the track, coarse far away', () => {
    const { xs, zs } = terrain;
    const tris = 2 * (xs.length - 1) * (zs.length - 1);
    // A uniform 8 m grid would be 61k triangles; software renderers draw them all every frame.
    expect(tris).toBeLessThan(20_000);
    expect(xs[0]).toBe(TERRAIN.minX);
    expect(zs[zs.length - 1]).toBe(TERRAIN.minZ + TERRAIN.size);
    for (const lines of [xs, zs]) {
      for (let i = 1; i < lines.length; i++) {
        const cell = lines[i] - lines[i - 1];
        expect(cell).toBeGreaterThan(TERRAIN.step * 0.5);
        // (The edge cell may take up a remainder of up to half a cell.)
        expect(cell).toBeLessThanOrEqual(TERRAIN.maxStep * 1.5);
      }
    }
    // Everywhere the road shapes the ground (40 m round it), the cells are the fine ones.
    const cellAt = (lines: Float32Array, v: number) => {
      const i = lines.findIndex((l) => l > v);
      return lines[i] - lines[i - 1];
    };
    for (let i = 0; i < t.n; i += 5) {
      for (const d of [-40, 0, 40]) {
        expect(cellAt(xs, t.px[i] + d)).toBeCloseTo(TERRAIN.step, 3);
        expect(cellAt(zs, t.pz[i] + d)).toBeCloseTo(TERRAIN.step, 3);
      }
    }
  });

  it('heightAt is the height of the drawn ground, near and far', () => {
    const scene = new THREE.Scene();
    const view = buildTrackView(t, scene);
    let ground: THREE.Mesh | null = null;
    view.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && m.geometry.index && m.geometry.index.count / 3 > 5000) ground ??= m;
    });
    expect(ground).not.toBeNull();
    view.group.updateMatrixWorld(true);
    const ray = new THREE.Raycaster();
    const down = new THREE.Vector3(0, -1, 0);
    let rnd = 7;
    const next = () => (rnd = (rnd * 16807) % 2147483647) / 2147483647;
    for (let k = 0; k < 300; k++) {
      const x = TERRAIN.minX + 1 + next() * (TERRAIN.size - 2);
      const z = TERRAIN.minZ + 1 + next() * (TERRAIN.size - 2);
      ray.set(new THREE.Vector3(x, 500, z), down);
      const hit = ray.intersectObject(ground!)[0];
      expect(hit, `${x}, ${z}`).toBeDefined();
      expect(terrain.heightAt(x, z)).toBeCloseTo(hit.point.y, 2);
    }
    view.dispose();
  });
});

describe('Żywiec racing', () => {
  for (const difficulty of ['easy', 'normal', 'hard'] as const) {
    it(`a ${difficulty} bot laps it in 45–65 s without leaving the road or falling off the dam`, () => {
      const start = t.gridSlot(1);
      const k = createKart(t, start.x, start.z, start.yaw, start.y);
      const ai = new AiDriver(t, difficulty, 7);
      const progress = createProgress();
      let time = 0;
      let damTime = 0;
      while (progress.lap < 3 && time < 200) {
        stepKart(k, ai.drive(k, SIM_DT, { karts: [k] }), t, SIM_DT);
        updateProgress(progress, t, k.s, time);
        time += SIM_DT;
        const pr = t.project(k.x, k.y, k.z, k.hint);
        expect(Math.abs(pr.d)).toBeLessThanOrEqual(t.wallOffset);
        expect(Math.abs(k.y - t.groundHeight(pr))).toBeLessThan(1);
        if (onDam(pr.index)) {
          damTime += SIM_DT;
          expect(k.y).toBeGreaterThan(DAM_Y - 0.5);
        }
      }
      expect(progress.lap).toBe(3);
      const lap = progress.lapTimes[1]; // a flying lap
      expect(lap).toBeGreaterThan(45);
      expect(lap).toBeLessThan(65);
      expect(damTime).toBeGreaterThan(5);
    });
  }
});

describe('Żywiec in settings, records and the protocol', () => {
  it('settings: Żywiec is kept, an old value still loads, junk falls back', () => {
    expect(sanitize({ track: 'zywiec' }).track).toBe('zywiec');
    expect(sanitize({ track: 'neon' }).track).toBe('neon');
    expect(sanitize({ track: 'Żywiec' }).track).toBe('coastal');
  });

  it('time trial keeps separate records and ghost for Żywiec', () => {
    const rec = { bestLap: 50.5, bestRace: 160, ghost: { poses: [0, 0, 0, 0], lapTime: 50.5 } };
    const records = sanitizeRecords({ zywiec: rec, coastal: { bestLap: 40 } });
    expect(records.zywiec).toEqual(rec);
    saveRecords(records);
    expect(recordFor('zywiec').bestLap).toBe(50.5);
    expect(recordFor('neon').bestLap).toBeNull();
  });

  it('the protocol accepts Żywiec as the race track', () => {
    const settings = { track: 'zywiec', powerUps: true, difficulty: 'normal', laps: 3 } as const;
    const decoded = decodeEvent(
      JSON.parse(JSON.stringify(encodeEvent({ t: 'settings', settings }))),
    );
    expect(decoded).toEqual({ ok: true, msg: { t: 'settings', settings } });
  });
});
