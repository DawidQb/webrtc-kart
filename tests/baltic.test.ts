import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { AudioEngine } from '../src/audio/engine';
import { seaMix, Surf } from '../src/audio/surf';
import { AiDriver, detourGain } from '../src/game/ai';
import { createKart, KART, stepKart, wadingSpeed } from '../src/game/kart-physics';
import { getTrack } from '../src/tracks';
import { PLACES } from '../src/tracks/baltic';
import data from '../src/tracks/baltic/data.json';
import { Bay, kinds } from '../src/tracks/baltic/ground';
import { laneTable } from '../src/tracks/soup';
import { buildBalticScenery, flashing, moodOf } from '../src/tracks/baltic/scenery';
import {
  amplitudes,
  BREAKERS,
  breaking,
  landHeight,
  offshore,
  Sea,
  stageOf,
  SURGE,
  waveNumber,
  weatherAt,
} from '../src/tracks/baltic/sea';
import { houses, landmarks, LIGHTHOUSE } from '../src/tracks/baltic/town';
import { mulberry32 } from '../src/util/rng';
import { fakeFactory } from './helpers/fake-audio';

const track = getTrack('baltic');
const way = track.detour!;
const storm = () => {
  const s = new Sea(track);
  s.advance(40, 1);
  return s;
};

describe('Baltic: the map', () => {
  it('has the pier as long as it is in Sopot: 511.5 m, of which 458 m over the bay', () => {
    const [a, b] = [PLACES.pierFrom, PLACES.pierTo];
    const deck = Math.hypot(b[0] - a[0], b[1] - a[1]);
    // The rest of the 511.5 m is the head, where the race turns off.
    expect(deck).toBeGreaterThan(350);
    expect(deck).toBeLessThan(511.5);
    const head = Math.max(...data.quays.map(([x, z]) => Math.hypot(x - a[0], z - a[1])));
    expect(head).toBeGreaterThan(deck);
    // From the coastline to the end of the head.
    const at = (f: number) => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f] as const;
    let shore = 0;
    while (offshore(...at(shore)) < 0) shore += 0.002;
    const [x, z] = at(shore);
    const end = Math.max(...data.quays.map((q) => Math.hypot(q[0] - x, q[1] - z)));
    expect(Math.abs(end - 458) / 458).toBeLessThan(0.08);
  });

  it('is built of what lies there: square, pier, quay, pontoon, beach, promenade', () => {
    const order = kinds(track).filter((k, i, all) => k !== all[i - 1]);
    expect(order).toEqual(['square', 'pier', 'quay', 'pontoon', 'landing', 'sand', 'path']);
    kinds(track).forEach((k, i) => {
      const off = offshore(track.px[i], track.pz[i]);
      if (k === 'pontoon' || k === 'quay') expect(off).toBeGreaterThan(10);
      if (k === 'sand') expect(off).toBeLessThan(8);
      if (k === 'square' || k === 'path') expect(off).toBeLessThan(-70);
    });
  });

  it('has the landmarks at their heights: Grand Hotel 35 m, lighthouse 30 m', () => {
    const { mesh, kit } = landmarks();
    const box = (name: string) => kit.footprints.find((f) => f.name === name)!.box;
    expect(box('Grand Hotel').max.y - box('Grand Hotel').min.y).toBeCloseTo(35, 0);
    expect(box('lighthouse').max.y).toBeGreaterThan(LIGHTHOUSE.height);
    expect(box('lighthouse').max.y).toBeLessThan(LIGHTHOUSE.height + 4);
    mesh.geometry.dispose();
  });

  it('leaves the road free of buildings', () => {
    const { mesh, kit } = landmarks();
    const near = laneTable([track, way], 40);
    const pos = mesh.geometry.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const { d, lane, i: k } = near(pos.getX(i), pos.getZ(i));
      if (d > track.wallOffset || !lane) continue;
      // Only what is under the road (or high above it) may be there.
      const h = pos.getY(i) - lane.py[k];
      expect(h < 0.1 || h > 4, `${pos.getX(i)}, ${pos.getZ(i)}: ${h}`).toBe(true);
    }
    expect(kit.footprints.length).toBeGreaterThan(10);
    mesh.geometry.dispose();
  });

  it('has no house on the road, not even with a long wall between two far corners', () => {
    const g = houses(track).geometry.toNonIndexed();
    const pos = g.getAttribute('position');
    const near = laneTable([track, way], 40);
    const [a, b, c, p] = [0, 1, 2, 3].map(() => new THREE.Vector3());
    for (let i = 0; i < pos.count; i += 3) {
      a.fromBufferAttribute(pos, i);
      b.fromBufferAttribute(pos, i + 1);
      c.fromBufferAttribute(pos, i + 2);
      const n = Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / 3);
      for (let u = 0; u <= n; u++)
        for (let v = 0; u + v <= n; v++) {
          p.copy(a).multiplyScalar(n - u - v);
          p.addScaledVector(b, u).addScaledVector(c, v).divideScalar(n);
          expect(near(p.x, p.z).d).toBeGreaterThan(track.wallOffset);
        }
    }
    g.dispose();
  });

  it('keeps the sea below the decks in the storm', () => {
    const s = storm();
    const bay = new Bay(s, track);
    const pos = (bay.group.children[0] as THREE.Mesh).geometry.getAttribute('position');
    const what = kinds(track);
    const near = laneTable([track], 20);
    for (const time of [40, 41.3, 43.1, 46]) {
      bay.update(time, s.weather);
      let seen = 0;
      for (let i = 0; i < pos.count; i++) {
        const { d, i: k } = near(pos.getX(i), pos.getZ(i));
        if (d > track.wallOffset || !['pier', 'quay', 'pontoon'].includes(what[k])) continue;
        const p = track.projectionAt((k / track.n) * track.length);
        expect(pos.getY(i)).toBeLessThan(track.py[k] + s.liftAt(p, time));
        seen++;
      }
      expect(seen).toBeGreaterThan(80);
    }
  });

  it('flashes like the real lighthouse: 0.3 s of light every 4 s', () => {
    let lit = 0;
    for (let t = 0; t < 40; t += 0.01) if (flashing(t)) lit++;
    expect(lit / 100).toBeCloseTo(3, 0);
    expect(flashing(4.1)).toBe(true);
    expect(flashing(4.5)).toBe(false);
  });
});

describe('Baltic: the sea', () => {
  it('has waves that obey the dispersion relation', () => {
    for (const [T, h] of [
      [3.6, 5],
      [6.6, 5],
      [6.6, 0.8],
    ]) {
      const k = waveNumber(T, h);
      const w = (2 * Math.PI) / T;
      expect(9.81 * k * Math.tanh(k * h)).toBeCloseTo(w * w, 4);
      // In deep water they are as long as gT²/2π, and shorter where it is shallow.
      expect((2 * Math.PI) / k).toBeLessThanOrEqual((9.81 * T * T) / (2 * Math.PI) + 1e-6);
    }
  });

  it('gives a height that matches the significant wave height', () => {
    // Hs = 4σ, and a sine of amplitude a has a variance of a²/2.
    for (const p of [0, 1]) {
      const w = weatherAt(p);
      const sigma = Math.sqrt(amplitudes(w).reduce((s, a) => s + (a * a) / 2, 0));
      expect(4 * sigma).toBeCloseTo(w.waves, 1);
    }
  });

  it('breaks where the water is shallower than the waves need', () => {
    expect(breaking(6, 0.5)).toBeCloseTo(1, 5);
    expect(breaking(0.4, 0.5)).toBeLessThan(0.7);
    expect(breaking(-1, 0.5)).toBe(0);
  });

  it('turns from a fine day to a storm with the record surge of 1.44 m', () => {
    const seen = new Set<string>();
    let last = weatherAt(0);
    for (let p = 0; p <= 1; p += 0.01) {
      const w = weatherAt(p);
      seen.add(stageOf(w));
      for (const k of ['clouds', 'storm', 'level', 'waves', 'wind'] as const)
        expect(w[k]).toBeGreaterThanOrEqual(last[k] - 1e-9);
      last = w;
    }
    expect([...seen]).toEqual(['calm', 'clouds', 'storm']);
    // Each lap looks different.
    expect(stageOf(weatherAt(0.2))).toBe('calm');
    expect(stageOf(weatherAt(0.5))).toBe('clouds');
    expect(stageOf(weatherAt(0.8))).toBe('storm');
    expect(SURGE).toBe(1.44);
    const s = storm();
    expect(s.weather.level).toBeCloseTo(SURGE, 2);
    expect(s.gauge).toBeCloseTo(644, 0);
  });

  it('never goes back to better weather, until the race starts again', () => {
    const s = new Sea(track);
    s.advance(100, 0.9);
    const { level } = s.weather;
    s.advance(101, 0.5);
    expect(s.weather.level).toBe(level);
    s.reset();
    expect(s.weather).toEqual(weatherAt(0));
  });

  it('floods the way along the beach in the storm, but not the boardwalk', () => {
    const calm = new Sea(track);
    calm.advance(10, 0.1);
    const wet = (s: Sea) => {
      let deepest = 0;
      for (let d = way.from; d < way.to; d += 2)
        deepest = Math.max(deepest, s.depth(track.projectionAt(d)));
      return deepest;
    };
    expect(wet(calm)).toBeLessThan(0.05);
    expect(calm.flooded).toBe(false);
    expect(wet(storm())).toBeGreaterThan(0.8);
    expect(storm().flooded).toBe(true);
    for (let i = 0; i < way.n; i += 5) {
      const p = track.project(way.px[i], way.py[i], way.pz[i], track.n + i);
      expect(storm().depth(p)).toBe(0);
      expect(way.py[i]).toBeGreaterThan(landHeight(offshore(way.px[i], way.pz[i])) - 0.1);
    }
  });

  it('lifts only the pontoon, and gently at its ends', () => {
    const s = storm();
    let [most, step, last] = [0, 0, 0];
    for (let d = 0; d < track.length; d += 1) {
      const h = s.lift(track.projectionAt(d));
      if (s.floating(d) === 0) expect(h).toBe(0);
      most = Math.max(most, Math.abs(h));
      step = Math.max(step, Math.abs(h - last));
      last = h;
    }
    expect(most).toBeGreaterThan(0.5);
    expect(step).toBeLessThan(0.3);
  });

  it('throws waves over the pier in the storm only, each announced before it lands', () => {
    const calm = new Sea(track);
    calm.advance(40, 0.2);
    const s = storm();
    let [hit, crashes] = [0, 0];
    for (let t = 40; t < 40 + BREAKERS.period; t += 1 / 60) {
      const before = s.time;
      s.advance(t, 1);
      calm.advance(t, 0.2);
      crashes += s.crashes(before).length;
      expect(calm.crashes(before)).toEqual([]);
      for (const b of s.breakers) {
        const p = track.projectionAt(b.s);
        expect(calm.push(p)).toBeNull();
        if (s.push(p)) hit++;
      }
    }
    expect(crashes).toBe(s.breakers.length);
    expect(hit / 60 / s.breakers.length).toBeCloseTo(BREAKERS.sweep, 0);
  });
});

describe('Baltic: the race', () => {
  it('slows a kart in deep water, and gives its splash to the ears', () => {
    expect(wadingSpeed(KART.wadeFrom, 24)).toBe(24);
    expect(wadingSpeed(2, 24)).toBe(KART.wadeMaxSpeed);
    const s = storm();
    const mid = (way.from + way.to) / 2 - 30;
    const k = createKart(track, 0, 0, 0);
    const p = track.pointAt(mid);
    Object.assign(k, { x: p.x, y: p.y, z: p.z, yaw: p.yaw });
    Object.assign(k, { vx: Math.sin(p.yaw) * 20, vz: Math.cos(p.yaw) * 20 });
    const events = [];
    const input = { throttle: 1, brake: 0, steer: 0, drift: false };
    for (let i = 0; i < 90; i++)
      events.push(...stepKart(k, input as never, track, 1 / 60, s).map((e) => e.type));
    expect(k.wading).toBeGreaterThan(0.3);
    expect(events).toContain('splash');
    expect(Math.hypot(k.vx, k.vz)).toBeLessThan(13);
  });

  it('makes the beach the quick way on a fine day, and the boardwalk in the storm', () => {
    const calm = new Sea(track);
    calm.advance(10, 0.1);
    expect(detourGain(track, calm)).toBeLessThan(0);
    expect(detourGain(track, storm())).toBeGreaterThan(0);
  });

  it.each([
    ['calm', 0.1],
    ['storm', 1],
  ])('lets a bot get round the lap in the %s', (_, progress) => {
    const sea = new Sea(track);
    const ai = new AiDriver(track, 'hard', 7);
    const k = createKart(track, 0, 0, 0);
    let [s, t, last] = [0, 0, track.project(k.x, k.y, k.z).s];
    let detour = false;
    while (s < track.length && t < 120) {
      sea.advance(30 + t, progress);
      const p = track.project(k.x, k.y, k.z, k.hint);
      // Its middle: where the two ways part, a kart may be on either.
      detour ||= track.onDetour(p.index) && Math.abs(p.index - track.n - way.n / 2) < way.n / 5;
      const input = ai.drive(k, 1 / 60, { karts: [], cond: sea });
      stepKart(k, input, track, 1 / 60, sea);
      let ds = p.s - last;
      if (ds < -track.length / 2) ds += track.length;
      if (ds > track.length / 2) ds -= track.length;
      s += ds;
      last = p.s;
      t += 1 / 60;
    }
    expect(t).toBeGreaterThan(55);
    expect(t).toBeLessThan(90);
    expect(detour).toBe(progress === 1);
  });

  it('draws the same scene for the same weather and moment', () => {
    const shot = () => {
      const g = new THREE.Group();
      const view = buildBalticScenery(track, g, []);
      const sea = storm();
      view.update(5, [], sea, 40);
      const at = (name: string) =>
        [...(g.getObjectByName(name) as THREE.Mesh).geometry.getAttribute('position').array].slice(
          0,
          900,
        );
      return { mood: view.mood(), sea: at('sea'), pontoon: at('pontoon'), g };
    };
    const [a, b] = [shot(), shot()];
    expect(a.sea).toEqual(b.sea);
    expect(a.pontoon).toEqual(b.pontoon);
    expect(a.mood).toEqual(moodOf(1, weatherAt(1).storm));
    expect(a.mood.fogFar).toBeLessThan(moodOf(0, 0).fogFar);
  });

  it('sounds as the weather is', () => {
    const [fine, gale] = [seaMix(weatherAt(0)), seaMix(weatherAt(1))];
    expect(fine.rain).toBe(0);
    expect(gale.rain).toBe(1);
    expect(gale.wind).toBeGreaterThan(fine.wind);
    expect(gale.surf).toBeGreaterThan(fine.surf);
    expect(gale.gulls).toBeLessThan(fine.gulls);
  });

  it('is heard all race long, with gulls, and hushed while paused', async () => {
    const { factory } = fakeFactory();
    const a = new AudioEngine(factory);
    a.unlock();
    await Promise.resolve();
    a.log = [];
    const ctx = a.ctx as unknown as { currentTime: number };
    const surf = new Surf(a, mulberry32(3));
    const run = (seconds: number, p: number, paused = false) => {
      const from = a.log!.length;
      for (let k = 0; k < seconds * 30; k++) {
        ctx.currentTime += 1 / 30;
        surf.tick(weatherAt(p), paused);
      }
      return a.log!.length - from;
    };
    const fine = run(60, 0);
    expect(fine).toBeGreaterThan(8);
    expect(run(60, 1)).toBeLessThan(fine);
    expect(run(20, 1, true)).toBe(0);
    surf.dispose();
    // No context yet: nothing to play, and nothing breaks.
    new Surf(new AudioEngine(fakeFactory().factory)).tick(weatherAt(0));
  });
});
