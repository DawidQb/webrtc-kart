import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { AiDriver } from '../src/game/ai';
import { createKart, stepKart } from '../src/game/kart-physics';
import { SIM_DT } from '../src/game/loop';
import { createProgress, updateProgress } from '../src/game/race';
import { LANGS, MESSAGES } from '../src/i18n';
import type { MessageKey } from '../src/i18n';
import { decodeEvent, encodeEvent } from '../src/net/protocol';
import { sanitize } from '../src/settings';
import type { Track } from '../src/tracks';
import { freeGround } from '../src/tracks/real-town/place';
import { buildTerrain, onBridge } from '../src/tracks/real-town/terrain';
import type { Town } from '../src/tracks/real-town/spec';
import { buildTrackView } from '../src/tracks/track-mesh';

/** What every true-scale town must keep to: its road is free, and bots get round it. */
export function checkTown(
  name: string,
  t: Track,
  town: Town,
  o: {
    /** Its name in the menu, the same in every language. */
    title: string;
    /** Buildings with a passage for the race, and the fewest trees. */
    gates: number;
    trees: number;
    /** The bounds of a bot's lap time (s). */
    lap: [min: number, max: number];
  },
): void {
  const MAP = town.map;
  const id = t.def.id;
  const terrain = buildTerrain(t, town);
  /** Distance from the road's centre line. */
  const off = (x: number, z: number) => {
    const c = t.pointAt(t.project(x, 0, z).s, 0);
    return Math.hypot(x - c.x, z - c.z);
  };

  describe(`true-scale ${name} in the menu`, () => {
    it('has the same name in every language', () => {
      for (const { code } of LANGS)
        expect(MESSAGES[code][`track.${id}` as MessageKey]).toBe(o.title);
    });

    it('settings and the protocol accept it', () => {
      expect(sanitize({ track: id }).track).toBe(id);
      const settings = {
        track: id,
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

  describe(`true-scale ${name} stays out of the way`, () => {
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
        if (onBridge(t, town, i - 12) || onBridge(t, town, i + 12)) continue; // (nor their ends)
        const p = t.pointAt(t.sAt(i), 0);
        if (t.py[i] - terrain.heightAt(p.x, p.z) > 0.6) expect.fail(`a gap at sample ${i}`);
      }
    });

    it('buildings keep off the road, but for a gate over it', () => {
      expect(MAP.buildings().filter((b) => b.gate)).toHaveLength(o.gates);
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
      expect(count).toBeGreaterThan(o.trees);
      for (let i = 0; i < count; i += 3) {
        const d = off(pos[i * 2], pos[i * 2 + 1]);
        if (d < t.wallOffset + 1) expect.fail(`a tree ${d} m from the centre of the road`);
      }
      for (const [x, z] of Object.values(MAP.landmarks))
        expect(off(x, z)).toBeGreaterThan(t.wallOffset + 1);
    });

    it('builds its view, moves it, and disposes it', () => {
      const scene = new THREE.Scene();
      const view = buildTrackView(t, scene);
      const names = new Set<string>();
      view.group.traverse((o) => names.add(o.name));
      for (const n of ['ground', 'water', 'sky', 'horizon', 'signs']) expect(names).toContain(n);
      expect(names.has('train')).toBe(town.trains.length > 0);
      // Nothing built (houses, landmarks, lamps, signs, poles) stands on the road.
      // (4 m squares of the map near the road, each with a sample of the lap in it.)
      const v = new THREE.Vector3();
      const square = (x: number, z: number) => `${Math.floor(x / 4)},${Math.floor(z / 4)}`;
      const road = new Map<string, number>();
      for (let i = 0; i < t.n; i += 2)
        for (let x = -8; x <= 8; x += 4)
          for (let z = -8; z <= 8; z += 4) road.set(square(t.px[i] + x, t.pz[i] + z), i);
      const tree = new THREE.Matrix4();
      const free = freeGround(MAP);
      view.group.traverse((o) => {
        if (!o.name.startsWith('trees ')) return;
        const im = o as THREE.InstancedMesh;
        for (let i = 0; i < im.count; i++) {
          im.getMatrixAt(i, tree);
          const { x, z } = v.setFromMatrixPosition(tree);
          const near = road.get(square(x, z));
          if (near !== undefined && Math.abs(t.project(x, v.y, z, near).d) < t.wallOffset + 1)
            expect.fail(`a tree on the road at (${x}, ${z})`);
          if (near !== undefined && !free(x, z, 0))
            expect.fail(`a tree in a house at (${x}, ${z})`);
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
      if (town.trains.length) {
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
            if (off(p.x, p.z) < t.wallOffset + 12)
              expect.fail(`the train on the road at ${time} s`);
          }
          seen.add(p.x.toFixed(0));
        }
        expect(seen.size).toBeGreaterThan(10);
      } else view.update(5);
      view.dispose();
      expect(scene.children).not.toContain(view.group);
      // (Kielce High-Res takes 18 to 32 s to build on CI, as fast as the machine happens to be.)
    }, 90_000);
  });

  describe(`true-scale ${name} racing`, () => {
    for (const difficulty of ['easy', 'normal', 'hard'] as const)
      it(`a ${difficulty} bot laps it in ${o.lap[0]}–${o.lap[1]} s without getting stuck`, () => {
        const start = t.gridSlot(1);
        const k = createKart(t, start.x, start.z, start.yaw, start.y);
        const ai = new AiDriver(t, difficulty, 7);
        const progress = createProgress();
        let time = 0;
        while (progress.lap < 2 && time < o.lap[1] + 100) {
          stepKart(k, ai.drive(k, SIM_DT, { karts: [k] }), t, SIM_DT);
          updateProgress(progress, t, k.s, time);
          time += SIM_DT;
          const pr = t.project(k.x, k.y, k.z, k.hint);
          if (Math.abs(pr.d) > t.wallOffset) expect.fail(`off the road at ${pr.s} m`);
        }
        expect(progress.lap).toBe(2);
        expect(progress.lapTimes[0]).toBeGreaterThan(o.lap[0]);
        expect(progress.lapTimes[0]).toBeLessThan(o.lap[1]);
      });
  });
}
