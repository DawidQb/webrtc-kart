import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { deepMix } from '../src/audio/deep';
import { AiDriver } from '../src/game/ai';
import { createKart, KART, NO_INPUT, speedOf, stepKart } from '../src/game/kart-physics';
import { createProgress, updateProgress } from '../src/game/race';
import { getTrack } from '../src/tracks';
import {
  Crowd,
  Escort,
  ESCORT,
  FORMATION,
  Residents,
  Schools,
  SHY,
  type Kart,
} from '../src/tracks/reef/colony';
import { Fishes, KIND } from '../src/tracks/reef/fish';
import { Bed } from '../src/tracks/reef/ground';
import { moods } from '../src/tracks/reef/mood';
import { buildReefScenery } from '../src/tracks/reef/scenery';
import { backAt, BUBBLES, SCHOOL, Tide, WHALE } from '../src/tracks/reef/tide';
import { water } from '../src/tracks/reef/water';
import { darkness, zone, ZONE_IDS, zoneAt, zonesOf } from '../src/tracks/reef/zones';
import { laneTable } from '../src/tracks/soup';
import { worldOf } from '../src/tracks/world';

const track = getTrack('reef');
const L = track.length;

describe('Reef and Deep: the way', () => {
  it('leads down from the reef and up again, through everything in turn', () => {
    const zones = zonesOf(track);
    expect(zones.map((z) => z.id)).toEqual([...ZONE_IDS]);
    expect(zones.reduce((n, z) => n + z.length, 0)).toBeCloseTo(L, 3);
    for (const z of zones) expect(z.length, z.id).toBeGreaterThan(90);
    const y = (id: (typeof ZONE_IDS)[number]) => track.pointAt(zone(track, id).from + 20).y;
    expect(y('reef')).toBeGreaterThan(-1);
    expect(y('wreck')).toBeLessThan(-13);
    expect(y('trench')).toBeLessThan(-40);
    expect(y('garden')).toBeGreaterThan(-6);
  });

  it('is dark in the trench only, and gets dark and light by degrees', () => {
    expect(darkness(track, 0)).toBe(0);
    expect(darkness(track, zone(track, 'garden').from + 50)).toBe(0);
    const trench = zone(track, 'trench');
    expect(darkness(track, trench.from + trench.length / 2)).toBeCloseTo(1);
    for (let s = 0; s < L; s += 2)
      expect(Math.abs(darkness(track, s + 2) - darkness(track, s)), `${s}`).toBeLessThan(0.05);
    const mood = moods(track);
    expect(mood(100, 0)).toBe(mood(100.2, 0));
    expect(mood(trench.from + 150, 0).skylight).toBeLessThan(mood(0, 0).skylight / 3);
    expect(mood(0, 1).sky).not.toBe(mood(0, 0).sky);
  });
});

describe('Reef and Deep: the sea', () => {
  const drive = (tide: Tide, laps: number, from = 0) => {
    const heard: Record<string, number> = {};
    for (let t = from + 1 / 30, before = from; t < 270; before = t, t += 1 / 30) {
      tide.advance(t, (t / 270) * (laps / tide.laps));
      for (const n of tide.noises(before)) heard[n.sound] = (heard[n.sound] ?? 0) + 1;
    }
    return heard;
  };

  it('begins the spawning when the first of the people begins the last lap, once', () => {
    const tide = worldOf(track) as Tide;
    expect(tide).toBeInstanceOf(Tide);
    expect(tide.laps).toBe(3);
    tide.advance(100, 0.95, 0.5);
    expect(tide.since).toBeNull();
    expect(tide.night()).toBe(0);
    tide.reset();
    const heard = drive(tide, 3);
    expect(tide.since).toBeCloseTo(180, 0);
    expect(tide.night()).toBe(1);
    expect(heard.spawning).toBe(1);
    expect(heard.whale).toBe(Math.floor(270 / WHALE.song - 1e-6));
    expect(heard.bubbles).toBeGreaterThanOrEqual(Math.floor(270 / BUBBLES) - 1);
    tide.reset();
    expect(tide.night()).toBe(0);
    expect(tide.news).toBeNull();
    // In a race of one lap, half way.
    const short = new Tide(track, 1);
    short.advance(20, 0.49);
    expect(short.news).toBeNull();
    short.advance(21, 0.51);
    expect(short.news).toBe('reef.spawning');
  });

  it('lifts the road on the whale only, and leaves no step at its ends', () => {
    const tide = new Tide(track);
    const whale = zone(track, 'whale');
    let most = 0;
    for (let t = 0; t < WHALE.period; t += 0.4) {
      tide.advance(t, 0.1);
      let before = tide.lift(track.projectionAt(0));
      for (let s = 1; s < L; s++) {
        const p = track.projectionAt(s);
        const h = tide.lift(p);
        expect(Math.abs(h - before), `${s}`).toBeLessThan(0.08);
        if (h !== 0) expect(tide.moves(p)).toBe(true);
        most = Math.max(most, Math.abs(h));
        before = h;
      }
    }
    expect(most).toBeGreaterThan(WHALE.height * 0.8);
    expect(backAt(0, 3)).toBeCloseTo(0);
    expect(zoneAt(track, whale.from + 1).zone.id).toBe('whale');
  });

  it('has schools that swim round the lap on the road, twice as many on the last', () => {
    const tide = new Tide(track);
    tide.advance(10, 0.1);
    const a = tide.schools();
    expect(a).toHaveLength(SCHOOL.count);
    tide.advance(12, 0.1);
    const b = tide.schools();
    a.forEach(({ s }, i) => {
      expect(track.deltaS(b[i].s, s)).toBeCloseTo(2 * SCHOOL.speed, 3);
      expect(Math.abs(b[i].d) + SCHOOL.half).toBeLessThan(track.halfWidth);
      // None of them starts among the karts on the grid.
      expect(Math.abs(track.deltaS(new Tide(track).schools(0)[i].s, 0))).toBeGreaterThan(60);
    });
    tide.advance(13, 0.7);
    const all = tide.schools().map((q) => q.s);
    expect(all).toHaveLength(SCHOOL.spawning);
    for (const s of all)
      for (const q of all)
        if (q !== s) expect(Math.abs(track.deltaS(s, q))).toBeGreaterThan(L / SCHOOL.spawning - 5);
  });

  it('carries along a kart in the midst of a school, and nobody beside it', () => {
    const boosted = (off: number) => {
      const tide = new Tide(track);
      tide.advance(5, 0.1);
      const { s, d } = tide.schools()[0];
      const at = track.pointAt(s, d + off);
      const k = createKart(track, at.x, at.z, at.yaw, at.y);
      const events = stepKart(k, { ...NO_INPUT, throttle: 1 }, track, 1 / 60, tide);
      return events.some((e) => e.type === 'boost-pad') && k.boost > 0;
    };
    expect(boosted(0)).toBe(true);
    expect(boosted(SCHOOL.half - 0.2)).toBe(true);
    expect(boosted(-SCHOOL.half - 0.5)).toBe(false);
  });

  it.each(['easy', 'normal', 'hard'] as const)('is driven by a %s bot to the end', (difficulty) => {
    const tide = new Tide(track);
    const slot = track.gridSlot(1);
    const k = createKart(track, slot.x, slot.z, slot.yaw, slot.y);
    const pr = createProgress();
    const ai = new AiDriver(track, difficulty, 4);
    let [time, slow] = [0, 0];
    while (!pr.finished && time < 420) {
      time += 1 / 60;
      tide.advance(time, Math.max(0, pr.distance) / (3 * L));
      stepKart(k, ai.drive(k, 1 / 60, { karts: [], cond: tide }), track, 1 / 60, tide);
      if (time > 4 && speedOf(k) < 6) slow++;
      updateProgress(pr, track, k.s, time, 3);
    }
    expect(pr.finished).toBe(true);
    expect(slow).toBe(0);
    expect(time / 3).toBeGreaterThan(L / KART.boostMaxSpeed);
    expect(time / 3).toBeLessThan(110);
  });
});

describe('Reef and Deep: clownfish', () => {
  const fishes = () => new Fishes(water(), 500);
  const places = (f: Fishes) => {
    f.end();
    const m = new THREE.Matrix4();
    return Array.from({ length: f.count }, (_, i) => {
      f.mesh.getMatrixAt(i, m);
      return new THREE.Vector3().setFromMatrixPosition(m);
    });
  };
  const eye = new THREE.Vector3(0, 3, 0);

  it('live in families of four to six of one kind, the biggest of them the female', () => {
    const homes = [1, 2, 3, 4].map((i) => ({ x: i * 9, y: 0, z: 0, r: 1.5 }));
    const { all } = new Residents(homes);
    for (const h of homes) {
      const family = all.filter((r) => r.home === h);
      expect(family.length).toBeGreaterThanOrEqual(4);
      expect(family.length).toBeLessThanOrEqual(6);
      expect(new Set(family.map((r) => r.kind)).size).toBe(1);
      expect(KIND[family[0].kind]).toBeLessThan(4);
      expect(Math.max(...family.slice(1).map((r) => r.size))).toBeLessThan(family[0].size);
    }
  });

  it('dive into their anemone before a kart, and come out again; never on the last night', () => {
    const r = new Residents([{ x: 0, y: 0, z: 0, r: 2 }]);
    const kart: Kart = { x: SHY - 3, y: 0, z: 0, yaw: 0 };
    const after = (seconds: number, karts: Kart[], party = 0) => {
      const f = fishes();
      for (let t = 0; t < seconds; t += 0.05) {
        f.begin();
        r.step(f, 0.05, t, eye, karts, party);
      }
      return Math.max(...places(f).map((p) => p.y));
    };
    const out = after(4, []);
    expect(after(1.5, [kart])).toBeLessThan(out * 0.65);
    expect(after(6, [])).toBeGreaterThan(out * 0.8);
    expect(after(6, [kart], 1)).toBeGreaterThan(out * 0.8);
  });

  it('swim in arrowheads that point the way, and make way for a kart', () => {
    const [front] = [...FORMATION].sort((a, b) => b[0] - a[0]);
    expect(front[1]).toBe(0);
    const schools = new Schools(track);
    const s = 100;
    const at = track.pointAt(s, 0);
    const look = new THREE.Vector3(at.x, at.y, at.z);
    const near = (karts: Kart[]) => {
      const f = fishes();
      f.begin();
      schools.step(f, 1, 1, look, [{ s, d: 0 }], karts, 0);
      expect(f.count).toBe(FORMATION.length);
      return Math.min(...places(f).map((p) => Math.hypot(p.x - at.x, p.z - at.z)));
    };
    expect(near([{ x: at.x, y: at.y, z: at.z, yaw: at.yaw }])).toBeGreaterThan(near([]) + 0.6);
  });

  it('go with every kart on the last lap, and cheer at the start', () => {
    const escort = new Escort();
    const f = fishes();
    const kart: Kart = { x: 5, y: 1, z: 9, yaw: 0.4 };
    f.begin();
    escort.step(f, 0.05, 0, [kart], 0, 0);
    expect(f.count).toBe(0);
    for (let t = 0; t < 4; t += 0.05) {
      f.begin();
      escort.step(f, 0.05, t, [kart, { ...kart, x: 40 }], 1, 0);
    }
    expect(f.count).toBe(2 * ESCORT);
    for (const p of places(f).slice(0, ESCORT)) {
      const d = Math.hypot(p.x - kart.x, p.z - kart.z);
      // Close by, but not in the way of the driver's view.
      expect(d).toBeGreaterThan(1.5);
      expect(d).toBeLessThan(8);
    }
    const heights: number[] = [];
    const crowd = new Crowd([{ x: 0, y: 0, z: 0, yaw: 0, s: 0 }]);
    for (let t = 0; t < 5; t += 0.1) {
      f.begin();
      crowd.step(f, t, eye);
      heights.push(places(f)[0].y);
    }
    expect(Math.max(...heights)).toBeGreaterThan(0.9);
  });
});

describe('Reef and Deep: the scenery', () => {
  const g = new THREE.Group();
  const view = buildReefScenery(track, g, []);
  const fish = g.getObjectByName('fishes') as THREE.InstancedMesh;
  /** Let the camera stand at lap distance `s` (the scenery knows it from the last frame drawn). */
  const stand = (s: number) => {
    const at = track.pointAt(s);
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(at.x, at.y + 3, at.z);
    camera.updateMatrixWorld();
    const renderer = { getDrawingBufferSize: (v: THREE.Vector2) => v.set(800, 600) } as never;
    const none = null as never;
    fish.onBeforeRender(renderer, none, camera, none, none, none);
    return at;
  };

  it('stands on a sea bed that has no towers at its edges', () => {
    const bed = new Bed(getTrack('reef'));
    // Steep rock is there round the Blue Hole and beside the road only.
    const t = getTrack('reef');
    const far = (x: number, z: number) => {
      let d = Infinity;
      for (let i = 0; i < t.n; i += 5) d = Math.min(d, Math.hypot(x - t.px[i], z - t.pz[i]));
      return d;
    };
    let worst = 0;
    for (let x = -330; x <= 440; x += 10)
      for (let z = -130; z <= 480; z += 10)
        if (far(x, z) > 80) worst = Math.max(worst, bed.slope(x, z));
    expect(worst).toBeLessThan(3);
  });

  it('has nothing on the road, by day or on the night of the spawning', () => {
    const near = laneTable([track], 40);
    /** Is a point over some stretch of road, nearer to it than a kart is high? */
    const blocks = (x: number, y: number, z: number) => {
      if (near(x, z).d > track.wallOffset - 0.2) return false;
      const p = track.project(x, y - 1.5, z);
      const h = y - p.centerY;
      return Math.abs(p.d) < track.wallOffset - 0.2 && h > 0.35 && h < 3.6;
    };
    const [a, b, c, p] = [0, 1, 2, 3].map(() => new THREE.Vector3());
    const skip = [
      'fishes',
      'whirl',
      'beam',
      'halo',
      'halos',
      'surface',
      'lanterns',
      'eels',
      'helmets',
    ];
    const bad = new Set<string>();
    let seen = 0;
    const tide = new Tide(track);
    tide.advance(100, 0.7);
    for (const time of [101, 104.7, 113.1]) {
      // From several places, for what is far away does not move.
      for (let s = 0; s < L; s += 110) view.update(time, [stand(s)], tide, 0);
      g.updateMatrixWorld(true);
      g.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh || skip.includes(m.name)) return;
        // What stands still is looked at once.
        if (
          time > 101 &&
          ['growth', 'rocks', 'bed', 'verge', 'cliff', 'road', 'wreck'].includes(m.name)
        )
          return;
        const pos = m.geometry.getAttribute('position');
        const idx = m.geometry.index;
        const n = idx?.count ?? pos.count;
        for (let i = 0; i < n; i += 3) {
          const at = (k: number) => (idx ? idx.getX(i + k) : i + k);
          a.fromBufferAttribute(pos, at(0)).applyMatrix4(m.matrixWorld);
          b.fromBufferAttribute(pos, at(1)).applyMatrix4(m.matrixWorld);
          c.fromBufferAttribute(pos, at(2)).applyMatrix4(m.matrixWorld);
          seen++;
          const size = Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a));
          if (near(a.x, a.z).d > track.wallOffset + size) continue;
          const q = Math.ceil(size / 1.2);
          for (let u = 0; u <= q; u++)
            for (let w = 0; u + w <= q; w++) {
              p.copy(a)
                .multiplyScalar(q - u - w)
                .addScaledVector(b, u)
                .addScaledVector(c, w);
              p.divideScalar(q);
              if (!blocks(p.x, p.y, p.z)) continue;
              const r = track.project(p.x, p.y - 1.5, p.z);
              const { zone: z, into } = zoneAt(track, r.s);
              bad.add(
                `${m.name || o.parent?.name} in ${z.id} at ${Math.round(into / 8) * 8}, ${Math.round(r.d)}`,
              );
            }
        }
      });
    }
    expect([...bad].slice(0, 40)).toEqual([]);
    expect(seen).toBeGreaterThan(400_000);
  }, 60_000);

  it('is full of clownfish, wherever one is', () => {
    const kinds = fish.geometry.getAttribute('aFish');
    const tide = new Tide(track);
    let all = 0;
    for (const id of ['reef', 'garden'] as const) {
      const at = stand(zone(track, id).from + 40);
      view.update(3, [at], tide, 3);
      let n = 0;
      for (let i = 0; i < fish.count; i++) if (kinds.getX(i) < 4) n++;
      expect(n, id).toBeGreaterThan(90);
      all += n;
    }
    expect(all).toBeGreaterThan(220);
  });
});

describe('Reef and Deep: its sound', () => {
  it('crackles on the reef and hums in the deep', () => {
    expect(deepMix(0).crackle).toBe(1);
    expect(deepMix(-45).crackle).toBe(0);
    expect(deepMix(-45).hum).toBeGreaterThan(deepMix(0).hum);
    expect(deepMix(20)).toEqual(deepMix(0));
  });
});
