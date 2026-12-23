// @vitest-environment jsdom
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { AiDriver } from '../src/game/ai';
import { createKart, stepKart } from '../src/game/kart-physics';
import { SIM_DT } from '../src/game/loop';
import { createProgress, updateProgress } from '../src/game/race';
import { recordFor, sanitizeRecords, saveRecords } from '../src/game/time-trial';
import { LANGS, MESSAGES } from '../src/i18n';
import { decodeEvent, encodeEvent } from '../src/net/protocol';
import { sanitize } from '../src/settings';
import { getTrack, TRACK_IDS } from '../src/tracks';
import { KIELCE, QUARRY, SILNICA } from '../src/tracks/kielce';
import { buildTerrain, onBridge, POND, quarryE, SKALKA } from '../src/tracks/kielce-terrain';
import { buildTrackView } from '../src/tracks/track-mesh';

const t = getTrack('kielce');
const terrain = buildTerrain(t);
const all = Array.from({ length: t.n }, (_, i) => i);
const frac = (i: number) => t.sAt(i) / t.length;
const within = (i: number, r: { from: number; to: number }) => frac(i) >= r.from && frac(i) <= r.to;
const bridge = all.filter((i) => onBridge(t, i));
const quarry = all.filter((i) => quarryE(t.px[i], t.pz[i]) < 0.9);

describe('Kielce track', () => {
  it('is the fourth track: a 1.5–1.75 km lap, longer than the first three', () => {
    expect(TRACK_IDS.slice(0, 4)).toEqual(['coastal', 'neon', 'zywiec', 'kielce']);
    expect(t.length).toBeGreaterThan(1450);
    expect(t.length).toBeLessThan(1750);
    for (const id of ['coastal', 'neon', 'zywiec'] as const)
      expect(t.length).toBeGreaterThan(getTrack(id).length);
    expect(t.hasBridge).toBe(false);
    // City streets: narrower than the other tracks.
    expect(t.halfWidth).toBeLessThan(getTrack('neon').halfWidth);
  });

  it('runs Castle Hill → Rynek → Sienkiewicza → Kadzielnia → back up to Castle Hill', () => {
    // Castle Hill is the high point, and the start is on it.
    const top = Math.max(...t.py);
    expect(t.py[0]).toBeGreaterThan(top - 1);
    // In lap order.
    const { rynek, sienkiewicza, bridge: b, quarry: q } = KIELCE;
    expect(rynek.from).toBeLessThan(sienkiewicza.from);
    expect(sienkiewicza.from).toBeLessThan(b.from);
    expect(b.to).toBeLessThan(sienkiewicza.to);
    expect(sienkiewicza.to).toBeLessThan(q.from);
    // Sienkiewicza is the longest section: a quarter of the lap, and mostly straight.
    expect((sienkiewicza.to - sienkiewicza.from) * t.length).toBeGreaterThan(380);
    for (const i of all.filter((i) => within(i, sienkiewicza)))
      expect(t.curvatureRadius(i, 6)).toBeGreaterThan(40);
    // The Rynek and Sienkiewicza are paved; nowhere else is.
    const paved = t.def.paved!;
    expect(paved).toHaveLength(1);
    expect(paved[0][0]).toBeLessThanOrEqual(rynek.from);
    expect(paved[0][1]).toBeGreaterThanOrEqual(sienkiewicza.to);
    // The sections the constants name are where the geometry says.
    for (const i of bridge) expect(within(i, KIELCE.bridge)).toBe(true);
    for (const i of quarry) expect(within(i, KIELCE.quarry)).toBe(true);
  });

  it('dips over the Silnica bridge: down to the bridge and up again', () => {
    expect(bridge.length).toBeGreaterThan(10);
    const low = Math.min(...bridge.map((i) => t.py[i]));
    const before = all.filter(
      (i) => frac(i) > KIELCE.bridge.from - 0.04 && frac(i) < KIELCE.bridge.from - 0.03,
    );
    const after = all.filter(
      (i) => frac(i) > KIELCE.bridge.to + 0.03 && frac(i) < KIELCE.bridge.to + 0.04,
    );
    for (const i of [...before, ...after]) expect(t.py[i]).toBeGreaterThan(low + 1);
    // The river runs under the road, well below it.
    for (const i of bridge) {
      expect(t.py[i]).toBeGreaterThan(SILNICA.y + 2);
      expect(terrain.heightAt(SILNICA.x, t.pz[i])).toBeLessThan(SILNICA.y);
    }
  });

  it('descends into the quarry: its floor is the low point, with walls rising round it', () => {
    expect(quarry.length).toBeGreaterThan(100);
    const low = Math.min(...t.py);
    expect(Math.min(...quarry.map((i) => t.py[i]))).toBeCloseTo(low, 5);
    expect(low).toBeLessThan(QUARRY.rimY - 10);
    // Beside the road on the quarry floor, the rim stands high above it.
    const floor = quarry.filter((i) => t.py[i] < QUARRY.floorY + 2);
    expect(floor.length).toBeGreaterThan(60);
    for (const i of floor.filter((_, k) => k % 10 === 0)) {
      let rim = -Infinity;
      for (let a = 0; a < Math.PI * 2; a += Math.PI / 8) {
        const x = t.px[i] + Math.cos(a) * 160;
        const z = t.pz[i] + Math.sin(a) * 160;
        if (quarryE(x, z) > 1.05) rim = Math.max(rim, terrain.heightAt(x, z));
      }
      expect(rim).toBeGreaterThan(t.py[i] + 8);
    }
    // The pond and Skałka Geologów are on the floor, clear of the road.
    for (const i of all) {
      expect(Math.hypot(t.px[i] - POND.cx, t.pz[i] - POND.cz)).toBeGreaterThan(
        POND.r + t.wallOffset + 3,
      );
      expect(Math.hypot(t.px[i] - SKALKA.cx, t.pz[i] - SKALKA.cz)).toBeGreaterThan(
        SKALKA.r + t.wallOffset + 3,
      );
    }
    expect(quarryE(POND.cx, POND.cz)).toBeLessThan(0.9);
    expect(terrain.heightAt(SKALKA.cx, SKALKA.cz)).toBeGreaterThan(QUARRY.rimY);
  });

  it('progress and height queries on the bridge dip and in the quarry', () => {
    const mid = (r: number[]) => t.sAt(r[Math.floor(r.length / 2)]);
    for (const s of [mid(bridge), mid(quarry)]) {
      const y = t.pointAt(s, 0).y;
      for (const d of [-t.wallOffset + 0.5, -3, 0, 3, t.wallOffset - 0.5]) {
        const p = t.pointAt(s, d);
        const pr = t.project(p.x, y + 0.3, p.z);
        expect(pr.s).toBeCloseTo(s, 0);
        expect(pr.d).toBeCloseTo(d, 1);
        expect(t.groundHeight(pr)).toBeCloseTo(y, 1);
      }
    }
  });

  it('has 2 boost pads (one on Sienkiewicza), 2 item rows (Rynek, Kadzielnia) and a grid', () => {
    const pads = t.def.boostPads.map((b) => b.at);
    expect(pads).toHaveLength(2);
    expect(pads.some((a) => a > KIELCE.sienkiewicza.from && a < KIELCE.sienkiewicza.to)).toBe(true);
    const rows = t.def.itemRows.map((r) => r.at);
    expect(rows[0]).toBeGreaterThan(KIELCE.rynek.from);
    expect(rows[0]).toBeLessThan(KIELCE.rynek.to);
    expect(rows[1]).toBeGreaterThan(KIELCE.quarry.from);
    expect(rows[1]).toBeLessThan(KIELCE.quarry.to);
    expect(t.itemBoxes()).toHaveLength(8);
    // The grid stands on the Castle Hill straight.
    for (const k of [0, 1, 2, 3]) {
      const g = t.gridSlot(k);
      const pr = t.project(g.x, g.y, g.z);
      expect(Math.abs(pr.d)).toBeLessThan(t.halfWidth);
      expect(t.curvatureRadius(pr.index, 6)).toBeGreaterThan(60);
    }
  });

  it('is called Kielce in every language', () => {
    expect(LANGS).toHaveLength(5);
    for (const { code } of LANGS) expect(MESSAGES[code]['track.kielce']).toBe('Kielce');
  });
});

describe('Kielce scenery stays out of the way', () => {
  it('the ground never rises through the road (or the shoulders)', () => {
    for (let i = 0; i < t.n; i++) {
      for (let d = -t.wallOffset; d <= t.wallOffset; d += 1) {
        const p = t.pointAt(t.sAt(i), d);
        expect(terrain.heightAt(p.x, p.z)).toBeLessThanOrEqual(t.py[i] + 0.05);
      }
    }
  });

  it('builds its view (its own ground, instanced trees) and disposes it', () => {
    const scene = new THREE.Scene();
    const view = buildTrackView(t, scene);
    let meshes = 0;
    let ground: THREE.Mesh | null = null;
    view.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      meshes++;
      if (m.name === 'ground') ground = m;
    });
    expect(meshes).toBeLessThan(120);
    // A light ground mesh, as on Żywiec.
    expect(ground).not.toBeNull();
    expect(ground!.geometry.index!.count / 3).toBeLessThan(20_000);
    // The placeholder buildings and trees keep off the road.
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    let trees = 0;
    for (const name of ['trees', 'trees-far']) {
      const tree = view.group.getObjectByName(name) as THREE.InstancedMesh;
      // Only the trees near the road cast shadows.
      expect(tree.castShadow).toBe(name === 'trees');
      trees += tree.count;
      for (let k = 0; k < tree.count; k++) {
        tree.getMatrixAt(k, m);
        p.setFromMatrixPosition(m);
        const c = t.pointAt(t.project(p.x, p.y, p.z).s, 0);
        expect(Math.hypot(p.x - c.x, p.z - c.z)).toBeGreaterThan(t.wallOffset + 3);
      }
    }
    expect(trees).toBeGreaterThan(400);
    view.update(1);
    view.dispose();
    expect(scene.children).not.toContain(view.group);
  });
});

describe('Kielce racing', () => {
  for (const difficulty of ['easy', 'normal', 'hard'] as const) {
    it(`a ${difficulty} bot laps it in 60–80 s, through the quarry and over the bridge`, () => {
      const start = t.gridSlot(1);
      const k = createKart(t, start.x, start.z, start.yaw, start.y);
      const ai = new AiDriver(t, difficulty, 7);
      const progress = createProgress();
      let time = 0;
      let quarryTime = 0;
      let bridgeTime = 0;
      while (progress.lap < 3 && time < 280) {
        stepKart(k, ai.drive(k, SIM_DT, { karts: [k] }), t, SIM_DT);
        updateProgress(progress, t, k.s, time);
        time += SIM_DT;
        const pr = t.project(k.x, k.y, k.z, k.hint);
        expect(Math.abs(pr.d)).toBeLessThanOrEqual(t.wallOffset);
        expect(Math.abs(k.y - t.groundHeight(pr))).toBeLessThan(1);
        if (quarryE(k.x, k.z) < 0.9) quarryTime += SIM_DT;
        if (onBridge(t, pr.index)) bridgeTime += SIM_DT;
      }
      expect(progress.lap).toBe(3);
      const lap = progress.lapTimes[1]; // a flying lap
      expect(lap).toBeGreaterThan(60);
      expect(lap).toBeLessThan(80);
      // Through the quarry (not stuck in it) and over the bridge, every lap.
      expect(quarryTime).toBeGreaterThan(2 * 5);
      expect(quarryTime).toBeLessThan(2 * 20);
      expect(bridgeTime).toBeGreaterThan(1);
    });
  }
});

describe('Kielce in settings, records and the protocol', () => {
  it('settings: Kielce is kept; junk falls back', () => {
    expect(sanitize({ track: 'kielce' }).track).toBe('kielce');
    expect(sanitize({ track: 'Kielce' }).track).toBe('coastal');
  });

  it('time trial keeps separate records and ghost for Kielce', () => {
    const rec = { bestLap: 66.2, bestRace: 205, ghost: { poses: [0, 0, 0, 0], lapTime: 66.2 } };
    const records = sanitizeRecords({ kielce: rec, zywiec: { bestLap: 50 } });
    expect(records.kielce).toEqual(rec);
    saveRecords(records);
    expect(recordFor('kielce').bestLap).toBe(66.2);
    expect(recordFor('zywiec').bestLap).toBe(50);
  });

  it('the protocol accepts Kielce as the race track', () => {
    const settings = { track: 'kielce', powerUps: false, difficulty: 'easy', laps: 3 } as const;
    const decoded = decodeEvent(
      JSON.parse(JSON.stringify(encodeEvent({ t: 'settings', settings }))),
    );
    expect(decoded).toEqual({ ok: true, msg: { t: 'settings', settings } });
  });
});
