// @vitest-environment jsdom
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { AiDriver } from '../src/game/ai';
import { createKart, stepKart } from '../src/game/kart-physics';
import { SIM_DT } from '../src/game/loop';
import { createProgress, updateProgress } from '../src/game/race';
import { LANGS, MESSAGES } from '../src/i18n';
import { decodeEvent, encodeEvent } from '../src/net/protocol';
import { sanitize } from '../src/settings';
import { getTrack, TRACK_IDS } from '../src/tracks';
import { buildTrackView } from '../src/tracks/track-mesh';
import { buildTerrain, onBridge } from '../src/tracks/real-town/terrain';
import { LANDMARK_SITES, MAP, PLACES } from '../src/tracks/zywiec-real/data';
import { ZYWIEC } from '../src/tracks/zywiec-real/town';

const t = getTrack('zywiec-real');
const terrain = buildTerrain(t, ZYWIEC);
/** The road's centre at a place on the lap. */
const at = (place: keyof typeof PLACES) => t.pointAt(PLACES[place] * t.length, 0);
/** Distance from the road's centre line. */
const off = (x: number, z: number) => {
  const c = t.pointAt(t.project(x, 0, z).s, 0);
  return Math.hypot(x - c.x, z - c.z);
};

describe('true-scale Żywiec', () => {
  it('is the last track: one lap of about 5.3 km through the real town', () => {
    expect(TRACK_IDS[TRACK_IDS.length - 1]).toBe('zywiec-real');
    expect(t.def.laps).toBe(1);
    expect(t.length).toBeGreaterThan(5000);
    expect(t.length).toBeLessThan(5600);
  });

  it('passes its places in driving order, all the way round', () => {
    const order = Object.values(PLACES);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    for (const f of order) {
      expect(f).toBeGreaterThan(0);
      expect(f).toBeLessThan(1);
    }
  });

  it('keeps real distances: x east, z south, in metres from the Rynek', () => {
    const dist = (a: keyof typeof PLACES, b: keyof typeof PLACES) =>
      Math.hypot(at(a).x - at(b).x, at(a).z - at(b).z);
    // The Rynek is some 1.55 km from the Sporysz bridge and 1.2 km from the amphitheatre.
    expect(dist('rynekTo', 'bridgeFrom')).toBeGreaterThan(1400);
    expect(dist('rynekTo', 'bridgeFrom')).toBeLessThan(1700);
    expect(dist('rynekTo', 'amfiteatr')).toBeGreaterThan(1000);
    expect(dist('rynekTo', 'amfiteatr')).toBeLessThan(1300);
    // Sporysz lies to the south-east, the castle to the west of the Rynek.
    expect(at('sporyskaTo').x).toBeGreaterThan(600);
    expect(at('sporyskaTo').z).toBeGreaterThan(1300);
    expect(at('castleGarden').x).toBeLessThan(-150);
  });

  it('climbs Grojec: the high point of the lap, well above the river', () => {
    const y = Array.from(t.py);
    const top = y.indexOf(Math.max(...y));
    const f = t.sAt(top) / t.length;
    expect(f).toBeGreaterThan(PLACES.grojec);
    expect(f).toBeLessThan(PLACES.amfiteatr);
    expect(Math.max(...y) - Math.min(...y)).toBeGreaterThan(20);
  });

  it('crosses the Koszarawa twice, high above the water', () => {
    const rivers = MAP.water().filter((w) => w.kind === 'river');
    for (const b of Object.values(ZYWIEC.bridges)) {
      const p = t.pointAt(((b.from + b.to) / 2) * t.length, 0);
      let best = Infinity;
      let level = 0;
      for (const w of rivers)
        for (let i = 0; i < w.y.length; i++) {
          const d = Math.hypot(w.outline[i * 2] - p.x, w.outline[i * 2 + 1] - p.z);
          if (d < best) [best, level] = [d, w.y[i]];
        }
      expect(best).toBeLessThan(60);
      expect(p.y).toBeGreaterThan(level + 3);
      expect(terrain.heightAt(p.x, p.z)).toBeLessThan(p.y - 2.5);
    }
  });

  it('shows the Beskids where they stand', () => {
    const angle = MAP.horizonAngles();
    // Skrzyczne to the west, Żar to the north, Pilsko to the south, Babia Góra south-east.
    const [w, n, s, e] = ['skrzyczne', 'zar', 'pilsko', 'babia'].map(
      (k) => MAP.horizon.peaks[k][0],
    );
    expect(Math.cos(w)).toBeLessThan(-0.9);
    expect(Math.sin(n)).toBeLessThan(-0.9);
    expect(Math.sin(s)).toBeGreaterThan(0.8);
    expect(Math.cos(e)).toBeGreaterThan(0.8);
    expect(angle).toHaveLength(MAP.horizon.az * MAP.horizon.radii.length);
    // The highest summits stand 3–6° above the horizon.
    expect(Math.max(...angle)).toBeGreaterThan(0.05);
    expect(Math.max(...angle)).toBeLessThan(0.12);
  });

  it('has the same name in every language', () => {
    for (const { code } of LANGS)
      expect(MESSAGES[code]['track.zywiec-real']).toBe('Żywiec Opus 5.6');
  });

  it('settings and the protocol accept it', () => {
    expect(sanitize({ track: 'zywiec-real' }).track).toBe('zywiec-real');
    const settings = {
      track: 'zywiec-real',
      powerUps: true,
      difficulty: 'normal',
      laps: 1,
    } as const;
    const decoded = decodeEvent(
      JSON.parse(JSON.stringify(encodeEvent({ t: 'settings', settings }))),
    );
    expect(decoded).toEqual({ ok: true, msg: { t: 'settings', settings } });
  });
});

describe('true-scale Żywiec stays out of the way', () => {
  it('the ground never rises through the road or its shoulders', () => {
    for (let i = 0; i < t.n; i += 2)
      for (let d = -t.wallOffset; d <= t.wallOffset; d += 1.1) {
        const p = t.pointAt(t.sAt(i), d);
        const h = terrain.heightAt(p.x, p.z);
        if (h > t.py[i] + 0.05) expect.fail(`${h - t.py[i]} m over the road at sample ${i}`);
      }
  });

  it('the ground meets the road off the bridges (nothing floats)', () => {
    for (let i = 0; i < t.n; i += 5) {
      if (onBridge(t, ZYWIEC, i - 12) || onBridge(t, ZYWIEC, i + 12)) continue; // (nor their ends)
      const p = t.pointAt(t.sAt(i), 0);
      if (t.py[i] - terrain.heightAt(p.x, p.z) > 0.6) expect.fail(`a gap at sample ${i}`);
    }
  });

  it('buildings keep off the road, but for the castle gate', () => {
    const gates = MAP.buildings().filter((b) => b.gate);
    expect(gates.length).toBe(1);
    for (const b of MAP.buildings()) {
      if (b.gate || b.dist > 20) continue;
      for (let i = 0; i < b.ring.length; i += 2) {
        const d = off(b.ring[i], b.ring[i + 1]);
        if (d < t.wallOffset) expect.fail(`a wall ${d} m from the centre of the road`);
      }
    }
  });

  it('trees and landmarks keep off the road', () => {
    const { count, pos } = MAP.trees();
    expect(count).toBeGreaterThan(20_000);
    for (let i = 0; i < count; i += 3) {
      const d = off(pos[i * 2], pos[i * 2 + 1]);
      if (d < t.wallOffset + 1) expect.fail(`a tree ${d} m from the centre of the road`);
    }
    for (const [x, z] of Object.values(LANDMARK_SITES))
      expect(off(x, z)).toBeGreaterThan(t.wallOffset + 1);
  });

  it('builds its view, moves it, and disposes it', () => {
    const scene = new THREE.Scene();
    const view = buildTrackView(t, scene);
    const names = new Set<string>();
    view.group.traverse((o) => names.add(o.name));
    for (const n of ['ground', 'water', 'sky', 'horizon', 'train', 'signs'])
      expect(names).toContain(n);
    // Nothing built (houses, landmarks, lamps, signs, poles) stands on the road.
    // (4 m squares of the map near the road, each with a sample of the lap in it.)
    const v = new THREE.Vector3();
    const square = (x: number, z: number) => `${Math.floor(x / 4)},${Math.floor(z / 4)}`;
    const road = new Map<string, number>();
    for (let i = 0; i < t.n; i += 2)
      for (let x = -8; x <= 8; x += 4)
        for (let z = -8; z <= 8; z += 4) road.set(square(t.px[i] + x, t.pz[i] + z), i);
    const tree = new THREE.Matrix4();
    view.group.traverse((o) => {
      if (!o.name.startsWith('trees ')) return;
      const im = o as THREE.InstancedMesh;
      for (let i = 0; i < im.count; i++) {
        im.getMatrixAt(i, tree);
        const { x, z } = v.setFromMatrixPosition(tree);
        const near = road.get(square(x, z));
        if (near !== undefined && Math.abs(t.project(x, v.y, z, near).d) < t.wallOffset + 1)
          expect.fail(`a tree on the road at (${x}, ${z})`);
      }
    });
    view.group.traverse((o) => {
      if (!/^(town|signs)/.test(o.name)) return;
      const pos = (o as THREE.Mesh).geometry.getAttribute('position');
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i);
        const near = road.get(square(v.x, v.z));
        if (near === undefined) continue;
        const pr = t.project(v.x, v.y, v.z, near);
        const up = v.y - t.groundHeight(pr);
        if (Math.abs(pr.d) < t.wallOffset - 0.5 && up > 0.15 && up < 3)
          expect.fail(`${o.name}: something ${up} m over the road at ${pr.s} m, ${pr.d} m`);
      }
    });
    const train = view.group.getObjectByName('train') as THREE.InstancedMesh;
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    // The train runs, and never comes near the race road.
    const seen = new Set<string>();
    for (let time = 0; time < 160; time += 5) {
      view.update(time);
      for (let k = 0; k < train.count; k++) {
        train.getMatrixAt(k, m);
        p.setFromMatrixPosition(m);
        if (off(p.x, p.z) < t.wallOffset + 12) expect.fail(`the train on the road at ${time} s`);
      }
      seen.add(p.x.toFixed(0));
    }
    expect(seen.size).toBeGreaterThan(10);
    view.dispose();
    expect(scene.children).not.toContain(view.group);
  }, 30_000);
});

describe('true-scale Żywiec racing', () => {
  for (const difficulty of ['easy', 'normal', 'hard'] as const)
    it(`a ${difficulty} bot laps it in 3½–5 min without getting stuck`, () => {
      const start = t.gridSlot(1);
      const k = createKart(t, start.x, start.z, start.yaw, start.y);
      const ai = new AiDriver(t, difficulty, 7);
      const progress = createProgress();
      let time = 0;
      while (progress.lap < 2 && time < 400) {
        stepKart(k, ai.drive(k, SIM_DT, { karts: [k] }), t, SIM_DT);
        updateProgress(progress, t, k.s, time);
        time += SIM_DT;
        const pr = t.project(k.x, k.y, k.z, k.hint);
        if (Math.abs(pr.d) > t.wallOffset) expect.fail(`off the road at ${pr.s} m`);
      }
      expect(progress.lap).toBe(2);
      expect(progress.lapTimes[0]).toBeGreaterThan(210);
      expect(progress.lapTimes[0]).toBeLessThan(300);
    });
});
