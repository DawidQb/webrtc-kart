import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { AiDriver } from '../src/game/ai';
import { createKart, KART, NO_INPUT, speedOf, stepKart } from '../src/game/kart-physics';
import { createProgress, updateProgress } from '../src/game/race';
import { getTrack } from '../src/tracks';
import { SIGHTS, type Sight } from '../src/tracks/malta';
import {
  ARCH,
  Day,
  FALL,
  GUNS,
  HOURS,
  moodAt,
  rocket,
  RUBBLE,
  SHOW,
  SOLID,
  WARNING,
} from '../src/tracks/malta/day';
import { afloat, buildLand, inland, kindAt } from '../src/tracks/malta/land';
import { buildMaltaScenery } from '../src/tracks/malta/scenery';
import { FERRY } from '../src/tracks/malta/sights';
import { laneTable } from '../src/tracks/soup';
import { worldOf } from '../src/tracks/world';

const track = getTrack('malta');
const L = track.length;
const at = new Day(track).at;
const scene = () => {
  const g = new THREE.Group();
  const view = buildMaltaScenery(track, g, []);
  return { g, view };
};

/** The first of the people drives on, at 24 m/s, up to `laps`. */
function drive(day: Day, laps: number, step = 1 / 60) {
  const from = day.time * 24;
  for (let t = day.time + step; t * 24 <= laps * L + 1e-6; t += step)
    day.advance(t, (t * 24) / L / day.laps);
  return from;
}

describe('Malta: the tour', () => {
  it('passes twenty sights in their order, spread over the lap', () => {
    const names = Object.keys(SIGHTS) as Sight[];
    expect(names).toHaveLength(20);
    const s = names.map((n) => at[n]);
    for (let i = 1; i < s.length; i++) expect(s[i] - s[i - 1], names[i]).toBeGreaterThan(50);
    // Nowhere is there nothing to see for long.
    for (let i = 1; i < s.length; i++) expect(s[i] - s[i - 1], names[i]).toBeLessThan(620);
    for (const n of names) {
      const [x, z] = SIGHTS[n];
      expect(Math.abs(track.project(x, 10, z).d), n).toBeLessThan(track.wallOffset + 40);
    }
  });

  it('is raced over two laps', () => {
    expect(track.def.laps).toBe(2);
    const w = worldOf(track);
    expect(w).toBeInstanceOf(Day);
    expect((w as Day).laps).toBe(2);
  });

  it('crosses the sea by causeway, ferry and through the lagoon, and nowhere else', () => {
    let wet = 0;
    for (let i = 0; i < track.n; i++) {
      const s = (i / track.n) * L;
      const [kind, e] = [kindAt(track, s), inland(track.px[i], track.pz[i])];
      // The ferry is moored at the quay with its stern.
      if (kind === 'ferry') expect(e, `s ${s}`).toBeLessThan(6);
      if (kind === 'street' || kind === 'country')
        expect(afloat(track, i), `${kind} at s ${s}`).toBe(false);
      if (afloat(track, i)) wet++;
      // Only the lagoon lies lower than the sea, and one can drive through it.
      if (kind !== 'lagoon') expect(track.py[i], `s ${s}`).toBeGreaterThan(0.3);
      else expect(track.py[i]).toBeGreaterThan(-0.5);
    }
    expect(wet / track.n).toBeGreaterThan(0.08);
    expect(wet / track.n).toBeLessThan(0.4);
  });

  it('keeps the ground under the road', () => {
    const land = buildLand(track);
    for (let i = 0; i < track.n; i += 3)
      for (const d of [-track.wallOffset, 0, track.wallOffset]) {
        const p = track.pointAt((i / track.n) * L, d);
        expect(land.heightAt(p.x, p.z), `s ${(i / track.n) * L}, d ${d}`).toBeLessThan(
          track.py[i] + 0.15,
        );
      }
  });

  it('jumps off the bow of the ferry', () => {
    const [ramp] = track.def.ramps;
    const end = ramp.at * L + ramp.length;
    expect(Math.abs(end - FERRY.to * L)).toBeLessThan(2);
    expect(ramp.at).toBeGreaterThan(FERRY.from);
  });
});

describe('Malta: the scenery', () => {
  const { g } = scene();
  const near = laneTable([track], 40);
  /** What a kart could hit: from a hand's breadth over the road up to 4 m, inside the barriers. */
  const blocks = (x: number, y: number, z: number, over = 0) => {
    const { d, lane, i } = near(x, z);
    if (!lane || d > track.wallOffset - over) return false;
    const h = y - lane.py[i];
    return h > 0.15 && h < 4;
  };

  it('has no wall on the road, not even a long one between two far corners', () => {
    const [a, b, c, p] = [0, 1, 2, 3].map(() => new THREE.Vector3());
    let seen = 0;
    for (const name of ['buildings', 'lamps'])
      g.getObjectByName(name)!.traverse((o) => {
        const geo = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
        if (!geo) return;
        const pos = geo.getAttribute('position');
        const index = geo.getIndex();
        const n = index ? index.count : pos.count;
        const v = (i: number) => (index ? index.getX(i) : i);
        for (let i = 0; i < n; i += 3) {
          a.fromBufferAttribute(pos, v(i));
          b.fromBufferAttribute(pos, v(i + 1));
          c.fromBufferAttribute(pos, v(i + 2));
          seen++;
          const size = Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a));
          // Small ones far from the road need no closer look.
          if (size < 25 && near(a.x, a.z).d > track.wallOffset + size) continue;
          const m = Math.ceil(size / 2.5);
          for (let u = 0; u <= m; u++)
            for (let w = 0; u + w <= m; w++) {
              p.copy(a).multiplyScalar(m - u - w);
              p.addScaledVector(b, u).addScaledVector(c, w).divideScalar(m);
              if (blocks(p.x, p.y, p.z))
                expect.fail(`${name}: ${p.toArray().map((q) => q.toFixed(1))}`);
            }
        }
      });
    expect(seen).toBeGreaterThan(20000);
  });

  it('has no bus, cat, house or prickly pear on the road', () => {
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    const count: Record<string, number> = {};
    for (const o of g.children) {
      if (!(o instanceof THREE.InstancedMesh)) continue;
      if (!['buses', 'cats', 'prickly pears', 'carobs', 'palms', 'people', 'town'].includes(o.name))
        continue;
      const pos = o.geometry.getAttribute('position');
      count[o.name] = (count[o.name] ?? 0) + o.count;
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, m);
        for (let k = 0; k < pos.count; k++) {
          p.fromBufferAttribute(pos, k).applyMatrix4(m);
          // A cat on a wall may let its tail hang down.
          if (blocks(p.x, p.y, p.z, o.name === 'cats' ? 0.35 : 0))
            expect.fail(`${o.name}: ${p.toArray().map((q) => q.toFixed(1))}`);
        }
      }
    }
    expect(count.buses).toBeGreaterThan(5);
    expect(count.cats).toBeGreaterThan(10);
    expect(count['prickly pears']).toBeGreaterThan(40);
    expect(count.town).toBeGreaterThan(200);
  });
});

describe('Malta: the day', () => {
  it('goes from morning to night, and never back', () => {
    const day = new Day(track);
    day.advance(10, 0.6);
    day.advance(11, 0.4);
    expect(day.progress).toBe(0.6);
    day.reset();
    expect(day.progress).toBe(0);
    for (const h of HOURS) expect(moodAt(h.at)).toMatchObject({ sky: h.mood.sky, lamps: h.lamps });
    expect(moodAt(0).lamps).toBe(0);
    expect(moodAt(0.5).lamps).toBe(0);
    expect(moodAt(1).lamps).toBe(1);
    expect(moodAt(1).sunlight).toBeLessThan(moodAt(0.4).sunlight / 2);
    // No jump in the light that one could see.
    for (let p = 0; p < 1; p += 1 / 420)
      expect(Math.abs(moodAt(p + 1 / 420).sunlight - moodAt(p).sunlight)).toBeLessThan(0.08);
  });

  it('drops the Azure Window on the second lap only, before the first player gets there', () => {
    const day = new Day(track);
    drive(day, 1 + (at.window - WARNING - 5) / L);
    expect(day.fell).toBeNull();
    expect(day.news).toBeNull();
    expect(day.rocks()).toHaveLength(0);
    drive(day, 1 + (at.window - WARNING + 5) / L);
    expect(day.fell).not.toBeNull();
    expect(day.news).toBe('malta.window');
    // At top speed one still sees it lie before one is under it; with a boost, the boulders at
    // least are there before the kart.
    expect((WARNING - 15) / KART.maxSpeed).toBeGreaterThan(FALL);
    expect((WARNING - 15) / KART.boostMaxSpeed).toBeGreaterThan(SOLID + 0.4);
    const { fell } = day;
    drive(day, 1 + (at.window + 100) / L);
    expect(day.fell).toBe(fell);
    expect(day.rocks()).toHaveLength(RUBBLE.length);
    day.reset();
    expect(day.fell).toBeNull();
    expect(day.rocks()).toHaveLength(0);
  });

  it('falls on the only lap of a race of one lap', () => {
    const day = new Day(track, 1);
    drive(day, (at.window - WARNING + 5) / L);
    expect(day.fell).not.toBeNull();
  });

  it('waits for the people, not for a bot in the lead', () => {
    const day = new Day(track);
    day.advance(100, 0.9, 0.2);
    expect(day.fell).toBeNull();
    expect(day.progress).toBe(0.9);
  });

  it('leaves a way through the rubble, wide enough for two karts', () => {
    const half = track.def.halfWidth;
    for (const [ds] of RUBBLE) {
      const here = RUBBLE.filter(([s, , r]) => Math.abs(s - ds) < r + 1);
      let widest = 0;
      let free = 0;
      for (let d = -half; d <= half; d += 0.05) {
        free = here.some(([, y, r]) => Math.abs(y - d) < r) ? 0 : free + 0.05;
        widest = Math.max(widest, free);
      }
      expect(widest, `at ${ds}`).toBeGreaterThan(KART.radius * 4);
    }
    // The span itself was high enough for any kart.
    expect(ARCH.clear).toBeGreaterThan(12);
  });

  it('fires eight guns on each lap, rings the bells, and ends with fireworks', () => {
    const day = new Day(track);
    const heard: Record<string, number> = {};
    for (let t = 1 / 30, before = 0; t * 24 < 2 * L; before = t, t += 1 / 30) {
      day.advance(t, (t * 24) / L / 2);
      for (const n of day.noises(before)) {
        heard[n.sound] = (heard[n.sound] ?? 0) + 1;
        if (n.sound === 'firework') expect(day.progress).toBeGreaterThan(SHOW.from);
      }
    }
    expect(heard.gun).toBe(2 * GUNS.count);
    expect(heard.bell).toBe(6);
    expect(heard.collapse).toBe(1);
    expect(heard.firework).toBeGreaterThan(40);
    expect(rocket(300, 7)).toEqual(rocket(300, 7));
    expect(rocket(300, 8).at).toBeGreaterThan(rocket(300, 7).at);
  });
});

describe('Malta: the race', () => {
  it('stops a kart that hits a boulder, and pushes it out', () => {
    const day = new Day(track);
    drive(day, 1 + at.window / L);
    const [, rock] = day.rocks();
    const { yaw, y } = track.pointAt(at.window + 2, 0);
    const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
    const k = createKart(track, rock.x - sin * 8, rock.z - cos * 8, yaw, y);
    k.vx = sin * 20;
    k.vz = cos * 20;
    let hit = 0;
    for (let i = 0; i < 40; i++) {
      for (const e of stepKart(k, { ...NO_INPUT }, track, 1 / 60, day))
        if (e.type === 'wall') hit = Math.max(hit, e.impact);
      expect(Math.hypot(k.x - rock.x, k.z - rock.z)).toBeGreaterThan(rock.r + KART.radius - 0.05);
    }
    expect(hit).toBeGreaterThan(5);
  });

  it.each(['easy', 'normal', 'hard'] as const)(
    'is driven by a %s bot to the end: off the ferry, through the lagoon, round the rubble',
    (difficulty) => {
      const day = new Day(track);
      const slot = track.gridSlot(1);
      const k = createKart(track, slot.x, slot.z, slot.yaw, slot.y);
      const pr = createProgress();
      const ai = new AiDriver(track, difficulty, 4);
      let [time, slow, jumps, rubble] = [0, 0, 0, 0];
      while (!pr.finished && time < 460) {
        time += 1 / 60;
        day.advance(time, Math.max(0, pr.distance) / (2 * L));
        for (const e of stepKart(
          k,
          ai.drive(k, 1 / 60, { karts: [], cond: day }),
          track,
          1 / 60,
          day,
        ))
          if (e.type === 'jump' && Math.abs(k.s - FERRY.to * L) < 25) jumps++;
        if (time > 4 && speedOf(k) < 6) slow++;
        if (day.rocks().length && Math.abs(track.deltaS(k.s, at.window)) < 30) rubble++;
        updateProgress(pr, track, k.s, time, 2);
      }
      expect(pr.finished).toBe(true);
      expect(jumps).toBe(2);
      expect(rubble).toBeGreaterThan(30);
      expect(slow).toBe(0);
    },
  );

  it('draws the Window whole, then falling, then gone', () => {
    const { g, view } = scene();
    const day = new Day(track);
    const arch = g.getObjectByName('arch')!;
    view.update(0, undefined, day, 0);
    expect(arch.visible).toBe(true);
    drive(day, 1 + (at.window - WARNING + 5) / L);
    view.update(0, undefined, day, day.time);
    expect(arch.visible).toBe(false);
    drive(day, 1.99);
    view.update(0, undefined, day, day.time);
    expect(view.mood()).toEqual(moodAt(Math.round(day.progress * 420) / 420));
    // A new race: it stands again, and it is morning.
    day.reset();
    view.update(0, undefined, day, 0);
    expect(arch.visible).toBe(true);
    expect(view.mood()).toEqual(moodAt(0));
  });
});
